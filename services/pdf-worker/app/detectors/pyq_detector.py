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

# Headings that usually indicate a transition back to theory or non-PYQ sections
NON_PYQ_SECTION_REGEXES = [
    re.compile(r"^\s*(chapter|unit|topic|summary|notes|introduction|key\s+concepts|theory|revision\s+notes)\b[:\-]?", re.IGNORECASE),
    re.compile(r"^\s*(answer\s+key|solutions|hints\s*(?:&|and)\s*solutions|explanations)\b[:\-]?", re.IGNORECASE),
]

# Signals that a page starts with continuation of a previous question or question sequence
CONTINUATION_START_REGEX = re.compile(
    r"^\s*(?:\([a-fA-F1-6]\)|[a-fA-F]\)|[A-F]\.|Q\.?\s*\d+|\d+[\.\)]|\([क-घ]\)|[क-घ]\))",
    re.MULTILINE,
)

QUESTION_MARKER_REGEX = re.compile(
    r"(?:^|\n)\s*(?:Q\.?\s*\d+|Question\s*\d+|\d{1,3}\s*[\.\)])\s+\S+",
    re.IGNORECASE,
)

OPTION_MARKER_REGEX = re.compile(
    r"(?:^|\n|\s)(?:\([a-dA-D]\)|[a-dA-D]\)|[A-D]\.|\([1-4]\)|\(\s*[क-घ]\s*\))\s+\S+"
)


def normalize_ocr_text_for_heading(line: str) -> str:
    """Normalize common OCR confusions for heading matching without mutating original text."""
    cleaned = line.strip()
    cleaned = re.sub(r"\s+", " ", cleaned)
    # Normalize common digit-letter OCR swaps in headings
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


def is_non_pyq_section_heading(line: str) -> bool:
    stripped = line.strip()
    if not stripped or len(stripped) > 90:
        return False
    # Do not treat a PYQ heading itself as non-PYQ
    if is_pyq_heading(stripped):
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
    detection_reason: str  # 'heading' | 'continuation'
    matched_heading: Optional[str] = None
    has_continuation_from_previous: bool = False
    continues_to_next: bool = False
    confidence: float = 0.9
    notes: List[str] = field(default_factory=list)


def _page_ends_incomplete(lines: List[str]) -> bool:
    """Heuristic: check whether the bottom of a PYQ page appears to spill onto the next page."""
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
    """Determine if a page without an explicit PYQ heading continues the previous PYQ section."""
    non_empty = [ln.strip() for ln in lines if ln.strip()]
    if not non_empty:
        return False

    head = "\n".join(non_empty[:10])
    # If the very first non-empty line is a theory/answer-key heading, it does not continue PYQs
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


def detect_pyq_sections(pages: List[PageTextInput]) -> List[DetectedPyqSegment]:
    """
    Inspect all pages in order, identify PYQ section starts/ends, and preserve
    cross-page question/option continuations without hardcoding page numbers.
    """
    segments: List[DetectedPyqSegment] = []
    in_pyq_mode = False
    prev_ended_incomplete = False

    for page in pages:
        lines = page.text.splitlines()
        heading_indices: List[tuple[int, str]] = []

        for idx, line in enumerate(lines):
            matched = is_pyq_heading(line)
            if matched:
                heading_indices.append((idx, matched))

        if heading_indices:
            # Page explicitly contains one or more PYQ headings.
            # Also check if content BEFORE the first heading continues a question from previous page!
            first_heading_idx, first_heading_label = heading_indices[0]
            if in_pyq_mode and first_heading_idx > 0:
                pre_lines = lines[:first_heading_idx]
                if _looks_like_pyq_continuation(pre_lines, prev_ended_incomplete):
                    pre_text = "\n".join(pre_lines).strip()
                    if pre_text:
                        segments.append(
                            DetectedPyqSegment(
                                page_number=page.page_number,
                                start_line_index=0,
                                end_line_index=first_heading_idx - 1,
                                extracted_text=pre_text,
                                detection_reason="continuation",
                                has_continuation_from_previous=True,
                                confidence=round(0.85 * page.ocr_confidence, 3),
                                notes=["Pre-heading continuation from previous PYQ page"],
                            )
                        )

            # Extract from the first PYQ heading until a non-PYQ section heading (if any)
            start_idx = first_heading_idx
            end_idx = len(lines) - 1
            for scan_idx in range(first_heading_idx + 1, len(lines)):
                if is_non_pyq_section_heading(lines[scan_idx]):
                    end_idx = scan_idx - 1
                    break

            section_lines = lines[start_idx : end_idx + 1]
            section_text = "\n".join(section_lines).strip()
            ended_early = end_idx < len(lines) - 1
            incomplete_tail = False if ended_early else _page_ends_incomplete(section_lines)

            segments.append(
                DetectedPyqSegment(
                    page_number=page.page_number,
                    start_line_index=start_idx,
                    end_line_index=end_idx,
                    extracted_text=section_text,
                    detection_reason="heading",
                    matched_heading=first_heading_label,
                    continues_to_next=incomplete_tail,
                    confidence=round(0.95 * page.ocr_confidence, 3),
                )
            )
            in_pyq_mode = not ended_early
            prev_ended_incomplete = incomplete_tail
            continue

        # No explicit PYQ heading on this page: check if it continues the previous PYQ page
        if in_pyq_mode and _looks_like_pyq_continuation(lines, prev_ended_incomplete):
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
                            has_continuation_from_previous=True,
                            continues_to_next=incomplete_tail,
                            confidence=round(0.82 * page.ocr_confidence, 3),
                            notes=["Detected as continuation of previous PYQ page"],
                        )
                    )
                    in_pyq_mode = not ended_early
                    prev_ended_incomplete = incomplete_tail
                    continue

        # Otherwise this page is non-PYQ (theory, cover, blank, etc.)
        in_pyq_mode = False
        prev_ended_incomplete = False

    return segments
