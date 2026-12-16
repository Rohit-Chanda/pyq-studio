import re
from dataclasses import dataclass, field
from typing import List, Optional

# OCR-tolerant regex patterns for PYQ headings (English + Hindi)
PYQ_HEADING_REGEXES = [
    re.compile(
        r"\bprev[il1o0u]+s\s+year['’`]?s?\s+quest[il1o0]+ns?\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\bprev[il1o0u]+s\s+quest[il1o0]+ns?\b",
        re.IGNORECASE,
    ),
    re.compile(r"\bp\.?\s*y\.?\s*q\.?s?\b", re.IGNORECASE),
    re.compile(r"(विगत|पिछले)\s+वर्ष[ोंो]?\s+के\s+प्रश्न"),
    re.compile(r"पूर्व\s+परीक्षा\s+प्रश्न"),
]

# Headings for practice / exercise / model question sections
PRACTICE_HEADING_REGEXES = [
    re.compile(
        r"\b(?:practice|model|expected|important|sample|revision|chapter[-\s]*wise)\s+quest[il1o0]+ns?\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b(?:practice\s+set|exercise|test\s+yourself|self\s+assessment|multiple\s+choice\s+questions?|m\.?c\.?q\.?s?)\b",
        re.IGNORECASE,
    ),
    re.compile(r"(अभ्यास|मॉडल|महत्वपूर्ण)\s+प्रश्न"),
]

# Headings that usually indicate non-question sections (theory, answer keys, TOC)
NON_PYQ_SECTION_REGEXES = [
    re.compile(
        r"^\s*(?:chapter|unit|topic|summary|notes|introduction|key\s+concepts|theory|revision\s+notes|table\s+of\s+contents|index)\b[:\-]?",
        re.IGNORECASE,
    ),
    re.compile(
        r"^\s*(?:answer\s+key|solutions|hints\s*(?:&|and)\s*solutions|explanations)\b[:\-]?",
        re.IGNORECASE,
    ),
]

ANSWER_OR_INDEX_PAGE_RE = re.compile(
    r"^\s*(?:answer\s+key|solutions|hints\s*(?:&|and)\s*solutions|table\s+of\s+contents|syllabus|index)\b",
    re.IGNORECASE,
)

# Exam signals for classifying structural / practice-headed questions as PYQ
EXAM_TAG_SIGNAL_RE = re.compile(
    r"\b(?:RRB|RRC|ALP|NTPC|SSC|UPSC|NEET|AIPMT|AIIMS|JEE|IBPS|SBI|GATE|CDS|NDA|CBSE|CUET|BPSC|UPPSC|MPPSC|RAS|JIPMER)\b"
    r".{0,45}\b(?:19[89]\d|20[0-3]\d|Shift|S[1-4]|\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4})",
    re.IGNORECASE,
)

# Question stem cues for structural MCQ detection
QUESTION_CUE_RE = re.compile(
    r"(?:\?\s*$|_+|\b(?:which\s+of\s+the\s+following|select\s+the\s+(?:correct|incorrect)|"
    r"identify\s+the|consider\s+the\s+following|choose\s+the|refers\s+to|"
    r"is\s+an\s+example\s+of|find\s+the\s+(?:correct|incorrect)|what\s+(?:is|are|happens)|"
    r"how\s+(?:does|do|can)|why\s+(?:is|are|does)|in\s+the\s+given|in\s+a\s+certain\s+code)\b)",
    re.IGNORECASE | re.MULTILINE,
)

CONTINUATION_START_REGEX = re.compile(
    r"^\s*(?:\([a-fA-F1-6]\)|[a-fA-F]\)|[A-F]\.|Q(?:uestion|ues)?\.?\s*(?:No\.?\s*)?\d+|\d+[\.\)]|\([क-घ]\)|[क-घ]\))",
    re.MULTILINE,
)

QUESTION_MARKER_REGEX = re.compile(
    r"(?:^|\n)\s*(?:Q(?:uestion|ues)?\.?\s*(?:No\.?\s*)?\d{1,4}|\d{1,3}\s*[\.\)])(?:\s+\S|\s*$)",
    re.IGNORECASE,
)

OPTION_MARKER_REGEX = re.compile(
    r"(?:^|\n|\s)(?:\([a-dA-D]\)|[a-dA-D]\)|[A-D]\.|\([1-4]\)|\(\s*[क-घ]\s*\))\s+\S+"
)


