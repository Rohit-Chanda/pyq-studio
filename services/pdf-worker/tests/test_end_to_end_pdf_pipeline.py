from pathlib import Path
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

from app.detectors.pyq_detector import PageTextInput, detect_pyq_sections
from app.extractors.pdf_extractor import inspect_pdf_pages
from app.generators.pdf_generator import (
    generate_answer_key_pdf,
    generate_question_paper_pdf,
)
from app.parsers.question_parser import parse_segments_to_questions
from app.validators.question_validator import validate_parsed_questions


def _create_sample_33_page_biology_pdf(pdf_path: Path) -> None:
    expected_pyq_pages = {3, 4, 5, 8, 10, 11, 12, 14, 15, 17, 18, 22, 23, 25, 30}
    c = canvas.Canvas(str(pdf_path), pagesize=A4)

    for page_num in range(1, 34):
        y = 780
        c.setFont("Helvetica", 11)
        if page_num in expected_pyq_pages:
            heading = (
                "Previous Year Questions"
                if page_num in {4, 5, 8, 15, 25}
                else "Previous Years Questions"
            )
            c.drawString(50, y, heading)
            y -= 24
            c.drawString(
                50,
                y,
                f"{page_num}. Which hormone peaks mid-cycle during human reproduction? [NEET 2020]",
            )
            y -= 18
            c.drawString(65, y, "(a) FSH")
            y -= 16
            c.drawString(65, y, "(b) LH")
            y -= 16
            c.drawString(65, y, "(c) Estrogen")
            y -= 16
            c.drawString(65, y, "(d) Progesterone.")
        elif page_num == 2:
            c.drawString(50, y, "Chapter: Human Reproduction - Menstrual cycle theory")
            y -= 20
            c.drawString(
                50,
                y,
                "The reproductive cycle in female primates is known as the menstrual cycle.",
            )
        elif page_num == 6:
            c.drawString(50, y, "Topic: Contraception theory")
            y -= 20
            c.drawString(
                50,
                y,
                "An ideal contraceptive should be user-friendly, easily available, and effective.",
            )
        else:
            c.drawString(50, y, f"Biology Revision Notes - Page {page_num}")
            y -= 20
            c.drawString(
                50,
                y,
                "Gametogenesis, fertilization, implantation, and embryonic development overview.",
            )
        c.showPage()

    c.save()


def test_real_33_page_pdf_extraction_and_export_pipeline(tmp_path: Path):
    sample_pdf = tmp_path / "biology_33_pages.pdf"
    _create_sample_33_page_biology_pdf(sample_pdf)

    inspected = inspect_pdf_pages(sample_pdf)
    assert len(inspected) == 33
    assert all(p.has_selectable_text for p in inspected)

    page_inputs = [
        PageTextInput(page_number=p.page_number, text=p.selectable_text)
        for p in inspected
    ]
    segments = detect_pyq_sections(page_inputs)

    expected_pyq_pages = {3, 4, 5, 8, 10, 11, 12, 14, 15, 17, 18, 22, 23, 25, 30}
    assert {s.page_number for s in segments} == expected_pyq_pages

    parsed = parse_segments_to_questions(segments)
    validated, warnings = validate_parsed_questions(parsed)

    assert len(validated) == len(expected_pyq_pages)
    assert all(len(q.options) == 4 for q in validated)
    assert all(q.exam_year == 2020 for q in validated)

    export_questions = [
        {
            "text_en": q.text_en,
            "text_hi": q.text_hi,
            "exam_name": q.exam_name,
            "exam_year": q.exam_year,
            "verification_status": "UNVERIFIED",
            "options": [
                {"label": o.label, "text_en": o.text_en, "text_hi": o.text_hi}
                for o in q.options
            ],
            "answer_key": None,
        }
        for q in validated
    ]

    paper_out = generate_question_paper_pdf(
        tmp_path / "generated_paper.pdf",
        {"title": "Biology 33-Page PYQ Extract", "subject_name": "Biology"},
        export_questions,
    )
    key_out = generate_answer_key_pdf(
        tmp_path / "generated_key.pdf",
        {"title": "Biology 33-Page PYQ Extract", "subject_name": "Biology"},
        export_questions,
        include_unverified=True,
    )

    assert paper_out.exists() and paper_out.stat().st_size > 1500
    assert key_out.exists() and key_out.stat().st_size > 1200
