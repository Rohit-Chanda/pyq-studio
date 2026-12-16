from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    BaseDocTemplate,
    Frame,
    FrameBreak,
    HRFlowable,
    KeepTogether,
    NextPageTemplate,
    PageTemplate,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from app.config import WorkerConfig

NAVY = colors.HexColor("#172554")
PRIMARY_BLUE = colors.HexColor("#2563EB")
TEXT_DARK = colors.HexColor("#1E293B")
MUTED = colors.HexColor("#64748B")
BORDER_GRAY = colors.HexColor("#CBD5E1")
BG_SUBTLE = colors.HexColor("#F8FAFC")

FONTS_DIR = Path(__file__).resolve().parents[2] / "fonts"


SUBSCRIPT_MAP = str.maketrans("₀₁₂₃₄₅₆₇₈₉", "0123456789")
SUPERSCRIPT_MAP = str.maketrans("⁰¹²³⁴⁵⁶₇⁸⁹⁺⁻", "0123456789+-")
# Fix accidental '₇' in superscript map
SUPERSCRIPT_MAP = {
    ord("⁰"): "0", ord("¹"): "1", ord("²"): "2", ord("³"): "3", ord("⁴"): "4",
    ord("⁵"): "5", ord("⁶"): "6", ord("⁷"): "7", ord("⁸"): "8", ord("⁹"): "9",
    ord("⁺"): "+", ord("⁻"): "-",
}

_SYMBOL_FONT_REGISTERED = False


def _format_chemistry_rich_text(text: str) -> str:
    """
    Escape XML and convert Unicode chemical subscripts/superscripts & arrows
    so Comfortaa renders equations cleanly without missing-glyph boxes.
    """
    escaped = escape(text).replace("\n", "<br/>")
    out: List[str] = []
    i = 0
    while i < len(escaped):
        ch = escaped[i]
        if ch in "₀₁₂₃₄₅₆₇₈₉":
            run = []
            while i < len(escaped) and escaped[i] in "₀₁₂₃₄₅₆₇₈₉":
                run.append(escaped[i].translate(SUBSCRIPT_MAP))
                i += 1
            out.append(f"<sub>{''.join(run)}</sub>")
            continue
        if ord(ch) in SUPERSCRIPT_MAP:
            run = []
            while i < len(escaped) and ord(escaped[i]) in SUPERSCRIPT_MAP:
                run.append(SUPERSCRIPT_MAP[ord(escaped[i])])
                i += 1
            out.append(f"<super>{''.join(run)}</super>")
            continue
        if ch in "→↑↓∆":
            if _SYMBOL_FONT_REGISTERED:
                out.append(f'<font name="PYQMathSymbol">{ch}</font>')
            else:
                out.append("-&gt;" if ch == "→" else ch)
            i += 1
            continue
        if ch == "⇌":
            out.append("&lt;=&gt;")
            i += 1
            continue
        out.append(ch)
        i += 1
    return "".join(out)


