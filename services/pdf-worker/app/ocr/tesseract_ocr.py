import os
import shutil
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

import cv2
import numpy as np
import pytesseract
from PIL import Image
from pytesseract import Output

from app.config import WorkerConfig


@dataclass
class OcrResult:
    text: str
    confidence: float
    languages_used: str
    warning: Optional[str] = None


def configure_tesseract() -> Optional[str]:
    """Resolve Tesseract executable on Windows or PATH, and prefer local tessdata if it has hin."""
    configured = WorkerConfig.TESSERACT_CMD
    exe_path: Optional[str] = None
    if configured and Path(configured).exists():
        pytesseract.pytesseract.tesseract_cmd = configured
        exe_path = configured
    else:
        found = shutil.which("tesseract")
        if found:
            pytesseract.pytesseract.tesseract_cmd = found
            exe_path = found

    if exe_path:
        local_tessdata = Path(__file__).resolve().parents[2] / "tessdata"
        if (local_tessdata / "hin.traineddata").exists() and (
            local_tessdata / "eng.traineddata"
        ).exists():
            os.environ["TESSDATA_PREFIX"] = str(local_tessdata)

    return exe_path


def resolve_available_languages(requested: str) -> tuple[str, Optional[str]]:
    """
    Verify requested Tesseract languages (e.g. 'eng+hin') are installed.
    Falls back cleanly to installed subset with a descriptive warning.
    """
    try:
        installed = set(pytesseract.get_languages(config=""))
    except Exception as exc:
        return "eng", f"Could not query Tesseract languages ({exc}); attempting 'eng'"

    req_parts = [p.strip() for p in requested.split("+") if p.strip()]
    available = [lang for lang in req_parts if lang in installed]
    missing = [lang for lang in req_parts if lang not in installed]

    if not available:
        if "eng" in installed:
            return "eng", f"Requested OCR languages {req_parts} missing; falling back to 'eng'"
        return requested, f"Tesseract languages {req_parts} not found in {sorted(installed)}"

    warning = None
    if missing:
        warning = (
            f"Tesseract language pack(s) missing: {', '.join(missing)}. "
            f"Using '{'+'.join(available)}'. Install hin.traineddata for Hindi OCR."
        )
    return "+".join(available), warning


def preprocess_image_for_ocr(image_path: Path) -> Image.Image:
    """
    Apply OpenCV preprocessing (grayscale, denoise, adaptive thresholding)
    to improve OCR accuracy on scanned educational PDFs.
    """
    img = cv2.imread(str(image_path))
    if img is None:
        return Image.open(str(image_path))

    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    denoised = cv2.medianBlur(gray, 3)

    # Use Otsu binary thresholding when image is mostly dark/light scan; keep grayscale crisp
    _, thresh = cv2.threshold(denoised, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    return Image.fromarray(thresh)


def run_ocr_on_image(image_path: Path, languages: Optional[str] = None) -> OcrResult:
    """Run Tesseract OCR on an image file and return text with mean word confidence."""
    exe = configure_tesseract()
    if not exe:
        return OcrResult(
            text="",
            confidence=0.0,
            languages_used="",
            warning=(
                "Tesseract OCR executable not found. Install Tesseract OCR for Windows "
                "and set TESSERACT_CMD in .env."
            ),
        )

    lang_spec, lang_warning = resolve_available_languages(
        languages or WorkerConfig.TESSERACT_LANGUAGES
    )

    processed_pil = preprocess_image_for_ocr(image_path)
    config = "--oem 3 --psm 6"

    data = pytesseract.image_to_data(
        processed_pil, lang=lang_spec, config=config, output_type=Output.DICT
    )
    text = pytesseract.image_to_string(processed_pil, lang=lang_spec, config=config)

    confidences = []
    for raw_conf, word in zip(data.get("conf", []), data.get("text", [])):
        try:
            c = float(raw_conf)
            if c >= 0 and str(word).strip():
                confidences.append(c / 100.0)
        except (ValueError, TypeError):
            continue

    mean_conf = sum(confidences) / len(confidences) if confidences else 0.5
    return OcrResult(
        text=text,
        confidence=round(mean_conf, 3),
        languages_used=lang_spec,
        warning=lang_warning,
    )
