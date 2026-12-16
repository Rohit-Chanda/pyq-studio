import re
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import pymupdf

CID_PATTERN = re.compile(r"\(cid:\d+\)")
MEANINGFUL_CHAR_RE = re.compile(r"[A-Za-z0-9\u0900-\u097F]")
DEVANAGARI_RE = re.compile(r"[\u0900-\u097F]+")
STANDALONE_LABEL_TOKEN_RE = re.compile(
    r"^(?:\(([A-Fa-f1-6क-च])\)|([A-Fa-fक-च])\)|([A-F])\.)$"
)
BARE_LETTER_LABEL_RE = re.compile(r"^([A-F])$")
EXAM_HINT_RE = re.compile(
    r"^(?:RRB|RRC|ALP|NTPC|SSC|UPSC|NEET|AIPMT|AIIMS|JEE|IBPS|SBI|GATE|CDS|NDA|CBSE|CUET|BPSC|UPPSC|MPPSC|RAS)\b",
    re.IGNORECASE,
)
PROMO_FOOTER_RE = re.compile(
    r"(?:Live\s*\+\s*VOD|Contact\s*[-:]?\s*\d{7,}|Helpline|Batch\b.*\bFoundation|Telegram\s*:|Subscribe\b)",
    re.IGNORECASE,
)


@dataclass
class ExtractedPageInfo:
    page_number: int
    selectable_text: str
    has_selectable_text: bool
    image_count: int
    width: float
    height: float


def strip_hindi_text(text: str) -> str:
    """
    Remove Devanagari lines (including parenthesized English acronyms embedded inside
    Hindi translations) when opting out of Hindi extraction.
    """
    cleaned_lines: List[str] = []
    for raw_line in text.splitlines():
        if DEVANAGARI_RE.search(raw_line):
            # Preserve bilingual 'English / Hindi' split if left side has English
            if "/" in raw_line:
                left, right = raw_line.split("/", 1)
                if DEVANAGARI_RE.search(right) and not DEVANAGARI_RE.search(left) and re.search(r"[A-Za-z0-9]", left):
                    cleaned_lines.append(re.sub(r"\s{2,}", " ", left).strip())
                    continue
            # Otherwise remove Devanagari and discard lines that were predominantly Hindi
            hi_chars = len("".join(DEVANAGARI_RE.findall(raw_line)))
            en_chars = len(re.findall(r"[A-Za-z]", raw_line))
            if hi_chars >= en_chars:
                continue
            without_hi = DEVANAGARI_RE.sub("", raw_line)
            without_hi = re.sub(r"\s*/\s*$", "", without_hi)
            without_hi = re.sub(r"\s{2,}", " ", without_hi).strip()
            if re.search(r"[A-Za-z0-9]", without_hi):
                cleaned_lines.append(without_hi)
        else:
            stripped = raw_line.strip()
            if stripped:
                cleaned_lines.append(stripped)
    return "\n".join(cleaned_lines)


