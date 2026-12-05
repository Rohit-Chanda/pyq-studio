from pathlib import Path
from app.generators.pdf_generator import (
    generate_answer_key_pdf,
    generate_question_paper_pdf,
)


def test_generate_question_paper_and_separate_answer_key(tmp_path: Path):
    questions = [
        {
            "section_title": "Section A: Human Reproduction",
            "text_en": "Which hormone induces ovulation?",
            "text_hi": "अंडोत्सर्ग को कौन सा हार्मोन प्रेरित करता है?",
            "exam_name": "NEET",
            "exam_year": 2021,
            "verification_status": "VERIFIED",
            "options": [
                {"label": "A", "text_en": "LH", "text_hi": "एलएच"},
                {"label": "B", "text_en": "FSH", "text_hi": "एफएसएच"},
                {"label": "C", "text_en": "Progesterone", "text_hi": ""},
                {"label": "D", "text_en": "Oxytocin", "text_hi": ""},
            ],
            "answer_key": {
                "correct_option_labels": "A",
                "explanation_en": "LH surge triggers ovulation around day 14.",
                "is_verified": True,
            },
        }
    ]
    bank_meta = {
        "title": "Biology Reproduction PYQs",
        "subject_name": "Biology",
        "chapter_name": "Human Reproduction",
    }

    paper_path = generate_question_paper_pdf(
        tmp_path / "paper.pdf", bank_meta, questions
    )
    key_path = generate_answer_key_pdf(
        tmp_path / "key.pdf", bank_meta, questions, include_unverified=False
    )

    assert paper_path.exists() and paper_path.stat().st_size > 1000
    assert key_path.exists() and key_path.stat().st_size > 1000