def register_multilingual_fonts() -> tuple[str, str, str]:
    """
    Register Comfortaa (Regular + Bold) for clean modern English typography,
    Arial/Segoe UI for math/chemistry arrows, plus a Devanagari-capable TrueType
    font (Nirmala/Noto) for optional Hindi text.
    Returns (latin_regular, latin_bold, hindi_regular).
    """
    global _SYMBOL_FONT_REGISTERED
    latin_regular = "Helvetica"
    latin_bold = "Helvetica-Bold"

    comfortaa_reg = FONTS_DIR / "Comfortaa-Regular.ttf"
    comfortaa_bold = FONTS_DIR / "Comfortaa-Bold.ttf"

    if comfortaa_reg.exists():
        try:
            pdfmetrics.registerFont(TTFont("Comfortaa", str(comfortaa_reg)))
            latin_regular = "Comfortaa"
            if comfortaa_bold.exists():
                pdfmetrics.registerFont(TTFont("ComfortaaBold", str(comfortaa_bold)))
                latin_bold = "ComfortaaBold"
            else:
                latin_bold = "Comfortaa"
            pdfmetrics.registerFontFamily(
                "Comfortaa",
                normal="Comfortaa",
                bold=latin_bold,
                italic="Comfortaa",
                boldItalic=latin_bold,
            )
        except Exception:
            latin_regular = "Helvetica"
            latin_bold = "Helvetica-Bold"

    hindi_regular = latin_regular
    hindi_candidates = [
        (WorkerConfig.DEVANAGARI_FONT_PATH, 0),
        (r"C:\Windows\Fonts\Nirmala.ttc", 0),
        (r"C:\Windows\Fonts\Nirmala.ttf", 0),
        ("/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf", 0),
    ]
    for candidate, subfont_idx in hindi_candidates:
        if candidate and Path(candidate).exists():
            try:
                if candidate.lower().endswith(".ttc"):
                    pdfmetrics.registerFont(
                        TTFont("PYQDevanagari", candidate, subfontIndex=subfont_idx)
                    )
                else:
                    pdfmetrics.registerFont(TTFont("PYQDevanagari", candidate))
                hindi_regular = "PYQDevanagari"
                break
            except Exception:
                continue

    for sym_path in (
        WorkerConfig.LATIN_FONT_PATH,
        r"C:\Windows\Fonts\arial.ttf",
        r"C:\Windows\Fonts\segoeui.ttf",
    ):
        if sym_path and Path(sym_path).exists():
            try:
                pdfmetrics.registerFont(TTFont("PYQMathSymbol", sym_path))
                _SYMBOL_FONT_REGISTERED = True
                break
            except Exception:
                continue

    return latin_regular, latin_bold, hindi_regular


def _draw_footer_and_divider(
    canvas,
    doc,
    title: str,
    font_name: str,
    col_top_y: Optional[float] = None,
    col_bottom_y: float = 15 * mm,
):
    canvas.saveState()
    width, _ = A4

    # Center vertical divider for 2-column question paper pages
    if col_top_y is not None:
        canvas.setStrokeColor(BORDER_GRAY)
        canvas.setLineWidth(0.5)
        canvas.line(width / 2.0, col_bottom_y, width / 2.0, col_top_y)

    # Bottom footer
    canvas.setStrokeColor(BORDER_GRAY)
    canvas.setLineWidth(0.5)
    canvas.line(12 * mm, 12 * mm, width - 12 * mm, 12 * mm)
    canvas.setFont(font_name, 7.5)
    canvas.setFillColor(MUTED)
    canvas.drawString(12 * mm, 7.5 * mm, f"PYQ Studio  |  {title[:70]}")
    canvas.drawRightString(width - 12 * mm, 7.5 * mm, f"Page {doc.page}")
    canvas.restoreState()


def _build_styles(
    regular_font: str, bold_font: str, hindi_font: str
) -> Dict[str, ParagraphStyle]:
    base = getSampleStyleSheet()
    return {
        "title": ParagraphStyle(
            "PYQTitle",
            parent=base["Heading1"],
            fontName=bold_font,
            fontSize=15,
            leading=19,
            textColor=NAVY,
            spaceAfter=3,
        ),
        "subtitle": ParagraphStyle(
            "PYQSubtitle",
            parent=base["Normal"],
            fontName=regular_font,
            fontSize=8.5,
            leading=12,
            textColor=MUTED,
            spaceAfter=6,
        ),
        "section": ParagraphStyle(
            "PYQSection",
            parent=base["Heading2"],
            fontName=bold_font,
            fontSize=10,
            leading=13,
            textColor=PRIMARY_BLUE,
            spaceBefore=6,
            spaceAfter=4,
        ),
        "question": ParagraphStyle(
            "PYQQuestion",
            parent=base["Normal"],
            fontName=regular_font,
            fontSize=8.8,
            leading=12.2,
            textColor=TEXT_DARK,
            spaceBefore=3,
            spaceAfter=2,
        ),
        "question_hi": ParagraphStyle(
            "PYQQuestionHi",
            parent=base["Normal"],
            fontName=hindi_font,
            fontSize=8.8,
            leading=12.5,
            textColor=TEXT_DARK,
            spaceAfter=2,
        ),
        "exam_meta": ParagraphStyle(
            "PYQExamMeta",
            parent=base["Normal"],
            fontName=regular_font,
            fontSize=7.3,
            leading=9.5,
            textColor=PRIMARY_BLUE,
            spaceAfter=2,
        ),
        "option": ParagraphStyle(
            "PYQOption",
            parent=base["Normal"],
            fontName=regular_font,
            fontSize=8.3,
            leading=11.2,
            textColor=TEXT_DARK,
            leftIndent=8,
            spaceAfter=1.2,
        ),
        "explanation": ParagraphStyle(
            "PYQExplanation",
            parent=base["Normal"],
            fontName=regular_font,
            fontSize=8.5,
            leading=12,
            textColor=MUTED,
            leftIndent=10,
            spaceAfter=5,
        ),
    }


