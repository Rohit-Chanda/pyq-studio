import os
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse
from dotenv import load_dotenv

ROOT_DIR = Path(__file__).resolve().parents[3]
load_dotenv(ROOT_DIR / ".env")


def _clean_pg_dsn(raw_url: str) -> str:
    """Strip Prisma-specific '?schema=...' query parameter for libpq/psycopg."""
    parsed = urlparse(raw_url)
    if not parsed.query:
        return raw_url
    filtered = [(k, v) for k, v in parse_qsl(parsed.query) if k != "schema"]
    return urlunparse(parsed._replace(query=urlencode(filtered)))


def _ensure_postgres_bin_on_path() -> None:
    """Help Windows locate libpq.dll if PostgreSQL bin is not yet on PATH."""
    pg_root = Path(r"C:\Program Files\PostgreSQL")
    if not pg_root.exists():
        return
    for ver_dir in sorted(pg_root.iterdir(), reverse=True):
        bin_dir = ver_dir / "bin"
        if bin_dir.is_dir():
            bin_str = str(bin_dir)
            if bin_str not in os.environ.get("PATH", ""):
                os.environ["PATH"] = bin_str + os.pathsep + os.environ.get("PATH", "")
            if hasattr(os, "add_dll_directory"):
                try:
                    os.add_dll_directory(bin_str)
                except OSError:
                    pass
            break


_ensure_postgres_bin_on_path()


class WorkerConfig:
    DATABASE_URL: str = _clean_pg_dsn(
        os.getenv(
            "DATABASE_URL",
            "postgresql://postgres:postgres@localhost:5432/pyq_studio?schema=public",
        )
    )
    STORAGE_ROOT: Path = (
        Path(os.getenv("STORAGE_ROOT", str(ROOT_DIR / "storage")))
        if os.path.isabs(os.getenv("STORAGE_ROOT", ""))
        else (ROOT_DIR / os.getenv("STORAGE_ROOT", "storage")).resolve()
    )
    POLL_INTERVAL_SECONDS: float = float(os.getenv("WORKER_POLL_INTERVAL_SECONDS", "2"))
    TESSERACT_CMD: str = os.getenv(
        "TESSERACT_CMD", r"C:\Program Files\Tesseract-OCR\tesseract.exe"
    )
    TESSERACT_LANGUAGES: str = os.getenv("TESSERACT_LANGUAGES", "eng+hin")
    PDF_DPI: int = int(os.getenv("PDF_DPI", "220"))
    DEVANAGARI_FONT_PATH: str = os.getenv(
        "DEVANAGARI_FONT_PATH", r"C:\Windows\Fonts\Nirmala.ttc"
    )
    LATIN_FONT_PATH: str = os.getenv(
        "LATIN_FONT_PATH", r"C:\Windows\Fonts\arial.ttf"
    )
