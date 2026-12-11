import logging
import sys
import time
from typing import Sequence

import cv2
import numpy as np

from detector.config import DetectorConfig, load_config
from detector.events import EventPublisher
from detector.live import LiveMotionPublisher
from detector.motion import MotionDetector, MotionSample
from detector.objects_sampler import ObjectSampler
from detector.stream import sampled_frames
from motionkit.objects import Detection, ObjectDetector
from motionkit.result import Err
from motionkit.zones import Zone, load_configured_zones

logger = logging.getLogger("detector")


def has_motion(sample: MotionSample, min_area: float) -> bool:
    return not sample.scene_change and sample.score >= min_area and len(sample.boxes) > 0


class MotionConfirmation:
    def __init__(self, required_samples: int) -> None:
        self._required = required_samples
        self._streak = 0

    def observe(self, moving: bool) -> bool:
        self._streak = self._streak + 1 if moving else 0
        return self._streak >= self._required


class Pipeline:
    def __init__(self, config: DetectorConfig, zones: Sequence[Zone]) -> None:
        self._config = config
        self._motion = MotionDetector(zones)
        self._confirmation = MotionConfirmation(config.motion_confirm_samples)
        self._objects = ObjectSampler(
            ObjectDetector(config.object_model, config.object_input_size, config.object_min_score),
            config.object_active_seconds,
            config.object_idle_interval_seconds,
        )
        self._events = EventPublisher(config.api_url, config.camera_id)
        self._live = LiveMotionPublisher(config.api_url, config.camera_id)
        self._last_event_at = 0.0

    def process(self, frame: np.ndarray) -> None:
        sample = self._motion.sample(frame)
        if sample.scene_change:
            logger.info("Global scene change ignored; background model reset")

        now = time.monotonic()
        motion_seen = has_motion(sample, self._config.motion_min_area)
        objects = self._objects.observe(frame, motion_seen, now)
        confirmed = self._confirmation.observe(motion_seen)
        self._live.update(sample.boxes if confirmed else (), objects)
        if confirmed:
            self._publish_event(sample, objects, now)

    def _publish_event(self, sample: MotionSample, objects: Sequence[Detection], now: float) -> None:
        if now - self._last_event_at < self._config.cooldown_seconds:
            return

        queued = self._events.publish_motion(sample.score)
        if isinstance(queued, Err):
            logger.error(queued.error)
            return

        self._last_event_at = now
        logger.info(
            "Motion event queued (area=%.4f, boxes=%d, objects=%s)",
            sample.score,
            len(sample.boxes),
            [f"{item.label}:{item.score:.2f}" for item in objects],
        )

    def close(self) -> None:
        self._events.close()
        self._live.close()


def run(config: DetectorConfig, exclusion_zones: Sequence[Zone]) -> None:
    pipeline = Pipeline(config, exclusion_zones)
    try:
        for frame in sampled_frames(config.stream_url, config.sample_fps):
            pipeline.process(frame)
    finally:
        pipeline.close()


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

    cv2.setNumThreads(config.value.opencv_threads)
    logger.info(
        "Loaded %d exclusion zone(s); min area %.4f confirmed over %d samples; %d OpenCV thread(s)",
        len(zones.value),
        config.value.motion_min_area,
        config.value.motion_confirm_samples,
        config.value.opencv_threads,
    )
    run(config.value, zones.value)
    return 0


if __name__ == "__main__":
    sys.exit(main())