def _build_question_stem_flowables(
    q_num_label: str,
    en_text: str,
    styles: Dict[str, ParagraphStyle],
    usable_col_w: float,
) -> List[Any]:
    """
    Build flowables for the English question stem, rendering consecutive pipe-delimited
    lookup table lines (e.g. Coding-Decoding Number/Symbol + Code grids) as real
    aligned ReportLab tables rather than plain pipe-separated strings.
    """
    lines = en_text.splitlines()
    blocks: List[tuple[str, List[str]]] = []
    for ln in lines:
        is_pipe = " | " in ln
        kind = "table" if is_pipe else "text"
        if not blocks or blocks[-1][0] != kind:
            blocks.append((kind, [ln]))
        else:
            blocks[-1][1].append(ln)

    flowables: List[Any] = []
    used_prefix = False

    for kind, group in blocks:
        if kind == "table" and len(group) >= 2:
            rows = [[c.strip() for c in r.split(" | ")] for r in group]
            # Auto-repair clipped "mber/Sym | bol 3" if present in older extracted data
            if len(rows[0]) >= 2 and rows[0][0].lower() in ("mber/sym", "number/sym") and rows[0][1].lower().startswith("bol "):
                rows[0] = ["Number/Symbol", rows[0][1][4:].strip(), *rows[0][2:]]

            col_count = max(len(r) for r in rows)
            normalized = [(r + [""] * (col_count - len(r)))[:col_count] for r in rows]

            first_col_len = max(len(r[0]) for r in normalized)
            if first_col_len > 6 and col_count > 3:
                first_w = min(16.5 * mm if col_count >= 10 else 21 * mm, usable_col_w * 0.26)
                other_w = (usable_col_w - first_w) / float(col_count - 1)
                col_widths = [first_w] + [other_w] * (col_count - 1)
            else:
                col_widths = [usable_col_w / float(col_count)] * col_count

            cell_font_size = 6.2 if col_count >= 12 else 7.2
            cell_style = ParagraphStyle(
                f"PYQStemCell_{col_count}",
                parent=styles["question"],
                fontSize=cell_font_size,
                leading=cell_font_size + 2.0,
                alignment=1,
                spaceAfter=0,
            )
            hdr_cell_style = ParagraphStyle(
                f"PYQStemHdrCell_{col_count}",
                parent=cell_style,
                fontName=styles["section"].fontName,
                textColor=NAVY,
            )

            tbl_data = []
            for r_i, row in enumerate(normalized):
                st = hdr_cell_style if r_i == 0 else cell_style
                formatted_row = []
                for c_i, c in enumerate(row):
                    cell_txt = c
                    if c_i == 0 and "/" in cell_txt and len(cell_txt) > 9:
                        cell_txt = cell_txt.replace("/", "/\n", 1)
                    formatted_row.append(
                        Paragraph(escape(cell_txt).replace("\n", "<br/>"), st)
                    )
                tbl_data.append(formatted_row)

            tbl = Table(tbl_data, colWidths=col_widths)
            tbl.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#F1F5F9")),
                        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                        ("TOPPADDING", (0, 0), (-1, -1), 2.5),
                        ("BOTTOMPADDING", (0, 0), (-1, -1), 2.5),
                        ("LEFTPADDING", (0, 0), (-1, -1), 1.5),
                        ("RIGHTPADDING", (0, 0), (-1, -1), 1.5),
                        ("GRID", (0, 0), (-1, -1), 0.45, BORDER_GRAY),
                    ]
                )
            )
            if not used_prefix:
                flowables.append(Paragraph(f"<b>{escape(q_num_label)}</b>", styles["question"]))
                used_prefix = True
            flowables.append(Spacer(1, 2.5))
            flowables.append(tbl)
            flowables.append(Spacer(1, 3))
        else:
            joined = "\n".join(group).strip()
            if not joined:
                continue
            html = _format_chemistry_rich_text(joined)
            if not used_prefix:
                flowables.append(Paragraph(f"<b>{escape(q_num_label)}</b> {html}", styles["question"]))
                used_prefix = True
            else:
                flowables.append(Paragraph(html, styles["question"]))

    return flowables


