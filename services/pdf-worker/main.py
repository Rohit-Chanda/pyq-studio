import signal
import sys
import time
import traceback
from pathlib import Path
from typing import Any, Dict, List

from app.config import WorkerConfig
from app.db import (
    claim_next_queued_job,
    complete_job,
    fail_job,
    get_document_by_id,
    save_extracted_questions,
    update_job_progress,
)
from app.detectors.pyq_detector import PageTextInput, detect_pyq_sections
from app.extractors.pdf_extractor import (
    extract_page_diagrams,
    inspect_pdf_pages,
    render_pdf_page_to_png,
)
from app.ocr.tesseract_ocr import run_ocr_on_image
from app.parsers.question_parser import parse_segments_to_questions
from app.storage.local_storage import resolve_storage_path
from app.validators.question_validator import validate_parsed_questions

_RUNNING = True


def _handle_signal(signum, _frame):
    global _RUNNING
    print(f"[Worker] Received signal {signum}, stopping after current job...")
    _RUNNING = False


def process_extract_pyq_job(job: Dict[str, Any]):
    job_id = job["id"]
    document_id = job.get("documentId")
    user_id = job["userId"]
    payload = job.get("payloadJson") or {}
    subject_id = payload.get("subjectId")
    chapter_id = payload.get("chapterId")
    force_ocr = bool(payload.get("forceOcr", False))
    language_mode = str(payload.get("languageMode") or "en").lower()
    if language_mode not in ("en", "en+hi"):
        language_mode = "en"
    extraction_mode = str(payload.get("extractionMode") or "all_mcqs").lower()
    if extraction_mode not in ("pyq_only", "pyq_and_practice", "all_mcqs"):
        extraction_mode = "all_mcqs"
    raw_custom = payload.get("customHeadings") or []
    custom_headings = (
        [h.strip() for h in raw_custom.split(",") if h.strip()]
        if isinstance(raw_custom, str)
        else [str(h).strip() for h in raw_custom if str(h).strip()]
    )

    if not document_id:
        raise ValueError("EXTRACT_PYQ job is missing documentId")

    doc = get_document_by_id(document_id)
    if not doc:
        raise ValueError(f"Document {document_id} not found")

    pdf_path = resolve_storage_path(doc["storageKey"])
    if not pdf_path.exists():
        raise FileNotFoundError(f"PDF file missing at {pdf_path}")

    update_job_progress(job_id, 12, "Inspecting PDF pages and selectable text")
    raw_pages = inspect_pdf_pages(pdf_path, language_mode=language_mode)
    total_pages = len(raw_pages)

    page_inputs: List[PageTextInput] = []
    ocr_warnings: List[str] = []
    rendered_pages: Dict[int, str] = {}

    ocr_langs = "eng" if language_mode == "en" else WorkerConfig.TESSERACT_LANGUAGES

    for idx, page_info in enumerate(raw_pages, start=1):
        pct = 15 + int((idx / max(total_pages, 1)) * 45)
        if page_info.has_selectable_text and not force_ocr:
            page_inputs.append(
                PageTextInput(
                    page_number=page_info.page_number,
                    text=page_info.selectable_text,
                    used_ocr=False,
                    ocr_confidence=1.0,
                )
            )
        else:
            update_job_progress(
                job_id,
                pct,
                f"Running OCR ({ocr_langs}) on page {page_info.page_number}/{total_pages}",
            )
            img_key = f"processed/{document_id}/page_{page_info.page_number}.png"
            img_path = resolve_storage_path(img_key)
            render_pdf_page_to_png(
                pdf_path, page_info.page_number, img_path, dpi=WorkerConfig.PDF_DPI
            )
            rendered_pages[page_info.page_number] = img_key

            ocr_res = run_ocr_on_image(img_path, languages=ocr_langs)
            if ocr_res.warning and ocr_res.warning not in ocr_warnings:
                ocr_warnings.append(ocr_res.warning)

            combined_text = ocr_res.text if ocr_res.text.strip() else page_info.selectable_text
            page_inputs.append(
                PageTextInput(
                    page_number=page_info.page_number,
                    text=combined_text,
                    used_ocr=True,
                    ocr_confidence=ocr_res.confidence,
                )
            )

    update_job_progress(
        job_id,
        65,
        f"Detecting question sections ({extraction_mode}) and page continuations",
    )
    segments = detect_pyq_sections(
        page_inputs,
        extraction_mode=extraction_mode,
        custom_headings=custom_headings,
    )

    detected_pages_summary: List[Dict[str, Any]] = []
    diagram_by_page: Dict[int, str] = {}

    for seg in segments:
        # Ensure every detected PYQ page has a rendered PNG preview for side-by-side review
        if seg.page_number not in rendered_pages:
            img_key = f"processed/{document_id}/page_{seg.page_number}.png"
            img_path = resolve_storage_path(img_key)
            if not img_path.exists():
                render_pdf_page_to_png(
                    pdf_path, seg.page_number, img_path, dpi=WorkerConfig.PDF_DPI
                )
            rendered_pages[seg.page_number] = img_key

        # Extract diagram images on detected PYQ pages if embedded raster figures exist
        if seg.page_number not in diagram_by_page:
            diag_dir = resolve_storage_path(f"processed/{document_id}/diagrams/placeholder.png").parent
            saved_figs = extract_page_diagrams(pdf_path, seg.page_number, diag_dir)
            if saved_figs:
                diagram_by_page[seg.page_number] = (
                    f"processed/{document_id}/diagrams/{saved_figs[0].name}"
                )

        detected_pages_summary.append(
            {
                "pageNumber": seg.page_number,
                "reason": seg.detection_reason,
                "category": seg.section_category,
                "sourceSection": seg.source_section,
                "matchedHeading": seg.matched_heading,
                "confidence": seg.confidence,
                "continuesFromPrevious": seg.has_continuation_from_previous,
                "continuesToNext": seg.continues_to_next,
                "notes": seg.notes,
            }
        )

    update_job_progress(
        job_id,
        80,
        f"Parsing structured questions across {len(segments)} detected PYQ segment(s)",
        detected_pages=detected_pages_summary,
    )

    parsed = parse_segments_to_questions(segments, language_mode=language_mode)
    validated, validation_warnings = validate_parsed_questions(parsed)

    question_rows: List[Dict[str, Any]] = []
    for q in validated:
        notes_parts = [p for p in [q.extraction_notes, *ocr_warnings[:1]] if p]
        question_rows.append(
            {
                "question_number": q.question_number,
                "question_type": q.question_type,
                "question_category": q.question_category,
                "source_section": q.source_section,
                "text_en": q.text_en,
                "text_hi": q.text_hi,
                "exam_name": q.exam_name,
                "exam_date": q.exam_date,
                "exam_year": q.exam_year,
                "exam_shift": q.exam_shift,
                "source_page_number": q.source_page_number,
                "source_page_end": q.source_page_end,
                "source_image_key": rendered_pages.get(q.source_page_number),
                "diagram_image_key": diagram_by_page.get(q.source_page_number),
                "raw_extracted_text": q.raw_extracted_text,
                "extraction_confidence": q.extraction_confidence,
                "needs_review": q.needs_review or bool(ocr_warnings),
                "extraction_notes": "; ".join(notes_parts) if notes_parts else None,
                "content_hash": q.content_hash,
                "options": [
                    {
                        "label": opt.label,
                        "text_en": opt.text_en,
                        "text_hi": opt.text_hi,
                        "order_index": opt.order_index,
                    }
                    for opt in q.options
                ],
            }
        )

    update_job_progress(job_id, 92, f"Saving {len(question_rows)} extracted question(s)")
    inserted_count = save_extracted_questions(
        user_id=user_id,
        document_id=document_id,
        questions=question_rows,
        subject_id=subject_id,
        chapter_id=chapter_id,
    )

    summary_msg = (
        f"Completed: {inserted_count} question(s) extracted from {len(segments)} PYQ page segment(s)"
    )
    if validation_warnings:
        summary_msg += f" ({len(validation_warnings)} review warning(s))"

    complete_job(
        job_id=job_id,
        document_id=document_id,
        page_count=total_pages,
        detected_pages=detected_pages_summary,
        current_step=summary_msg,
    )
    print(f"[Worker] Job {job_id} -> {summary_msg}")


