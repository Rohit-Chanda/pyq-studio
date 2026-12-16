import hashlib
import re
from dataclasses import dataclass, field
from typing import List, Optional

from app.detectors.pyq_detector import (
    DetectedPyqSegment,
    is_practice_heading,
    is_pyq_heading,
)
from app.extractors.pdf_extractor import strip_hindi_text

DEVANAGARI_CHAR_RE = re.compile(r"[\u0900-\u097F]")
LATIN_CHAR_RE = re.compile(r"[A-Za-z]")

# Matches question starts like "1. text", "1) text", "Q.1 text", "Q. No. 1", "Question No. 25", "प्र. 1 text"
QUESTION_START_RE = re.compile(
    r"^(?:"
    r"Q(?:uestion|ues)?\.?\s*(?:No\.?\s*)?(\d{1,4})\s*$"
    r"|Q(?:uestion|ues)?\.?\s*(?:No\.?\s*)?(\d{1,4})\s+(.+)"
    r"|(\d{1,4})\s*[\.\)]\s+(.+)"
    r"|प्र(?:श्न)?\.?\s*(\d{1,4})\s+(.+)"
    r")$",
    re.IGNORECASE,
)

PAPER_HEADER_NOISE_RE = re.compile(
    r"^(?:total\s+questions?\s*:\s*\d+|english\s+questions?\s+only\s*[—\-].*|.+—\s*question\s+paper\s*\(.*\))$",
    re.IGNORECASE,
)

# Matches options like "(a) text", "a) text", "A. text", "(1) text", "(क) text"
OPTION_LINE_RE = re.compile(
    r"^\s*(?:\(([a-fA-F1-6क-च])\)|([a-fA-Fक-च])\)|([A-F])\.)\s*(.*)$"
)

# Standalone label-only line like "A." or "(a)"
STANDALONE_OPTION_LABEL_RE = re.compile(
    r"^\s*(?:\(([a-fA-F1-6क-च])\)|([a-fA-Fक-च])\)|([A-F])\.)\s*$"
)

# Inline multi-option splitter: "(a) foo (b) bar", "A. foo  B. bar", "a) foo b) bar"
INLINE_OPTION_SPLIT_RE = re.compile(
    r"(?:^|\s)(\([a-fA-F1-6क-च]\)|[a-fA-F]\)|[A-F]\.)\s+"
)

EXAM_NAMES_PATTERN = (
    r"NEET|AIPMT|AIIMS|JEE(?:\s*(?:Main|Advanced))?|UPSC(?:\s*CSE)?|"
    r"SSC(?:\s*(?:CGL|CHSL|MTS|GD|CPO|JE))?|"
    r"RRB(?:\s*(?:Group[-\s]?D|NTPC|ALP|JE|GD|Grade\s*[-–]?\s*[I1-3]+|Technicians?(?:\s*Grade\s*[I1-3]+)?))?|"
    r"NTPC(?:\s*(?:CBT\s*[-–]?\s*[12]|UG))?|"
    r"ALP|RRC(?:\s*Group[-\s]?D)?|IBPS|SBI|CBSE|NCERT|GATE|CDS|NDA|"
    r"BPSC|UPPSC|MPPSC|RAS|CUET|KVPY|JIPMER"
)

# Bracketed exam tags: [NEET 2021], (AIIMS 2018), [RRB Group-D, 11/12/2025 (Shift-1)]
EXAM_TAG_RE = re.compile(
    rf"[\[\(]((?:{EXAM_NAMES_PATTERN})[^\]\)]{{0,70}})[\]\)]",
    re.IGNORECASE,
)

# Unbracketed standalone exam metadata line: "RRB Group-D, 11/12/2025 (Shift-1)" or "NTPC CBT – 1, 24 Mar 2026 S1"
STANDALONE_EXAM_LINE_RE = re.compile(
    rf"^\s*(?:{EXAM_NAMES_PATTERN})\b.*?(?:\b(?:19[89]\d|20[0-3]\d)\b|\d{{1,2}}[-/]\d{{1,2}}[-/]\d{{2,4}}).*$",
    re.IGNORECASE,
)

YEAR_RE = re.compile(r"\b(19[89]\d|20[0-3]\d)\b")
SHIFT_RE = re.compile(
    r"\b(Shift\s*[-–:]?\s*(?:\d+|[IVX]+)|(?:1st|2nd|3rd|\d+(?:st|nd|rd|th))\s*shift|S\s*[-–]?\s*[1-4]|Morning|Evening|Afternoon|Paper\s*[-–]?\s*[I12]+)\b",
    re.IGNORECASE,
)
DATE_RE = re.compile(
    r"\b(\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4})\b",
    re.IGNORECASE,
)