def _group_words_into_visual_lines(
    words: List[tuple], page_width: float
) -> List[Dict]:
    """
    Group PyMuPDF word tuples into visual line objects with bounding boxes.
    Splits wide horizontal gaps (> 12% page width) on the same row into separate
    column segments so left-column labels/metadata don't merge with right-column text.
    """
    if not words:
        return []

    heights = [float(w[3] - w[1]) for w in words if (w[3] - w[1]) > 0]
    median_h = sorted(heights)[len(heights) // 2] if heights else 12.0
    row_tol = max(5.0, min(11.0, median_h * 0.45))

    sorted_words = sorted(words, key=lambda w: (float(w[1] + w[3]) / 2.0, float(w[0])))

    rows: List[List[tuple]] = []
    row_y: Optional[float] = None
    cur_row: List[tuple] = []

    for w in sorted_words:
        if not str(w[4]).strip():
            continue
        y_mid = float(w[1] + w[3]) / 2.0
        if row_y is None or abs(y_mid - row_y) <= row_tol:
            row_y = y_mid if row_y is None else (row_y * 0.7 + y_mid * 0.3)
            cur_row.append(w)
        else:
            rows.append(sorted(cur_row, key=lambda item: float(item[0])))
            row_y = y_mid
            cur_row = [w]
    if cur_row:
        rows.append(sorted(cur_row, key=lambda item: float(item[0])))

    col_split_gap = max(36.0, page_width * 0.06)
    line_objs: List[Dict] = []

    for r in rows:
        segments: List[List[tuple]] = [[r[0]]]
        for w in r[1:]:
            prev = segments[-1][-1]
            if float(w[0]) - float(prev[2]) > col_split_gap:
                segments.append([w])
            else:
                segments[-1].append(w)

        for seg in segments:
            text = " ".join(str(w[4]).strip() for w in seg).strip()
            if not text:
                continue
            x0 = min(float(w[0]) for w in seg)
            y0 = min(float(w[1]) for w in seg)
            x1 = max(float(w[2]) for w in seg)
            y1 = max(float(w[3]) for w in seg)
            line_objs.append(
                {
                    "x0": x0,
                    "y0": y0,
                    "x1": x1,
                    "y1": y1,
                    "y_mid": (y0 + y1) / 2.0,
                    "text": text,
                }
            )

    return line_objs


def _extract_layout_preserving_text(page: pymupdf.Page, language_mode: str = "en") -> str:
    """
    Reconstruct clean reading order from PyMuPDF word bounding boxes:
    1. Group words into visual lines, then when language_mode == 'en' drop
       Hindi-dominant lines cleanly (including parenthesized tokens inside Hindi lines).
    2. Pair standalone option labels (A., B., C., D.) with their corresponding
       option text blocks to their right without leaving labels empty or merging adjacent options.
    3. Place side-column exam tags (e.g. RRB Group-D ...) after the option block.
    """
    words = page.get_text("words") or []
    if not words:
        raw = page.get_text("text") or ""
        return strip_hindi_text(raw) if language_mode == "en" else raw

    page_width = float(page.rect.width)
    page_height = float(page.rect.height)

    # Detect wide horizontal lookup tables (e.g. Coding-Decoding Number/Symbol + Code grids)
    # and map page words into table cells with left-overflow tolerance so long row labels
    # like "Number/Symbol" never get clipped to "mber/Sym | bol".
    table_bboxes: List[Tuple[float, float, float, float]] = []
    synthetic_table_lines: List[Dict] = []
    try:
        finder = page.find_tables()
        for tbl in getattr(finder, "tables", []) or []:
            tbl_rows = getattr(tbl, "rows", []) or []
            if len(tbl_rows) < 2 or not getattr(tbl, "bbox", None):
                continue
            tb = tuple(float(v) for v in tbl.bbox)
            col_count = max(len(getattr(r, "cells", []) or []) for r in tbl_rows)
            if col_count < 4:
                continue

            row_entries: List[List[str]] = []
            for r_obj in tbl_rows:
                ry0, ry1 = float(r_obj.bbox[1]), float(r_obj.bbox[3])
                cells = [c for c in (r_obj.cells or []) if c is not None]
                if not cells:
                    continue
                col_bounds = [(float(c[0]), float(c[2])) for c in cells]
                col_buckets: List[List[tuple]] = [[] for _ in col_bounds]
                col0_x1 = col_bounds[0][1]

                for w in words:
                    wx0, wy0, wx1, wy1, wtxt = float(w[0]), float(w[1]), float(w[2]), float(w[3]), str(w[4]).strip()
                    if not wtxt:
                        continue
                    wym = (wy0 + wy1) / 2.0
                    if not (ry0 - 3.0 <= wym <= ry1 + 3.0):
                        continue
                    if wx1 < tb[0] - 32.0 or wx0 > tb[2] + 15.0:
                        continue
                    wxm = (wx0 + wx1) / 2.0
                    # Left-overflowing row header token (e.g. "Number/Symbol") stays whole in col 0
                    if wx0 < col0_x1 - 2.0 and (wx0 < col_bounds[0][0] or len(wtxt) >= 4):
                        col_buckets[0].append(w)
                    else:
                        best_ci = min(
                            range(len(col_bounds)),
                            key=lambda ci: abs(wxm - (col_bounds[ci][0] + col_bounds[ci][1]) / 2.0),
                        )
                        col_buckets[best_ci].append(w)

                row_texts = [
                    " ".join(str(item[4]).strip() for item in sorted(b, key=lambda x: float(x[0]))).strip()
                    for b in col_buckets
                ]
                if any(row_texts):
                    row_entries.append(row_texts)

            if len(row_entries) < 2:
                continue

            table_bboxes.append((tb[0] - 32.0, tb[1] - 3.0, tb[2] + 15.0, tb[3] + 3.0))
            row_step = (tb[3] - tb[1]) / max(len(row_entries), 1)
            for r_idx, row_texts in enumerate(row_entries):
                non_empty_cells = [c for c in row_texts if c]
                if not non_empty_cells:
                    continue
                y0 = tb[1] + r_idx * row_step
                y1 = y0 + row_step
                synthetic_table_lines.append(
                    {
                        "x0": tb[0],
                        "y0": y0,
                        "x1": tb[2],
                        "y1": y1,
                        "y_mid": (y0 + y1) / 2.0,
                        "text": " | ".join(non_empty_cells),
                    }
                )
    except Exception:
        table_bboxes = []
        synthetic_table_lines = []

    if table_bboxes:
        words = [
            w
            for w in words
            if not any(
                tb[0] <= float(w[2]) and float(w[0]) <= tb[2]
                and tb[1] <= ((float(w[1]) + float(w[3])) / 2.0) <= tb[3]
                for tb in table_bboxes
            )
        ]

    line_objs = _group_words_into_visual_lines(words, page_width)
    if synthetic_table_lines:
        line_objs.extend(synthetic_table_lines)

    # Drop recurring slide promotional footer bars at the very bottom edge
    line_objs = [
        obj
        for obj in line_objs
        if not (obj["y0"] > page_height * 0.90 and PROMO_FOOTER_RE.search(obj["text"]))
    ]

    if language_mode == "en":
        filtered_objs: List[Dict] = []
        for obj in line_objs:
            raw_txt = obj["text"]
            # Preserve standalone option label when merged with a Hindi translation
            # (even if the Hindi line starts with numbers like "A. 1 और 4 केिल")
            lbl_hi_match = re.match(
                r"^((?:\([A-Fa-f]\)|[A-Fa-f]\)|[A-F]\.))\s+(.+)$",
                raw_txt,
            )
            if lbl_hi_match and DEVANAGARI_RE.search(lbl_hi_match.group(2)):
                lbl_tok = lbl_hi_match.group(1)
                filtered_objs.append({**obj, "text": lbl_tok, "x1": obj["x0"] + 22.0})
                continue

            cleaned = strip_hindi_text(raw_txt)
            if cleaned:
                filtered_objs.append({**obj, "text": cleaned})
        line_objs = filtered_objs

    # Identify standalone option label segments (e.g., "A.", "B.", "C.", "D.")
    label_indices: List[int] = []
    for idx, obj in enumerate(line_objs):
        if STANDALONE_LABEL_TOKEN_RE.match(obj["text"]):
            label_indices.append(idx)

    # Also detect vertically aligned bare letter badges ("A", "B", "C", "D" or "A Neutrons", "B", ...)
    bare_or_prefixed = []
    for idx, obj in enumerate(line_objs):
        m_bare = re.match(r"^([A-F])(?:\s+(.+))?$", obj["text"])
        if m_bare:
            bare_or_prefixed.append((idx, m_bare.group(1), m_bare.group(2)))

    if len(label_indices) < 2 and len(bare_or_prefixed) >= 2:
        xs = sorted(line_objs[i]["x0"] for i, _, _ in bare_or_prefixed)
        median_x = xs[len(xs) // 2]
        aligned = [
            (i, ltr, rest)
            for i, ltr, rest in bare_or_prefixed
            if abs(line_objs[i]["x0"] - median_x) <= 35.0
        ]
        # Verify at least 2 distinct sequential option letters (e.g. A, B, C, D) in that vertical column
        letters = [ltr for _, ltr, _ in aligned]
        if len(aligned) >= 2 and "A" in letters and "B" in letters:
            for i, ltr, rest in aligned:
                if rest:
                    line_objs[i] = {**line_objs[i], "text": f"{ltr}. {rest}"}
                else:
                    line_objs[i] = {**line_objs[i], "text": f"{ltr}."}
                    if i not in label_indices:
                        label_indices.append(i)

    if label_indices:
        used_indices = set(label_indices)
        sorted_lbl_indices = sorted(label_indices, key=lambda i: line_objs[i]["y_mid"])
        label_assignments: Dict[int, List[int]] = {i: [] for i in sorted_lbl_indices}

        # Collect candidate text segments positioned to the right of the option labels
        min_lbl_x1 = min(line_objs[i]["x1"] for i in sorted_lbl_indices)
        first_lbl_y = line_objs[sorted_lbl_indices[0]]["y_mid"]
        last_lbl_y = line_objs[sorted_lbl_indices[-1]]["y_mid"]

        right_col_candidates = [
            idx
            for idx, obj in enumerate(line_objs)
            if idx not in used_indices
            and min_lbl_x1 - 4.0 <= obj["x0"] <= min_lbl_x1 + page_width * 0.35
            and (first_lbl_y - 35.0) <= obj["y_mid"] <= (last_lbl_y + 28.0)
            and not EXAM_HINT_RE.match(obj["text"])
        ]
        right_col_candidates.sort(key=lambda idx: (line_objs[idx]["y_mid"], line_objs[idx]["x0"]))

        # If exact 1-to-1 count matches between standalone labels and right-column lines,
        # pair top-to-bottom directly (avoids equidistant midpoint ties!)
        if len(right_col_candidates) == len(sorted_lbl_indices):
            for li, cand_idx in zip(sorted_lbl_indices, right_col_candidates):
                label_assignments[li].append(cand_idx)
        else:
            # Nearest-label matching with directional bias (labels sit slightly below English start)
            for cand_idx in right_col_candidates:
                obj = line_objs[cand_idx]
                best_li = min(
                    sorted_lbl_indices,
                    key=lambda li: abs(obj["y_mid"] - (line_objs[li]["y_mid"] - 8.0)),
                )
                label_assignments[best_li].append(cand_idx)

        rebuilt: List[Dict] = []
        consumed_by_label = {idx for idxs in label_assignments.values() for idx in idxs}
        for idx, obj in enumerate(line_objs):
            if idx in used_indices:
                attached_idxs = sorted(
                    label_assignments[idx], key=lambda k: (line_objs[k]["y_mid"], line_objs[k]["x0"])
                )
                if attached_idxs:
                    combined_text = " ".join(line_objs[k]["text"] for k in attached_idxs)
                    rebuilt.append(
                        {
                            "x0": obj["x0"],
                            "y0": obj["y0"],
                            "x1": max(line_objs[k]["x1"] for k in attached_idxs),
                            "y1": max(line_objs[k]["y1"] for k in attached_idxs),
                            "y_mid": obj["y_mid"],
                            "text": f"{obj['text']} {combined_text}",
                        }
                    )
                else:
                    rebuilt.append(obj)
            elif idx not in consumed_by_label:
                rebuilt.append(obj)

        line_objs = rebuilt

    # Defer side-column exam tags ONLY when options actually sit to their right
    # in a two-column slide layout (not on stacked single-column multi-question pages).
    option_objs = [
        obj
        for obj in line_objs
        if re.match(r"^(?:\([A-Fa-f]\)|[A-Fa-f]\)|[A-F]\.)\s+\S", obj["text"])
    ]

    main_lines: List[Dict] = []
    deferred_exam_lines: List[Dict] = []

    for obj in sorted(line_objs, key=lambda o: (o["y_mid"], o["x0"])):
        has_side_options = any(
            opt["x0"] > obj["x1"] + 30.0 and abs(opt["y_mid"] - obj["y_mid"]) <= 45.0
            for opt in option_objs
        )
        if (
            has_side_options
            and obj["x1"] < page_width * 0.5
            and EXAM_HINT_RE.match(obj["text"])
        ):
            deferred_exam_lines.append(obj)
        else:
            main_lines.append(obj)

    ordered = main_lines + deferred_exam_lines
    return "\n".join(obj["text"] for obj in ordered)


def is_selectable_text_usable(text: str) -> bool:
    """
    Determine whether PyMuPDF/pdfplumber extracted meaningful selectable text
    rather than empty content or broken CID font encoding.
    """
    if not text:
        return False
    stripped = text.strip()
    if len(stripped) < 35:
        return False
    cid_hits = len(CID_PATTERN.findall(stripped))
    if cid_hits > 5:
        return False
    meaningful = len(MEANINGFUL_CHAR_RE.findall(stripped))
    if meaningful < 25:
        return False
    replacement_chars = stripped.count("\ufffd")
    if replacement_chars > max(5, len(stripped) * 0.1):
        return False
    return True


def inspect_pdf_pages(pdf_path: Path, language_mode: str = "en") -> List[ExtractedPageInfo]:
    """Extract layout-aware selectable text and metadata for every page of a PDF."""
    pages: List[ExtractedPageInfo] = []
    doc = pymupdf.open(str(pdf_path))
    try:
        plumber_doc = None
        try:
            import pdfplumber

            plumber_doc = pdfplumber.open(str(pdf_path))
        except Exception:
            plumber_doc = None

        for idx in range(len(doc)):
            page = doc[idx]
            text = _extract_layout_preserving_text(page, language_mode=language_mode)

            if not is_selectable_text_usable(text) and plumber_doc is not None:
                try:
                    plumber_text = plumber_doc.pages[idx].extract_text(layout=True) or ""
                    if language_mode == "en":
                        plumber_text = strip_hindi_text(plumber_text)
                    if is_selectable_text_usable(plumber_text):
                        text = plumber_text
                except Exception:
                    pass

            usable = is_selectable_text_usable(text)
            images = page.get_images(full=False)
            rect = page.rect
            pages.append(
                ExtractedPageInfo(
                    page_number=idx + 1,
                    selectable_text=text,
                    has_selectable_text=usable,
                    image_count=len(images),
                    width=float(rect.width),
                    height=float(rect.height),
                )
            )
    finally:
        if "plumber_doc" in locals() and plumber_doc is not None:
            try:
                plumber_doc.close()
            except Exception:
                pass
        doc.close()

    return pages


def render_pdf_page_to_png(
    pdf_path: Path, page_number: int, output_path: Path, dpi: int = 200
) -> Path:
    """Render a 1-based PDF page to a PNG image for OCR or side-by-side review."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    doc = pymupdf.open(str(pdf_path))
    try:
        page = doc[page_number - 1]
        zoom = dpi / 72.0
        matrix = pymupdf.Matrix(zoom, zoom)
        pix = page.get_pixmap(matrix=matrix, alpha=False)
        pix.save(str(output_path))
        return output_path
    finally:
        doc.close()


def extract_page_diagrams(
    pdf_path: Path, page_number: int, output_dir: Path, min_dimension: int = 90
) -> List[Path]:
    """
    Extract meaningful embedded raster figures/diagrams from a PYQ page,
    skipping tiny icons, wide slide banners, solid-color/mask layers,
    and recurring watermark/branding logos reused across >= 3 pages.
    """
    import io
    from collections import Counter
    from PIL import Image, ImageStat

    saved: List[Path] = []
    output_dir.mkdir(parents=True, exist_ok=True)
    doc = pymupdf.open(str(pdf_path))
    try:
        xref_page_counts: Counter = Counter()
        if len(doc) >= 3:
            for p_idx in range(len(doc)):
                seen_on_page = {info[0] for info in doc[p_idx].get_images(full=False)}
                for xr in seen_on_page:
                    xref_page_counts[xr] += 1

        page = doc[page_number - 1]
        page_w = float(page.rect.width)
        images = page.get_images(full=True)
        for img_idx, img_info in enumerate(images, start=1):
            xref = img_info[0]
            # Skip recurring watermarks/logos appearing on >= 3 pages
            if len(doc) >= 3 and xref_page_counts.get(xref, 0) >= 3:
                continue
            try:
                base_img = doc.extract_image(xref)
                w = int(base_img.get("width", 0))
                h = int(base_img.get("height", 0))
                if w < min_dimension or h < min_dimension:
                    continue
                # Skip wide decorative header/footer banners
                aspect = max(w / max(h, 1), h / max(w, 1))
                if aspect > 4.2 or (w > page_w * 0.85 and h < 140):
                    continue

                img_bytes = base_img["image"]
                pil_img = Image.open(io.BytesIO(img_bytes)).convert("L")
                stat = ImageStat.Stat(pil_img)
                # Skip uniform/solid black/white masks or backgrounds
                if stat.stddev[0] < 12.0:
                    continue

                ext = base_img.get("ext", "png")
                out_file = output_dir / f"page_{page_number}_fig_{img_idx}.{ext}"
                out_file.write_bytes(img_bytes)
                saved.append(out_file)
            except Exception:
                continue
    finally:
        doc.close()
    return saved