def normalize_ocr_text_for_heading(line: str) -> str:
    """Normalize common OCR confusions for heading matching without mutating original text."""
    cleaned = line.strip()
    cleaned = re.sub(r"\s+", " ", cleaned)
    cleaned = cleaned.replace("0", "o").replace("1", "i").replace("|", "l")
    return cleaned


def is_pyq_heading(line: str) -> Optional[str]:
    """Return matched heading pattern label if line is a PYQ section heading."""
    if not line or len(line.strip()) > 120:
        return None
    normalized = normalize_ocr_text_for_heading(line)
    for idx, pattern in enumerate(PYQ_HEADING_REGEXES):
        if pattern.search(normalized) or pattern.search(line):
            return f"pattern_{idx}:{line.strip()[:80]}"
    return None


def is_practice_heading(line: str) -> Optional[str]:
    """Return matched label if line is a Practice / Exercise / Model Questions heading."""
    if not line or len(line.strip()) > 120:
        return None
    normalized = normalize_ocr_text_for_heading(line)
    for idx, pattern in enumerate(PRACTICE_HEADING_REGEXES):
        if pattern.search(normalized) or pattern.search(line):
            return f"practice_{idx}:{line.strip()[:80]}"
    return None


def _compile_custom_patterns(custom_headings: Optional[List[str]]) -> List[re.Pattern]:
    patterns: List[re.Pattern] = []
    for raw in custom_headings or []:
        cleaned = raw.strip()
        if len(cleaned) >= 2:
            patterns.append(re.compile(re.escape(cleaned), re.IGNORECASE))
    return patterns


def _match_heading(
    line: str,
    extraction_mode: str,
    custom_patterns: List[re.Pattern],
) -> Optional[tuple[str, str, str]]:
    """
    Return (matched_label, category, clean_heading_text) if line matches a target
    heading for the requested extraction_mode, else None.
    """
    pyq = is_pyq_heading(line)
    if pyq:
        return pyq, "PYQ", line.strip()[:80]

    for idx, pat in enumerate(custom_patterns):
        if pat.search(line):
            return f"custom_{idx}:{line.strip()[:80]}", "PRACTICE", line.strip()[:80]

    if extraction_mode in ("pyq_and_practice", "all_mcqs"):
        prac = is_practice_heading(line)
        if prac:
            return prac, "PRACTICE", line.strip()[:80]

    return None


def is_non_pyq_section_heading(line: str) -> bool:
    stripped = line.strip()
    if not stripped or len(stripped) > 90:
        return False
    if is_pyq_heading(stripped) or is_practice_heading(stripped):
        return False
    return any(p.search(stripped) for p in NON_PYQ_SECTION_REGEXES)


@dataclass
class PageTextInput:
    page_number: int
    text: str
    used_ocr: bool = False
    ocr_confidence: float = 1.0


@dataclass
class DetectedPyqSegment:
    page_number: int
    start_line_index: int
    end_line_index: int
    extracted_text: str
    detection_reason: str  # 'heading' | 'continuation' | 'structural'
    matched_heading: Optional[str] = None
    section_category: str = "PYQ"  # 'PYQ' | 'PRACTICE'
    source_section: Optional[str] = None
    has_continuation_from_previous: bool = False
    continues_to_next: bool = False
    confidence: float = 0.9
    notes: List[str] = field(default_factory=list)


def _page_ends_incomplete(lines: List[str]) -> bool:
    """Heuristic: check whether the bottom of a question page appears to spill onto the next page."""
    non_empty = [ln.strip() for ln in lines if ln.strip()]
    if not non_empty:
        return False
    tail = "\n".join(non_empty[-8:])
    last_line = non_empty[-1]

    options_in_tail = len(OPTION_MARKER_REGEX.findall(tail))
    if options_in_tail >= 4:
        return False

    has_q = bool(QUESTION_MARKER_REGEX.search(tail))
    if has_q and options_in_tail < 4:
        return True
    if not re.search(r"[.?!।\]\)]$", last_line) and options_in_tail < 2:
        return True
    return False


