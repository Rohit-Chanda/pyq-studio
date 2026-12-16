from pathlib import Path
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

from app.detectors.pyq_detector import PageTextInput, detect_pyq_sections
from app.extractors.pdf_extractor import inspect_pdf_pages
from app.parsers.question_parser import parse_segments_to_questions


def test_parse_bilingual_and_cross_page_questions():
    pages = [
        PageTextInput(
            page_number=3,
            text=(
                "Previous Years Questions\n"
                "1. Which hormone reaches peak level in the middle of menstrual cycle? [NEET 2021 Shift-1]\n"
                "मासिक धर्म चक्र के मध्य में कौन सा हार्मोन चरम स्तर पर पहुँचता है?\n"
                "(a) LH / एलएच\n"
                "(b) FSH / एफएसएच"
            ),
        ),
        PageTextInput(
            page_number=4,
            text=(
                "(c) Estrogen / एस्ट्रोजन\n"
                "(d) Progesterone / प्रोजेस्टेरोन\n"
                "2. Identify the correct statement regarding IVF. [AIIMS 2019]\n"
                "(a) ZIFT transfers zygote into fallopian tube\n"
                "(b) IUT transfers embryo with >8 blastomeres into uterus\n"
                "(c) Both (a) and (b)\n"
                "(d) None of these\n"
                "(e) Cannot be determined"
            ),
        ),
    ]

    segments = detect_pyq_sections(pages)
    questions = parse_segments_to_questions(segments, language_mode="en+hi")

    assert len(questions) == 2

    q1 = questions[0]
    assert q1.question_number == "1"
    assert q1.source_page_number == 3
    assert q1.source_page_end == 4
    assert q1.exam_name == "NEET 2021 Shift-1"
    assert q1.exam_year == 2021
    assert q1.exam_shift == "Shift-1"
    assert "hormone reaches peak" in (q1.text_en or "")
    assert "मासिक धर्म चक्र" in (q1.text_hi or "")
    assert len(q1.options) == 4
    assert q1.options[0].label == "A"
    assert q1.options[0].text_en == "LH"
    assert q1.options[0].text_hi == "एलएच"

    q2 = questions[1]
    assert q2.question_number == "2"
    assert q2.source_page_number == 4
    assert len(q2.options) == 5  # Supports >4 options dynamically


def test_english_only_mode_and_detached_options_and_rrb_exam_tag():
    pages = [
        PageTextInput(
            page_number=1,
            text=(
                "Previous Year Questions\n"
                "When the egg is not fertilized in a female human, which of the following processes\n"
                "occurs?\n"
                "मािामानवमें, जबअंडाननषेचचतनिींिोतािै, तोननम्नसलखितमेंिेकौन-िीप्रक्रक्रयािोती\n"
                "िै?\n"
                "A.\n"
                "C.\n"
                "D.\n"
                "B.\n"
                "Menstruation\n"
                "मासिक धमम\n"
                "Zygote formation\n"
                "युग्मनज ननमामण\n"
                "Childbirth\n"
                "प्रिव\n"
                "Embryonic development\n"
                "भ्रूण ववकाि\n"
                "RRB Group-D, 11/12/2025 (Shift-1)"
            ),
        )
    ]

    segments = detect_pyq_sections(pages)
    questions = parse_segments_to_questions(segments, language_mode="en")

    assert len(questions) == 1
    q = questions[0]
    assert q.text_en == "When the egg is not fertilized in a female human, which of the following processes occurs?"
    assert q.text_hi is None
    assert q.exam_name == "RRB Group-D"
    assert q.exam_date == "11/12/2025"
    assert q.exam_year == 2025
    assert q.exam_shift == "Shift-1"
    assert [(o.label, o.text_en, o.text_hi) for o in q.options] == [
        ("A", "Menstruation", None),
        ("B", "Zygote formation", None),
        ("C", "Childbirth", None),
        ("D", "Embryonic development", None),
    ]


