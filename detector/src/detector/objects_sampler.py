import math
from typing import Tuple

import numpy as np

from detector.presence import PresenceTracker
from motionkit.objects import Detection, ObjectDetector


class ObjectSampler:
    def __init__(self, detector: ObjectDetector, active_seconds: float, idle_interval_seconds: float) -> None:
        self._detector = detector
        self._presence = PresenceTracker()
        self._active_seconds = active_seconds
        self._idle_interval_seconds = idle_interval_seconds
        self._last_motion_at = -math.inf
        self._last_run_at = -math.inf
        self._objects: Tuple[Detection, ...] = ()

    def observe(self, frame: np.ndarray, motion_seen: bool, now: float) -> Tuple[Detection, ...]:
        if motion_seen:
            self._last_motion_at = now
        if not self._is_due(now):
            return self._objects

        self._last_run_at = now
        self._objects = self._presence.observe(self._detector.detect(frame))
        return self._objects

    def _is_due(self, now: float) -> bool:
        recently_moving = now - self._last_motion_at <= self._active_seconds
        return recently_moving or now - self._last_run_at >= self._idle_interval_seconds