def run_worker_loop(once: bool = False):
    signal.signal(signal.SIGINT, _handle_signal)
    signal.signal(signal.SIGTERM, _handle_signal)

    print("PYQ Studio PDF Processing Worker started.")
    print(f"Storage root: {WorkerConfig.STORAGE_ROOT}")
    print(f"Polling interval: {WorkerConfig.POLL_INTERVAL_SECONDS}s")

    while _RUNNING:
        job = None
        try:
            job = claim_next_queued_job()
            if job:
                print(f"[Worker] Claimed job {job['id']} ({job['jobType']})")
                if job["jobType"] == "EXTRACT_PYQ":
                    process_extract_pyq_job(job)
                else:
                    fail_job(job["id"], job.get("documentId"), f"Unsupported job type: {job['jobType']}")
                if once:
                    break
            else:
                if once:
                    break
                time.sleep(WorkerConfig.POLL_INTERVAL_SECONDS)
        except Exception as exc:
            err_trace = traceback.format_exc()
            print(f"[Worker] Job failed: {exc}\n{err_trace}", file=sys.stderr)
            if job:
                try:
                    fail_job(job["id"], job.get("documentId"), f"{exc}\n{err_trace}")
                except Exception as db_exc:
                    print(f"[Worker] Could not record job failure: {db_exc}", file=sys.stderr)
            if once:
                break
            time.sleep(WorkerConfig.POLL_INTERVAL_SECONDS)


if __name__ == "__main__":
    run_once = "--once" in sys.argv
    run_worker_loop(once=run_once)