def test_layout_preserving_grid_options_pdf(tmp_path: Path):
    """Verify 2-column grid option labels (A, B, C, D) stay paired with their text."""
    pdf_path = tmp_path / "grid_options.pdf"
    c = canvas.Canvas(str(pdf_path), pagesize=A4)
    c.setFont("Helvetica", 11)
    c.drawString(50, 780, "Previous Years Questions")
    c.drawString(
        50,
        755,
        "1. When the egg is not fertilized in a female human, which process occurs?",
    )
    # 2x2 grid options at separate x/y coordinates
    c.drawString(50, 720, "A.")
    c.drawString(75, 720, "Menstruation")
    c.drawString(300, 720, "B.")
    c.drawString(325, 720, "Zygote formation")
    c.drawString(50, 695, "C.")
    c.drawString(75, 695, "Childbirth")
    c.drawString(300, 695, "D.")
    c.drawString(325, 695, "Embryonic development")
    c.drawString(50, 665, "RRB Group-D, 11/12/2025 (Shift-1)")
    c.showPage()
    c.save()

    pages = inspect_pdf_pages(pdf_path, language_mode="en")
    segments = detect_pyq_sections(
        [PageTextInput(page_number=p.page_number, text=p.selectable_text) for p in pages]
    )
    questions = parse_segments_to_questions(segments, language_mode="en")

    assert len(questions) == 1
    q = questions[0]
    assert q.exam_name == "RRB Group-D"
    assert q.exam_date == "11/12/2025"
    assert q.exam_shift == "Shift-1"
    assert [(o.label, o.text_en) for o in q.options] == [
        ("A", "Menstruation"),
        ("B", "Zygote formation"),
        ("C", "Childbirth"),
        ("D", "Embryonic development"),
    ]


def test_chemistry_multi_equation_statements_and_bare_option_badges():
    pages = [
        PageTextInput(
            page_number=18,
            text=(
                "Previous Year Questions\n"
                "Which of the following is/are the example(s) of double displacement reaction?\n"
                "1) C (s) + O₂ (g) → CO₂ (g).\n"
                "2) Na₂SO₄ (aq) + BaCl₂ (aq) → BaSO₄ (s) + 2NaCl (aq)\n"
                "3) Pb (s) + CuCl₂ (aq) → PbCl₂ (aq) + Cu (s)\n"
                "4) CaCO₃ (s) →CaO (s) + CO₂ (g)\n"
                "A. 1 and 4 only\n"
                "B. 1, 2 and 3 only\n"
                "C. Only 2\n"
                "D. 2 and 3Only\n"
                "RRB Technicians Grade III 23/12/2024 Shift 2"
            ),
        )
    ]
    segs = detect_pyq_sections(pages)
    qs = parse_segments_to_questions(segs, language_mode="en")
    assert len(qs) == 1
    q = qs[0]
    assert "1) C (s) + O₂ (g) → CO₂ (g)." in (q.text_en or "")
    assert "4) CaCO₃ (s) →CaO (s) + CO₂ (g)" in (q.text_en or "")
    assert q.exam_name == "RRB Technicians Grade III"
    assert q.exam_date == "23/12/2024"
    assert q.exam_shift == "Shift 2"
    assert len(q.options) == 4