HINDI_OPTION_TO_LATIN = {
    "क": "A",
    "ख": "B",
    "ग": "C",
    "घ": "D",
    "ङ": "E",
    "च": "F",
    "1": "A",
    "2": "B",
    "3": "C",
    "4": "D",
    "5": "E",
    "6": "F",
}


@dataclass
class ParsedOption:
    label: str
    text_en: Optional[str] = None
    text_hi: Optional[str] = None
    order_index: int = 0


@dataclass
class ParsedQuestion:
    question_number: Optional[str]
    text_en: Optional[str]
    text_hi: Optional[str]
    question_type: str = "MCQ_SINGLE"
    question_category: str = "PYQ"
    source_section: Optional[str] = None
    options: List[ParsedOption] = field(default_factory=list)
    exam_name: Optional[str] = None
    exam_date: Optional[str] = None
    exam_year: Optional[int] = None
    exam_shift: Optional[str] = None
    source_page_number: int = 1
    source_page_end: int = 1
    raw_extracted_text: str = ""
    extraction_confidence: float = 0.85
    needs_review: bool = False
    extraction_notes: Optional[str] = None
    content_hash: str = ""


SUB_STATEMENT_RE = re.compile(r"^\s*(?:\d{1,2}\s*[\.\)]|[ivxIVX]{1,4}\s*[\.\)])\s+\S")


def _split_bilingual_text(
    text: str, language_mode: str = "en", preserve_statements: bool = False
) -> tuple[Optional[str], Optional[str]]:
    """
    Separate English and Hindi lines cleanly when bilingual, or keep English-only
    when language_mode == 'en'. Preserves line breaks before numbered sub-statements
    (e.g. chemical equations '1) ...', '2) ...').
    """
    if language_mode == "en":
        cleaned = strip_hindi_text(text)
        if not cleaned:
            return None, None
        raw_lines = [re.sub(r"\s+", " ", ln).strip() for ln in cleaned.splitlines() if ln.strip()]
        if preserve_statements and (
            any(SUB_STATEMENT_RE.match(ln) for ln in raw_lines)
            or any(" | " in ln for ln in raw_lines)
        ):
            merged: List[str] = []
            for ln in raw_lines:
                if not merged or SUB_STATEMENT_RE.match(ln) or " | " in ln or " | " in merged[-1]:
                    merged.append(ln)
                else:
                    merged[-1] = f"{merged[-1]} {ln}"
            return ("\n".join(merged).strip() or None), None
        en_only = " ".join(raw_lines).strip() or None
        return en_only, None

    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    en_lines: List[str] = []
    hi_lines: List[str] = []

    for ln in lines:
        hi_count = len(DEVANAGARI_CHAR_RE.findall(ln))
        en_count = len(LATIN_CHAR_RE.findall(ln))
        if hi_count > 0 and en_count == 0:
            hi_lines.append(ln)
        elif hi_count > 0 and en_count > 0:
            if "/" in ln:
                parts = [p.strip() for p in ln.split("/", 1)]
                if (
                    len(DEVANAGARI_CHAR_RE.findall(parts[1])) > 0
                    and len(LATIN_CHAR_RE.findall(parts[0])) > 0
                ):
                    en_lines.append(parts[0])
                    hi_lines.append(parts[1])
                    continue
            if hi_count >= en_count:
                hi_lines.append(ln)
            else:
                en_lines.append(ln)
        else:
            en_lines.append(ln)

    en_text = " ".join(en_lines).strip() or None
    hi_text = " ".join(hi_lines).strip() or None
    return en_text, hi_text


def _normalize_option_label(raw_label: str) -> str:
    cleaned = raw_label.strip().upper()
    return HINDI_OPTION_TO_LATIN.get(cleaned, cleaned)


def _option_rank(raw_marker: str) -> int:
    clean = re.sub(r"[\(\)\.\s]", "", raw_marker).upper()
    mapped = HINDI_OPTION_TO_LATIN.get(clean, clean)
    if len(mapped) == 1 and "A" <= mapped <= "Z":
        return ord(mapped) - ord("A")
    return -1