def generate_question_paper_pdf(
    output_path: Path,
    bank_meta: Dict[str, Any],
    questions: List[Dict[str, Any]],
) -> Path:
    """
    Generate a compact, professional 2-column A4 Question Paper PDF using Comfortaa font,
    keeping the full-width top header on Page 1 and never exposing correct answers.
    """
    output_path.parent.mkdir(parents=True, exist_ok=True)
    regular_font, bold_font, hindi_font = register_multilingual_fonts()
    styles = _build_styles(regular_font, bold_font, hindi_font)

    title = bank_meta.get("title") or "Question Paper"
    page_w, page_h = A4

    margin_x = 12 * mm
    margin_top = 12 * mm
    margin_bottom = 16 * mm
    gutter = 6 * mm
    col_w = (page_w - 2 * margin_x - gutter) / 2.0

    has_desc = bool((bank_meta.get("description") or "").strip())
    header_h = 33 * mm if has_desc else 26 * mm

    first_col_top = page_h - margin_top - header_h
    first_col_h = first_col_top - margin_bottom
    later_col_h = page_h - margin_top - margin_bottom

    doc = BaseDocTemplate(
        str(output_path),
        pagesize=A4,
        leftMargin=margin_x,
        rightMargin=margin_x,
        topMargin=margin_top,
        bottomMargin=margin_bottom,
        title=title,
    )

    header_frame = Frame(
        margin_x,
        first_col_top,
        page_w - 2 * margin_x,
        header_h,
        leftPadding=0,
        rightPadding=0,
        topPadding=0,
        bottomPadding=0,
        id="header",
    )
    first_left = Frame(
        margin_x,
        margin_bottom,
        col_w,
        first_col_h,
        leftPadding=0,
        rightPadding=2 * mm,
        topPadding=2 * mm,
        bottomPadding=0,
        id="first_left",
    )
    first_right = Frame(
        margin_x + col_w + gutter,
        margin_bottom,
        col_w,
        first_col_h,
        leftPadding=2 * mm,
        rightPadding=0,
        topPadding=2 * mm,
        bottomPadding=0,
        id="first_right",
    )
    later_left = Frame(
        margin_x,
        margin_bottom,
        col_w,
        later_col_h,
        leftPadding=0,
        rightPadding=2 * mm,
        topPadding=0,
        bottomPadding=0,
        id="later_left",
    )
    later_right = Frame(
        margin_x + col_w + gutter,
        margin_bottom,
        col_w,
        later_col_h,
        leftPadding=2 * mm,
        rightPadding=0,
        topPadding=0,
        bottomPadding=0,
        id="later_right",
    )

    doc.addPageTemplates(
        [
            PageTemplate(
                id="FirstPage",
                frames=[header_frame, first_left, first_right],
                onPage=lambda c, d: _draw_footer_and_divider(
                    c,
                    d,
                    title,
                    regular_font,
                    col_top_y=first_col_top - 1 * mm,
                    col_bottom_y=margin_bottom,
                ),
            ),
            PageTemplate(
                id="LaterPages",
                frames=[later_left, later_right],
                onPage=lambda c, d: _draw_footer_and_divider(
                    c,
                    d,
                    title,
                    regular_font,
                    col_top_y=page_h - margin_top,
                    col_bottom_y=margin_bottom,
                ),
            ),
        ]
    )

    story: List[Any] = []
    story.append(Paragraph(escape(title), styles["title"]))

    meta_parts = []
    if bank_meta.get("subject_name"):
        meta_parts.append(f"Subject: {bank_meta['subject_name']}")
    if bank_meta.get("chapter_name"):
        meta_parts.append(f"Chapter: {bank_meta['chapter_name']}")
    meta_parts.append(f"Total Questions: {len(questions)}")
    meta_parts.append(f"Generated: {datetime.now().strftime('%d %b %Y')}")
    story.append(Paragraph(escape("  |  ".join(meta_parts)), styles["subtitle"]))

    if has_desc:
        story.append(Paragraph(escape(bank_meta["description"]), styles["subtitle"]))

    story.append(HRFlowable(width="100%", thickness=1, color=NAVY, spaceAfter=4))
    # Switch subsequent pages to full-height 2-column template and move into Left Column
    story.append(NextPageTemplate("LaterPages"))
    story.append(FrameBreak())

    last_section: Optional[str] = None
    for idx, q in enumerate(questions, start=1):
        sec_title = q.get("section_title")
        if sec_title and sec_title != last_section:
            story.append(Paragraph(escape(sec_title), styles["section"]))
            last_section = sec_title

        q_block: List[Any] = []
        q_num_label = f"Q{idx}."
        exam_bits = []
        if q.get("exam_name"):
            exam_bits.append(str(q["exam_name"]))
        if q.get("exam_year") and str(q["exam_year"]) not in (q.get("exam_name") or ""):
            exam_bits.append(str(q["exam_year"]))
        if q.get("exam_shift"):
            exam_bits.append(str(q["exam_shift"]))
        if q.get("exam_date"):
            exam_bits.append(str(q["exam_date"]))

        en_text = (q.get("text_en") or "").strip()
        hi_text = (q.get("text_hi") or "").strip()

        if en_text:
            usable_col_w = col_w - 2.5 * mm
            q_block.extend(
                _build_question_stem_flowables(q_num_label, en_text, styles, usable_col_w)
            )
            if hi_text:
                hi_html = escape(hi_text).replace("\n", "<br/>")
                q_block.append(Paragraph(hi_html, styles["question_hi"]))
        elif hi_text:
            hi_html = escape(hi_text).replace("\n", "<br/>")
            q_block.append(
                Paragraph(
                    f"<b>{escape(q_num_label)}</b> {hi_html}", styles["question_hi"]
                )
            )

        if exam_bits:
            q_block.append(Paragraph(escape(f"[{' · '.join(exam_bits)}]"), styles["exam_meta"]))

        for opt in q.get("options") or []:
            label = escape(str(opt.get("label") or ""))
            o_en = (opt.get("text_en") or "").strip()
            o_hi = (opt.get("text_hi") or "").strip()
            opt_parts = []
            if o_en:
                opt_parts.append(_format_chemistry_rich_text(o_en))
            if o_hi:
                opt_parts.append(escape(o_hi))
            opt_body = " / ".join(opt_parts)
            q_block.append(Paragraph(f"<b>({label})</b> {opt_body}", styles["option"]))

        q_block.append(Spacer(1, 5))
        story.append(KeepTogether(q_block))

    doc.build(story)
    return output_path