def test_railway_series_q_no_headers_ntpc_tags_and_coding_tables(tmp_path):
    """
    Verify Railway Series PDFs with standalone 'Q. No. N' headers, unbracketed
    'NTPC 21 Jun 2025 S2' / 'NTPC CBT - 1, 24 Mar 2026 S1' exam lines, paper title
    chrome, and bordered horizontal Coding-Decoding tables parse cleanly.
    """
    import pymupdf

    pdf_path = tmp_path / "coding_decoding_sample.pdf"
    doc = pymupdf.open()

    # Page 1: Title header + Q. No. 1 (NTPC) + Q. No. 2 (untagged practice)
    p1 = doc.new_page(width=595, height=842)
    p1.insert_text((70, 60), "Coding Decoding (1) — Railway Series — Question Paper (English)", fontsize=14)
    p1.insert_text((150, 82), "English questions only — answers and annotations removed", fontsize=10)
    p1.insert_text((250, 102), "Total questions: 25", fontsize=9)

    p1.insert_text((60, 140), "Q. No. 1", fontsize=11)
    p1.insert_text((60, 156), "NTPC 21 Jun 2025 S2", fontsize=9)
    p1.insert_text((60, 174), "In a certain code language, FBHP is coded as JFLT. How is HDJR coded?", fontsize=11)
    p1.insert_text((75, 196), "a) LVHN", fontsize=10)
    p1.insert_text((75, 212), "b) LHVN", fontsize=10)
    p1.insert_text((75, 228), "c) LHNV", fontsize=10)
    p1.insert_text((75, 244), "d) LVNH", fontsize=10)

    p1.insert_text((60, 280), "Q. No. 2", fontsize=11)
    p1.insert_text((60, 296), "NTPC CBT - 1, 24 Mar 2026 S1", fontsize=9)
    p1.insert_text((60, 314), "In a certain code language, 'TOUR' is coded as '2374'. What is code for 'I'?", fontsize=11)
    p1.insert_text((75, 336), "a) 4", fontsize=10)
    p1.insert_text((75, 352), "b) 3", fontsize=10)
    p1.insert_text((75, 368), "c) 6", fontsize=10)
    p1.insert_text((75, 384), "d) 7", fontsize=10)

    # Page 2: Q. No. 21 with 8-column bordered lookup table
    p2 = doc.new_page(width=595, height=842)
    p2.insert_text((60, 60), "Q. No. 21", fontsize=11)
    p2.insert_text((60, 76), "NTPC CBT 1 19 Jun 2025 S1", fontsize=9)
    p2.insert_text((60, 94), "What will be the code for 849@ using the table?", fontsize=11)

    x_cols = [50, 140, 200, 260, 320, 380, 440, 500, 560]
    y_rows = [120, 145, 170]
    for y in y_rows:
        p2.draw_line((x_cols[0], y), (x_cols[-1], y))
    for x in x_cols:
        p2.draw_line((x, y_rows[0]), (x, y_rows[-1]))

    row1 = ["Number/Symbol", "3", "#", "8", "$", "4", "9", "@"]
    row2 = ["Code", "B", "S", "D", "F", "L", "U", "C"]
    for c_i, val in enumerate(row1):
        p2.insert_text((x_cols[c_i] + 6, y_rows[0] + 17), val, fontsize=9)
    for c_i, val in enumerate(row2):
        p2.insert_text((x_cols[c_i] + 6, y_rows[1] + 17), val, fontsize=9)

    p2.insert_text((75, 198), "a) DLUC", fontsize=10)
    p2.insert_text((75, 214), "b) CLUD", fontsize=10)
    p2.insert_text((75, 230), "c) DULC", fontsize=10)
    p2.insert_text((75, 246), "d) DLLC", fontsize=10)

    doc.save(str(pdf_path))
    doc.close()

    raw_pages = inspect_pdf_pages(pdf_path, language_mode="en")
    page_inputs = [
        PageTextInput(page_number=p.page_number, text=p.selectable_text)
        for p in raw_pages
    ]
    segments = detect_pyq_sections(page_inputs, extraction_mode="all_mcqs")
    assert [s.page_number for s in segments] == [1, 2]

    questions = parse_segments_to_questions(segments, language_mode="en")
    assert len(questions) == 3

    q1, q2, q21 = questions
    assert q1.question_number == "1"
    assert q1.exam_name == "NTPC"
    assert q1.exam_date == "21 Jun 2025"
    assert q1.exam_year == 2025
    assert q1.exam_shift == "S2"
    assert q1.question_category == "PYQ"
    assert "Total questions" not in (q1.text_en or "")
    assert [o.text_en for o in q1.options] == ["LVHN", "LHVN", "LHNV", "LVNH"]

    assert q2.question_number == "2"
    assert "NTPC CBT" in (q2.exam_name or "")
    assert q2.exam_date == "24 Mar 2026"
    assert q2.exam_shift == "S1"

    assert q21.question_number == "21"
    assert "Number/Symbol | 3 | # | 8 | $ | 4 | 9 | @" in (q21.text_en or "")
    assert "Code | B | S | D | F | L | U | C" in (q21.text_en or "")
    assert len(q21.options) == 4

    # Verify PDF generation renders pipe-delimited lookup tables cleanly as aligned ReportLab tables
    from app.generators.pdf_generator import generate_question_paper_pdf

    out_pdf = tmp_path / "coding_paper.pdf"
    generate_question_paper_pdf(
        output_path=out_pdf,
        bank_meta={"title": "Coding Decoding", "subject_name": "Reasoning"},
        questions=[
            {
                "question_number": q21.question_number,
                "text_en": (
                    "What will be the code for 849@?\n"
                    "mber/Sym | bol 3 | # | 8 | $ | 7 | & | 6 | * | 4 | ^ | 2 | @ | 9 | +\n"
                    "Code | B | S | D | F | G | H | J | K | L | P | R | C | U | Y"
                ),
                "exam_name": q21.exam_name,
                "exam_year": q21.exam_year,
                "exam_shift": q21.exam_shift,
                "exam_date": q21.exam_date,
                "options": [{"label": o.label, "text_en": o.text_en} for o in q21.options],
            }
        ],
    )
    assert out_pdf.exists() and out_pdf.stat().st_size > 1500
    gen_doc = pymupdf.open(str(out_pdf))
    gen_txt = "\n".join(p.get_text("text") for p in gen_doc)
    gen_doc.close()
    assert "Number/\nSymbol" in gen_txt or "Number/Symbol" in gen_txt
    assert "mber/Sym" not in gen_txt