def _expand_inline_options(line: str) -> List[str]:
    """
    Split a line like '(a) Mitosis (b) Meiosis' or 'A. Menstruation   B. Zygote formation'
    into separate option lines, while avoiding false splits on '(c) Both (a) and (b)'.
    """
    matches = list(INLINE_OPTION_SPLIT_RE.finditer(line))
    if len(matches) <= 1:
        return [line]

    valid_splits = [matches[0]]
    prev_rank = _option_rank(matches[0].group(1))
    for match in matches[1:]:
        rank = _option_rank(match.group(1))
        if rank > prev_rank and rank - prev_rank <= 2:
            valid_splits.append(match)
            prev_rank = rank

    if len(valid_splits) <= 1:
        return [line]

    chunks: List[str] = []
    prefix = line[: valid_splits[0].start()].strip()
    if prefix:
        chunks.append(prefix)

    for i, match in enumerate(valid_splits):
        start = match.start(1)
        end = valid_splits[i + 1].start(1) if i + 1 < len(valid_splits) else len(line)
        chunks.append(line[start:end].strip())
    return chunks


def _extract_exam_metadata(
    text: str,
) -> tuple[Optional[str], Optional[int], Optional[str], Optional[str]]:
    exam_name: Optional[str] = None
    exam_year: Optional[int] = None
    exam_shift: Optional[str] = None
    exam_date: Optional[str] = None

    # First check unbracketed standalone exam lines (e.g. "RRB Group-D, 11/12/2025 (Shift-1)")
    for ln in text.splitlines():
        if STANDALONE_EXAM_LINE_RE.match(ln.strip()):
            clean_ln = re.sub(r"\s+", " ", ln).strip()
            prefix_match = re.match(
                rf"^((?:{EXAM_NAMES_PATTERN}))",
                clean_ln,
                re.IGNORECASE,
            )
            exam_name = prefix_match.group(1).strip(" -–,") if prefix_match else clean_ln
            date_match = DATE_RE.search(clean_ln)
            if date_match:
                exam_date = date_match.group(1).strip()
            year_match = YEAR_RE.search(clean_ln)
            if year_match:
                exam_year = int(year_match.group(1))
            shift_match = SHIFT_RE.search(clean_ln)
            if shift_match:
                exam_shift = shift_match.group(1).strip()
            return exam_name, exam_year, exam_shift, exam_date

    tag_match = EXAM_TAG_RE.search(text)
    if tag_match:
        tag_content = tag_match.group(1).strip()
        exam_name = re.sub(r"\s+", " ", tag_content)
        year_match = YEAR_RE.search(tag_content)
        if year_match:
            exam_year = int(year_match.group(1))
        shift_match = SHIFT_RE.search(tag_content)
        if shift_match:
            exam_shift = shift_match.group(1).strip()
        date_match = DATE_RE.search(tag_content)
        if date_match:
            exam_date = date_match.group(1).strip()

    if exam_year is None:
        bracket_year = re.search(r"[\[\(](19[89]\d|20[0-3]\d)[\]\)]", text)
        if bracket_year:
            exam_year = int(bracket_year.group(1))

    return exam_name, exam_year, exam_shift, exam_date


def _compute_content_hash(
    q_text_en: Optional[str], q_text_hi: Optional[str], opts: List[ParsedOption]
) -> str:
    norm = "|".join(
        [
            (q_text_en or "").lower().strip(),
            (q_text_hi or "").lower().strip(),
            *[
                f"{o.label}:{(o.text_en or '').lower().strip()}:{(o.text_hi or '').lower().strip()}"
                for o in opts
            ],
        ]
    )
    norm = re.sub(r"\s+", " ", norm)
    return hashlib.sha256(norm.encode("utf-8")).hexdigest()


def _repair_detached_option_labels(lines: List[str]) -> List[str]:
    """
    If a layout still emits consecutive standalone option labels like:
      A.
      C.
      D.
      B.
      Menstruation
      Zygote formation
      Childbirth
      Embryonic development
    re-attach labels to the following non-empty text lines in sorted order.
    """
    result: List[str] = []
    i = 0
    while i < len(lines):
        # Detect a run of >= 2 consecutive standalone option labels
        label_run: List[str] = []
        j = i
        while j < len(lines):
            m = STANDALONE_OPTION_LABEL_RE.match(lines[j].strip())
            if not m:
                break
            raw_lbl = m.group(1) or m.group(2) or m.group(3)
            label_run.append(_normalize_option_label(raw_lbl))
            j += 1

        if len(label_run) >= 2:
            # Collect the next len(label_run) text lines that aren't headings/exam lines
            body_lines: List[str] = []
            k = j
            while k < len(lines) and len(body_lines) < len(label_run):
                candidate = lines[k].strip()
                if not candidate:
                    k += 1
                    continue
                if STANDALONE_EXAM_LINE_RE.match(candidate) or QUESTION_START_RE.match(candidate):
                    break
                body_lines.append(candidate)
                k += 1

            if len(body_lines) == len(label_run):
                # Pair sequentially (sorted labels A, B, C, D if column scan scrambled them)
                sorted_labels = sorted(label_run)
                for lbl, body in zip(sorted_labels, body_lines):
                    result.append(f"({lbl}) {body}")
                i = k
                continue

        result.append(lines[i])
        i += 1
    return result


