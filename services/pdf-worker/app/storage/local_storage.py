from pathlib import Path
from app.config import WorkerConfig

ALLOWED_BUCKETS = {"uploads", "processed", "generated"}


def resolve_storage_path(storage_key: str) -> Path:
    normalized = storage_key.replace("\\", "/").lstrip("/")
    parts = normalized.split("/")
    if len(parts) < 2 or parts[0] not in ALLOWED_BUCKETS:
        raise ValueError(f"Invalid storage key: {storage_key}")
    target = (WorkerConfig.STORAGE_ROOT / Path(*parts)).resolve()
    root = WorkerConfig.STORAGE_ROOT.resolve()
    if root not in target.parents and target != root:
        raise PermissionError(f"Path traversal rejected: {storage_key}")
    target.parent.mkdir(parents=True, exist_ok=True)
    return target