def _looks_like_pyq_continuation(lines: List[str], prev_ended_incomplete: bool) -> bool:
    """Determine if a page without an explicit heading continues the previous question section."""
    non_empty = [ln.strip() for ln in lines if ln.strip()]
    if not non_empty:
        return False

    head = "\n".join(non_empty[:10])
    if is_non_pyq_section_heading(non_empty[0]):
        return False

    starts_with_option = bool(
        re.match(r"^\s*(?:\([a-fA-F1-6क-च]\)|[a-fA-F]\)|[A-F]\.|\([क-घ]\)|[क-घ]\))", head)
    )
    has_options = len(OPTION_MARKER_REGEX.findall("\n".join(non_empty[:20]))) >= 2

    if starts_with_option and has_options:
        return True
    if prev_ended_incomplete and has_options:
        return True
    return False


def _detect_structural_mcq_page(
    page: PageTextInput,
) -> Optional[DetectedPyqSegment]:
    """
    Detect a page containing MCQs even when its top banner is a chapter/topic name
    (e.g. 'Chemical Reaction') rather than 'Previous Year Questions'.
    Rejects pure theory notes, numbered tables without options, and answer keys.
    """
    lines = page.text.splitlines()
    non_empty = [ln.strip() for ln in lines if ln.strip()]
    if len(non_empty) < 3:
        return None

    # Never capture Answer Key / Solutions / TOC pages as questions
    if ANSWER_OR_INDEX_PAGE_RE.match(non_empty[0]):
        return None

    full_text = "\n".join(non_empty)
    option_hits = OPTION_MARKER_REGEX.findall(full_text)
    if len(option_hits) < 2:
        return None

    has_exam_tag = bool(EXAM_TAG_SIGNAL_RE.search(full_text))
    has_q_cue = bool(QUESTION_CUE_RE.search(full_text) or QUESTION_MARKER_REGEX.search(full_text))
    if not (has_exam_tag or has_q_cue):
        return None

    # Skip leading title/subtitle/question-count chrome before the first question marker
    first_non_empty_idx = next(i for i, ln in enumerate(lines) if ln.strip())
    first_line = lines[first_non_empty_idx].strip()
    start_idx = first_non_empty_idx
    source_section = "Structural MCQ"

    first_q_line_idx = next(
        (
            i
            for i, ln in enumerate(lines)
            if ln.strip() and QUESTION_MARKER_REGEX.match(ln.strip())
        ),
        None,
    )
    if first_q_line_idx is not None and 0 < first_q_line_idx <= 6:
        pre_lines = [lines[i].strip() for i in range(first_q_line_idx) if lines[i].strip()]
        if pre_lines and not any(OPTION_MARKER_REGEX.match(" " + pl) for pl in pre_lines):
            source_section = pre_lines[0][:65]
            start_idx = first_q_line_idx
    else:
        looks_like_banner = (
            len(first_line) <= 65
            and not first_line.endswith(("?", ".", ":", "।"))
            and not OPTION_MARKER_REGEX.match(" " + first_line)
            and not QUESTION_MARKER_REGEX.match(first_line)
            and not EXAM_TAG_SIGNAL_RE.search(first_line)
            and len(non_empty) >= 4
        )
        if looks_like_banner:
            source_section = first_line
            start_idx = first_non_empty_idx + 1

    section_lines = lines[start_idx:]
    section_text = "\n".join(section_lines).strip()
    if not section_text:
        return None

    category = "PYQ" if has_exam_tag else "PRACTICE"
    incomplete_tail = _page_ends_incomplete(section_lines)

    return DetectedPyqSegment(
        page_number=page.page_number,
        start_line_index=start_idx,
        end_line_index=len(lines) - 1,
        extracted_text=section_text,
        detection_reason="structural",
        matched_heading=None,
        section_category=category,
        source_section=source_section,
        continues_to_next=incomplete_tail,
        confidence=round((0.92 if has_exam_tag else 0.86) * page.ocr_confidence, 3),
        notes=[f"Detected via MCQ structure ({source_section})"],
    )