def parse_segments_to_questions(
    segments: List[DetectedPyqSegment], language_mode: str = "en"
) -> List[ParsedQuestion]:
    """
    Parse ordered PYQ segments across pages into structured questions.
    Supports cross-page continuation, English-only filtering (language_mode='en'),
    and standalone exam metadata lines.
    """
    if not segments:
        return []

    questions: List[ParsedQuestion] = []
    current_q: Optional[dict] = None

    def flush_current():
        nonlocal current_q
        if not current_q:
            return
        raw_text = "\n".join(current_q["raw_lines"]).strip()
        if not raw_text:
            current_q = None
            return

        body_text = "\n".join(current_q["body_lines"]).strip()
        en_text, hi_text = _split_bilingual_text(
            body_text, language_mode=language_mode, preserve_statements=True
        )
        exam_name, exam_year, exam_shift, exam_date = _extract_exam_metadata(raw_text)

        # Strip bracketed exam tag cleanly if it wasn't on a standalone exam line
        parsed_options: List[ParsedOption] = []
        for idx, opt in enumerate(current_q["options"]):
            opt_raw = "\n".join(opt["lines"]).strip()
            opt_en, opt_hi = _split_bilingual_text(opt_raw, language_mode=language_mode)
            parsed_options.append(
                ParsedOption(
                    label=opt["label"],
                    text_en=opt_en,
                    text_hi=opt_hi,
                    order_index=idx,
                )
            )

        # Sort options cleanly by label (A, B, C, D...) if extracted slightly out of order
        parsed_options.sort(key=lambda o: _option_rank(o.label))
        for idx, opt in enumerate(parsed_options):
            opt.order_index = idx

        q_type = "MCQ_SINGLE" if len(parsed_options) >= 2 else "SUBJECTIVE"
        avg_conf = sum(current_q["confidences"]) / max(len(current_q["confidences"]), 1)

        notes: List[str] = []
        needs_review = False
        if not en_text and not hi_text:
            needs_review = True
            notes.append("Empty question text")
            avg_conf = min(avg_conf, 0.4)
        if q_type == "MCQ_SINGLE" and len(parsed_options) not in (4, 5):
            notes.append(f"Detected {len(parsed_options)} options")
            if len(parsed_options) < 4:
                needs_review = True
                avg_conf = min(avg_conf, 0.7)
        if q_type == "SUBJECTIVE" and re.search(r"\([a-d]\)", raw_text, re.IGNORECASE):
            needs_review = True
            notes.append("Possible missed options; verify manually")
            avg_conf = min(avg_conf, 0.65)
        if avg_conf < 0.78:
            needs_review = True

        # Classify PYQ vs PRACTICE per question:
        # PYQ if exam metadata was extracted OR segment was explicitly a PYQ heading
        has_exam_meta = bool(exam_name or exam_year or exam_date or exam_shift)
        seg_cat = current_q.get("section_category", "PYQ")
        q_category = "PYQ" if (has_exam_meta or seg_cat == "PYQ") else "PRACTICE"

        questions.append(
            ParsedQuestion(
                question_number=current_q["question_number"],
                text_en=en_text,
                text_hi=hi_text,
                question_type=q_type,
                question_category=q_category,
                source_section=current_q.get("source_section"),
                options=parsed_options,
                exam_name=exam_name,
                exam_date=exam_date,
                exam_year=exam_year,
                exam_shift=exam_shift,
                source_page_number=current_q["start_page"],
                source_page_end=current_q["end_page"],
                raw_extracted_text=raw_text,
                extraction_confidence=round(avg_conf, 3),
                needs_review=needs_review,
                extraction_notes="; ".join(notes) if notes else None,
                content_hash=_compute_content_hash(en_text, hi_text, parsed_options),
            )
        )
        current_q = None

    for seg in segments:
        if not seg.has_continuation_from_previous and current_q is not None:
            flush_current()

        raw_lines = seg.extracted_text.splitlines()
        if language_mode == "en":
            raw_lines = strip_hindi_text(seg.extracted_text).splitlines()

        filtered_lines = [
            ln
            for ln in raw_lines
            if ln.strip()
            and not is_pyq_heading(ln)
            and not is_practice_heading(ln)
            and not PAPER_HEADER_NOISE_RE.match(ln.strip())
        ]
        repaired_lines = _repair_detached_option_labels(filtered_lines)

        expanded_lines: List[str] = []
        for ln in repaired_lines:
            expanded_lines.extend(_expand_inline_options(ln))

        for line in expanded_lines:
            stripped = line.strip()
            if not stripped:
                continue

            # Standalone exam line (e.g. "RRB Group-D, 11/12/2025 (Shift-1)")
            if STANDALONE_EXAM_LINE_RE.match(stripped) and current_q is not None:
                current_q["raw_lines"].append(stripped)
                current_q["end_page"] = seg.page_number
                # Only mark question closed if options have already been collected
                if len(current_q["options"]) >= 2:
                    current_q["exam_closed"] = True
                continue

            q_match = QUESTION_START_RE.match(stripped)
            if q_match:
                q_num = q_match.group(1) or q_match.group(2) or q_match.group(4) or q_match.group(6)
                q_body = (q_match.group(3) or q_match.group(5) or q_match.group(7) or "").strip()

                # Detect numbered sub-statements (e.g. "1) C(s) + O2(g)...", "2) Na2SO4...")
                # inside an active question stem that has not collected any MCQ options yet.
                is_sub_statement = False
                if current_q is not None and len(current_q["options"]) == 0 and not current_q.get("exam_closed"):
                    prev_stem = " ".join(current_q["body_lines"]).strip()
                    prev_num_int = (
                        int(current_q["question_number"])
                        if current_q["question_number"] and current_q["question_number"].isdigit()
                        else None
                    )
                    cur_num_int = int(q_num) if q_num and q_num.isdigit() else None
                    # Case 1: unnumbered stem followed by "1) ...", "2) ...", "3) ...", "4) ..."
                    if prev_num_int is None and (
                        cur_num_int == 1 or current_q.get("has_sub_statements")
                    ):
                        is_sub_statement = True
                    # Case 2: numbered stem ending in ":" or "?" introducing "1) ..." sub-list
                    elif (
                        prev_num_int is not None
                        and cur_num_int == 1
                        and prev_stem.endswith((":", "?"))
                    ):
                        is_sub_statement = True
                    elif current_q.get("has_sub_statements") and cur_num_int is not None and cur_num_int <= 10:
                        is_sub_statement = True

                if is_sub_statement and current_q is not None:
                    current_q["has_sub_statements"] = True
                    current_q["body_lines"].append(stripped)
                    current_q["raw_lines"].append(stripped)
                    current_q["end_page"] = seg.page_number
                    continue

                flush_current()
                current_q = {
                    "question_number": q_num,
                    "body_lines": [q_body] if q_body else [],
                    "options": [],
                    "raw_lines": [stripped],
                    "start_page": seg.page_number,
                    "end_page": seg.page_number,
                    "confidences": [seg.confidence],
                    "exam_closed": False,
                    "has_sub_statements": False,
                    "section_category": seg.section_category,
                    "source_section": seg.source_section,
                }
                continue

            opt_match = OPTION_LINE_RE.match(stripped)
            if opt_match and current_q is not None and not current_q.get("exam_closed"):
                raw_label = opt_match.group(1) or opt_match.group(2) or opt_match.group(3)
                label = _normalize_option_label(raw_label)
                opt_text = opt_match.group(4).strip()
                current_q["options"].append({"label": label, "lines": [opt_text] if opt_text else []})
                current_q["raw_lines"].append(stripped)
                current_q["end_page"] = seg.page_number
                current_q["confidences"].append(seg.confidence)
                continue

            # If previous question had an exam tag line or already has >=4 options and a new sentence starts,
            # start a new unnumbered question instead of gluing it onto Option D!
            if current_q is not None and (
                current_q.get("exam_closed")
                or (len(current_q["options"]) >= 4 and stripped.endswith("?"))
            ):
                flush_current()

            if current_q is not None:
                current_q["raw_lines"].append(stripped)
                current_q["end_page"] = seg.page_number
                if current_q["options"]:
                    current_q["options"][-1]["lines"].append(stripped)
                else:
                    current_q["body_lines"].append(stripped)
            else:
                current_q = {
                    "question_number": None,
                    "body_lines": [stripped],
                    "options": [],
                    "raw_lines": [stripped],
                    "start_page": seg.page_number,
                    "end_page": seg.page_number,
                    "confidences": [seg.confidence],
                    "exam_closed": False,
                    "section_category": seg.section_category,
                    "source_section": seg.source_section,
                }

    flush_current()
    return questions
