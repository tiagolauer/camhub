import time
from pathlib import Path

from vision.result import Failure, Ok, Result, transient

SNAPSHOT_GLOB = "*.jpg"
SECONDS_PER_DAY = 86_400


def prune_snapshots(snapshots_dir: Path, retention_days: float) -> Result[int, Failure]:
    cutoff = time.time() - retention_days * SECONDS_PER_DAY
    removed = 0
    try:
        for snapshot in snapshots_dir.glob(SNAPSHOT_GLOB):
            if snapshot.stat().st_mtime < cutoff:
                snapshot.unlink(missing_ok=True)
                removed += 1
    except OSError as error:
        return transient(f"Failed to prune snapshots in {snapshots_dir}: {error}")
    return Ok(removed)