def detect_pyq_sections(
    pages: List[PageTextInput],
    extraction_mode: str = "pyq_only",
    custom_headings: Optional[List[str]] = None,
) -> List[DetectedPyqSegment]:
    """
    Inspect all pages in order, identify PYQ (and optionally Practice / Chapter MCQ)
    sections, preserve cross-page continuations, and classify PYQ vs PRACTICE.
    """
    if extraction_mode not in ("pyq_only", "pyq_and_practice", "all_mcqs"):
        extraction_mode = "pyq_only"

    custom_patterns = _compile_custom_patterns(custom_headings)
    segments: List[DetectedPyqSegment] = []
    in_question_mode = False
    active_category = "PYQ"
    active_section: Optional[str] = None
    prev_ended_incomplete = False

    for page in pages:
        lines = page.text.splitlines()
        heading_hits: List[tuple[int, str, str, str]] = []

        for idx, line in enumerate(lines):
            matched = _match_heading(line, extraction_mode, custom_patterns)
            if matched:
                lbl, cat, clean_txt = matched
                heading_hits.append((idx, lbl, cat, clean_txt))

        if heading_hits:
            first_idx, first_lbl, first_cat, clean_heading = heading_hits[0]
            if in_question_mode and first_idx > 0:
                pre_lines = lines[:first_idx]
                if _looks_like_pyq_continuation(pre_lines, prev_ended_incomplete):
                    pre_text = "\n".join(pre_lines).strip()
                    if pre_text:
                        segments.append(
                            DetectedPyqSegment(
                                page_number=page.page_number,
                                start_line_index=0,
                                end_line_index=first_idx - 1,
                                extracted_text=pre_text,
                                detection_reason="continuation",
                                section_category=active_category,
                                source_section=active_section,
                                has_continuation_from_previous=True,
                                confidence=round(0.85 * page.ocr_confidence, 3),
                                notes=["Pre-heading continuation from previous question page"],
                            )
                        )

            start_idx = first_idx
            end_idx = len(lines) - 1
            for scan_idx in range(first_idx + 1, len(lines)):
                if is_non_pyq_section_heading(lines[scan_idx]):
                    end_idx = scan_idx - 1
                    break

            section_lines = lines[start_idx : end_idx + 1]
            section_text = "\n".join(section_lines).strip()
            ended_early = end_idx < len(lines) - 1
            incomplete_tail = False if ended_early else _page_ends_incomplete(section_lines)

            # Promote practice/custom-headed block to PYQ if it actually carries an exam tag
            resolved_cat = (
                "PYQ"
                if (first_cat == "PYQ" or EXAM_TAG_SIGNAL_RE.search(section_text))
                else "PRACTICE"
            )

            segments.append(
                DetectedPyqSegment(
                    page_number=page.page_number,
                    start_line_index=start_idx,
                    end_line_index=end_idx,
                    extracted_text=section_text,
                    detection_reason="heading",
                    matched_heading=first_lbl,
                    section_category=resolved_cat,
                    source_section=clean_heading,
                    continues_to_next=incomplete_tail,
                    confidence=round(0.95 * page.ocr_confidence, 3),
                )
            )
            in_question_mode = not ended_early
            active_category = resolved_cat
            active_section = clean_heading
            prev_ended_incomplete = incomplete_tail
            continue

        # Check continuation from previous active question section
        if in_question_mode and _looks_like_pyq_continuation(lines, prev_ended_incomplete):
            end_idx = len(lines) - 1
            for scan_idx, line in enumerate(lines):
                if is_non_pyq_section_heading(line):
                    end_idx = scan_idx - 1
                    break

            if end_idx >= 0:
                section_lines = lines[: end_idx + 1]
                section_text = "\n".join(section_lines).strip()
                ended_early = end_idx < len(lines) - 1
                incomplete_tail = False if ended_early else _page_ends_incomplete(section_lines)

                if section_text:
                    segments.append(
                        DetectedPyqSegment(
                            page_number=page.page_number,
                            start_line_index=0,
                            end_line_index=end_idx,
                            extracted_text=section_text,
                            detection_reason="continuation",
                            section_category=active_category,
                            source_section=active_section,
                            has_continuation_from_previous=True,
                            continues_to_next=incomplete_tail,
                            confidence=round(0.82 * page.ocr_confidence, 3),
                            notes=["Detected as continuation of previous question page"],
                        )
                    )
                    in_question_mode = not ended_early
                    prev_ended_incomplete = incomplete_tail
                    continue

        # In 'all_mcqs' mode, inspect pages without headings for structural MCQs
        if extraction_mode == "all_mcqs":
            structural_seg = _detect_structural_mcq_page(page)
            if structural_seg:
                segments.append(structural_seg)
                in_question_mode = True
                active_category = structural_seg.section_category
                active_section = structural_seg.source_section
                prev_ended_incomplete = structural_seg.continues_to_next
                continue

        in_question_mode = False
        active_category = "PYQ"
        active_section = None
        prev_ended_incomplete = False

    return segments