def generate_answer_key_pdf(
    output_path: Path,
    bank_meta: Dict[str, Any],
    questions: List[Dict[str, Any]],
    include_unverified: bool = True,
    include_details: bool = False,
) -> Path:
    """
    Generate a compact A4 Answer Key PDF using Comfortaa font:
    - Uses a 4-group (8-column) Q.No / Answer grid so 100+ answers fit on 1 page.
    - Prints explanations only for questions that have explanations (or when include_details=True).
    """
    import math

    output_path.parent.mkdir(parents=True, exist_ok=True)
    regular_font, bold_font, hindi_font = register_multilingual_fonts()
    styles = _build_styles(regular_font, bold_font, hindi_font)

    title = f"{bank_meta.get('title') or 'Question Bank'} — Answer Key"
    doc = SimpleDocTemplate(
        str(output_path),
        pagesize=A4,
        leftMargin=14 * mm,
        rightMargin=14 * mm,
        topMargin=14 * mm,
        bottomMargin=16 * mm,
        title=title,
    )

    filtered_entries = []
    has_unverified = False
    for idx, q in enumerate(questions, start=1):
        ak = q.get("answer_key") or {}
        is_verified = bool(ak.get("is_verified")) and q.get("verification_status") == "VERIFIED"
        if not include_unverified and not is_verified:
            continue
        if not is_verified:
            has_unverified = True
        correct_label = (ak.get("correct_option_labels") or "").strip() or "—"
        filtered_entries.append((idx, q, ak, is_verified, correct_label))

    story: List[Any] = []
    story.append(Paragraph(escape(title), styles["title"]))
    story.append(
        Paragraph(
            escape(
                f"Generated: {datetime.now().strftime('%d %b %Y')}  |  "
                f"Answers: {len(filtered_entries)}  |  "
                f"{'All Questions' if include_unverified else 'Verified Only'}"
            ),
            styles["subtitle"],
        )
    )
    story.append(HRFlowable(width="100%", thickness=1, color=NAVY, spaceAfter=8))

    if filtered_entries:
        num_groups = 4 if len(filtered_entries) >= 8 else max(1, min(4, len(filtered_entries)))
        num_rows = math.ceil(len(filtered_entries) / num_groups)

        header_row: List[str] = []
        for _ in range(num_groups):
            header_row.extend(["Q. No.", "Ans"])

        table_rows: List[List[str]] = [header_row]
        for r in range(num_rows):
            row: List[str] = []
            for g in range(num_groups):
                entry_idx = g * num_rows + r
                if entry_idx < len(filtered_entries):
                    q_idx, _q, _ak, is_verified, correct_label = filtered_entries[entry_idx]
                    ans_display = correct_label if is_verified or correct_label == "—" else f"{correct_label}*"
                    row.extend([f"Q{q_idx}", ans_display])
                else:
                    row.extend(["", ""])
            table_rows.append(row)

        usable_w = 182 * mm
        pair_w = usable_w / num_groups
        col_widths = []
        for _ in range(num_groups):
            col_widths.extend([pair_w * 0.48, pair_w * 0.52])

        tbl = Table(table_rows, colWidths=col_widths, repeatRows=1)
        tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), NAVY),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), bold_font),
                    ("FONTNAME", (0, 1), (-1, -1), regular_font),
                    ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                    ("LEADING", (0, 0), (-1, -1), 10.5),
                    ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("GRID", (0, 0), (-1, -1), 0.4, BORDER_GRAY),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, BG_SUBTLE]),
                    ("TOPPADDING", (0, 0), (-1, -1), 3.5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
                    ("LEFTPADDING", (0, 0), (-1, -1), 4),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        # Bold the Q. No. columns for quick scanning
        for g in range(num_groups):
            tbl.setStyle(TableStyle([("FONTNAME", (g * 2, 1), (g * 2, -1), bold_font)]))

        story.append(tbl)
        if has_unverified and include_unverified:
            story.append(Spacer(1, 5))
            story.append(
                Paragraph(
                    "* Marked answers are unverified (review recommended).",
                    styles["subtitle"],
                )
            )
    else:
        story.append(
            Paragraph("No verified answers are available for export.", styles["subtitle"])
        )

    # Only include Explanations section if actual explanations exist (or include_details=True)
    entries_with_explanations = [
        entry
        for entry in filtered_entries
        if include_details
        or (entry[2].get("explanation_en") or "").strip()
        or (entry[2].get("explanation_hi") or "").strip()
    ]

    if entries_with_explanations:
        story.append(Spacer(1, 10))
        story.append(Paragraph("Explanations", styles["section"]))
        for q_idx, q, ak, is_verified, correct_label in entries_with_explanations:
            exp_en = (ak.get("explanation_en") or "").strip()
            exp_hi = (ak.get("explanation_hi") or "").strip()
            line_parts = [f"<b>Q{q_idx}. ({escape(correct_label)})</b>"]
            if exp_en:
                line_parts.append(_format_chemistry_rich_text(exp_en))
            if include_details and not exp_en and correct_label != "—":
                opt_texts = []
                for opt in q.get("options") or []:
                    if str(opt.get("label") or "").upper() in [
                        c.strip().upper() for c in correct_label.split(",")
                    ]:
                        if (opt.get("text_en") or "").strip():
                            opt_texts.append(_format_chemistry_rich_text(opt["text_en"].strip()))
                if opt_texts:
                    line_parts.append(" — ".join(opt_texts))
            story.append(Paragraph(" ".join(line_parts), styles["question"]))
            if exp_hi:
                story.append(Paragraph(escape(exp_hi), styles["explanation"]))

    doc.build(
        story,
        onFirstPage=lambda c, d: _draw_footer_and_divider(c, d, title, regular_font),
        onLaterPages=lambda c, d: _draw_footer_and_divider(c, d, title, regular_font),
    )
    return output_path
