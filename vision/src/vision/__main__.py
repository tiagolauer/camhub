import logging
import math
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timezone
from enum import Enum
from itertools import takewhile
from typing import Sequence, Tuple, Union

import cv2
import numpy as np

from motionkit.objects import Detection, ObjectDetector
from motionkit.zones import Zone, load_configured_zones
from vision.api_client import EventsApi, FrameFindings, PendingEvent, SkipReason
from vision.config import VisionConfig, load_config
from vision.frames import CapturedFrames, capture_event_frames, save_snapshots
from vision.model import ModelReply, VisionModel
from vision.result import Err, Failure, FailureKind, Ok, Result
from vision.retention import prune_snapshots

TRANSIENT_BACKOFF_SECONDS = 15.0
RETENTION_INTERVAL_SECONDS = 3600.0

logger = logging.getLogger("vision")


@dataclass(frozen=True)
class Described:
    reply: ModelReply
    findings: FrameFindings


@dataclass(frozen=True)
class Skipped:
    reason: SkipReason
    findings: FrameFindings
    moving_frames: int


Outcome = Union[Described, Skipped]


class BatchOutcome(Enum):
    IDLE = "idle"
    BUSY = "busy"
    BACKOFF = "backoff"


class SharedObjectDetector:
    def __init__(self, detector: ObjectDetector) -> None:
        self._detector = detector
        self._lock = threading.Lock()

    def detect(self, image: np.ndarray) -> Tuple[Detection, ...]:
        with self._lock:
            return self._detector.detect(image)


@dataclass(frozen=True)
class Worker:
    config: VisionConfig
    zones: Tuple[Zone, ...]
    api: EventsApi
    model: VisionModel
    objects: SharedObjectDetector


def find_in_frames(captured: CapturedFrames, objects: SharedObjectDetector) -> FrameFindings:
    return FrameFindings(
        motion_boxes=captured.boxes,
        detections=tuple(objects.detect(image) for image in captured.images),
    )


def has_activity(captured: CapturedFrames, findings: FrameFindings, min_moving_frames: int) -> bool:
    return captured.moving_frames >= min_moving_frames or any(findings.detections)


def analyze(event: PendingEvent, worker: Worker) -> Result[Outcome, Failure]:
    config = worker.config
    captured = capture_event_frames(
        config.playback_url,
        event.camera_id,
        event.occurred_at,
        config.clip_seconds,
        config.frames_per_event,
        worker.zones,
    )
    if not isinstance(captured, Ok):
        return captured

    snapshot = save_snapshots(config.snapshots_dir, event.id, captured.value)
    if not isinstance(snapshot, Ok):
        return snapshot

    findings = find_in_frames(captured.value, worker.objects)
    if not has_activity(captured.value, findings, config.min_moving_frames):
        return Ok(Skipped(SkipReason.NO_MOTION, findings, captured.value.moving_frames))

    reply = worker.model.describe(captured.value.jpegs)
    if not isinstance(reply, Ok):
        return reply
    return Ok(Described(reply=reply.value, findings=findings))


def waited_seconds(event: PendingEvent) -> float:
    return (datetime.now(timezone.utc) - event.occurred_at).total_seconds()


def record(event: PendingEvent, outcome: Outcome, api: EventsApi, started: float) -> Result[None, Failure]:
    if isinstance(outcome, Skipped):
        saved = api.skip(event.id, outcome.reason, outcome.findings)
        if isinstance(saved, Ok):
            logger.info("Event %s skipped: %s (moving frames=%d)", event.id, outcome.reason.value, outcome.moving_frames)
        return saved

    saved = api.complete(event.id, outcome.reply, outcome.findings)
    if isinstance(saved, Ok):
        analysis = outcome.reply.analysis
        logger.info(
            "Event %s analyzed by %s in %.1fs, %.1fs after it happened "
            "(tokens in=%d out=%d people=%d vehicles=%d objects=%s risk=%s relevant=%s): %s",
            event.id,
            outcome.reply.model,
            time.monotonic() - started,
            waited_seconds(event),
            outcome.reply.usage.input_tokens,
            outcome.reply.usage.output_tokens,
            len(analysis.persons),
            len(analysis.vehicles),
            sorted({detection.label for frame in outcome.findings.detections for detection in frame}),
            analysis.risk_level,
            analysis.relevant,
            analysis.description,
        )
    return saved


