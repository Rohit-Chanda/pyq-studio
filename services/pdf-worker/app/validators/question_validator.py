from typing import List, Tuple
from app.parsers.question_parser import ParsedQuestion


def validate_parsed_questions(
    questions: List[ParsedQuestion],
) -> Tuple[List[ParsedQuestion], List[str]]:
    """
    Validate parsed questions without discarding low-confidence items.
    Instead, annotate them with needs_review=True and collect validation warnings.
    """
    warnings: List[str] = []
    validated: List[ParsedQuestion] = []

    for idx, q in enumerate(questions, start=1):
        # Skip purely decorative noise lines under 5 chars with no options
        total_len = len((q.text_en or "") + (q.text_hi or ""))
        if total_len < 5 and len(q.options) == 0:
            warnings.append(
                f"Skipped trivial non-question fragment on page {q.source_page_number}: '{q.raw_extracted_text[:40]}'"
            )
            continue

        # Only flag missing question number if question also lacks a complete MCQ structure
        if q.question_number is None and not (len(q.options) >= 4 and (q.text_en or q.text_hi)):
            q.needs_review = True
            q.extraction_confidence = min(q.extraction_confidence, 0.65)
            note = "Missing question number"
            q.extraction_notes = f"{q.extraction_notes}; {note}" if q.extraction_notes else note
            warnings.append(f"Question #{idx} on page {q.source_page_number}: {note}")

        # Ensure unique ordered option labels if duplicate labels occurred from OCR
        seen_labels = set()
        for opt in q.options:
            if opt.label in seen_labels:
                q.needs_review = True
                q.extraction_confidence = min(q.extraction_confidence, 0.6)
                note = f"Duplicate option label '{opt.label}'"
                q.extraction_notes = (
                    f"{q.extraction_notes}; {note}" if q.extraction_notes else note
                )
            seen_labels.add(opt.label)

        validated.append(q)

    return validated, warnings