def handle(event: PendingEvent, worker: Worker) -> bool:
    started = time.monotonic()
    outcome = analyze(event, worker)
    if not isinstance(outcome, Ok):
        return handle_failure(event, worker.api, outcome.error)

    saved = record(event, outcome.value, worker.api, started)
    if isinstance(saved, Err):
        return handle_failure(event, worker.api, saved.error)
    return True


def handle_failure(event: PendingEvent, api: EventsApi, failure: Failure) -> bool:
    if failure.kind is FailureKind.TRANSIENT:
        logger.warning("Transient failure on %s, backing off: %s", event.id, failure.message)
        return False

    logger.error("Permanent failure on %s: %s", event.id, failure.message)
    recorded = api.fail(event.id, failure.message)
    if isinstance(recorded, Err):
        logger.warning("Failed to record failure for %s: %s", event.id, recorded.error.message)
        return False
    return True


def is_settled(event: PendingEvent, settle_seconds: float) -> bool:
    age = (datetime.now(timezone.utc) - event.occurred_at).total_seconds()
    return age >= settle_seconds


def process_batch(worker: Worker, executor: ThreadPoolExecutor) -> BatchOutcome:
    pending = worker.api.list_pending()
    if isinstance(pending, Err):
        logger.warning(pending.error.message)
        return BatchOutcome.BACKOFF

    settled = list(takewhile(lambda event: is_settled(event, worker.config.settle_seconds), pending.value))
    handled = list(executor.map(lambda event: handle(event, worker), settled))
    if not all(handled):
        return BatchOutcome.BACKOFF
    if settled:
        return BatchOutcome.BUSY
    return BatchOutcome.IDLE


def prune_old_snapshots(config: VisionConfig) -> None:
    pruned = prune_snapshots(config.snapshots_dir, config.snapshot_retention_days)
    if isinstance(pruned, Err):
        logger.warning(pruned.error.message)
        return
    if pruned.value:
        logger.info("Removed %d snapshot(s) older than %.0f days", pruned.value, config.snapshot_retention_days)


def pause_after(outcome: BatchOutcome, config: VisionConfig) -> float:
    if outcome is BatchOutcome.BACKOFF:
        return TRANSIENT_BACKOFF_SECONDS
    if outcome is BatchOutcome.BUSY:
        return 0.0
    return config.poll_seconds


def run(config: VisionConfig, zones: Sequence[Zone]) -> None:
    worker = Worker(
        config=config,
        zones=tuple(zones),
        api=EventsApi(config.api_url),
        model=VisionModel(
            config.anthropic_api_key,
            config.anthropic_model,
            config.scene_context,
            config.clip_seconds,
            config.model_timeout_seconds,
            config.anthropic_effort,
        ),
        objects=SharedObjectDetector(
            ObjectDetector(config.object_model, config.object_input_size, config.object_min_score)
        ),
    )
    logger.info(
        "Vision worker started (model=%s, effort=%s, workers=%d, zones=%d, min moving frames=%d)",
        worker.model.label,
        config.anthropic_effort or "default",
        config.workers,
        len(worker.zones),
        config.min_moving_frames,
    )
    last_pruned_at = -math.inf
    try:
        with ThreadPoolExecutor(max_workers=config.workers, thread_name_prefix="event") as executor:
            while True:
                if time.monotonic() - last_pruned_at >= RETENTION_INTERVAL_SECONDS:
                    prune_old_snapshots(config)
                    last_pruned_at = time.monotonic()
                time.sleep(pause_after(process_batch(worker, executor), config))
    finally:
        worker.api.close()
        worker.model.close()


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")

    config = load_config()
    if isinstance(config, Err):
        logger.error(config.error)
        return 1

    zones = load_configured_zones(config.value.zones_file)
    if isinstance(zones, Err):
        logger.error(zones.error)
        return 1

    config.value.snapshots_dir.mkdir(parents=True, exist_ok=True)
    cv2.setNumThreads(config.value.opencv_threads)
    run(config.value, zones.value)
    return 0


if __name__ == "__main__":
    sys.exit(main())
