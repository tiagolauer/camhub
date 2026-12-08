from dataclasses import dataclass
from typing import Optional, Sequence, Tuple

import cv2
import numpy as np

from motionkit.lighting import prepare_texture, without_lighting_changes
from motionkit.motion import Box, clean_mask, extract_boxes, is_scene_change, largest_blob_ratio, prepare_gray
from motionkit.zones import Zone, build_inclusion_mask

BACKGROUND_HISTORY = 150
BACKGROUND_VAR_THRESHOLD = 25
TEXTURE_ADAPTATION = 0.02


@dataclass(frozen=True)
class MotionSample:
    score: float
    boxes: Tuple[Box, ...]
    scene_change: bool


NO_MOTION = MotionSample(score=0.0, boxes=(), scene_change=False)
SCENE_CHANGE = MotionSample(score=0.0, boxes=(), scene_change=True)


def _new_subtractor() -> cv2.BackgroundSubtractorMOG2:
    return cv2.createBackgroundSubtractorMOG2(
        history=BACKGROUND_HISTORY, varThreshold=BACKGROUND_VAR_THRESHOLD, detectShadows=False
    )


class MotionDetector:
    def __init__(self, exclusion_zones: Sequence[Zone] = ()) -> None:
        self._zones = tuple(exclusion_zones)
        self._mask: Optional[np.ndarray] = None
        self._monitored_pixels = 0
        self._subtractor = _new_subtractor()
        self._texture_background: Optional[np.ndarray] = None

    def sample(self, frame: np.ndarray) -> MotionSample:
        gray = prepare_gray(frame)
        texture = prepare_texture(frame)
        if self._mask is None or self._texture_background is None or self._mask.shape != gray.shape:
            self._rebuild_mask(gray.shape[1], gray.shape[0])
            self._restart_background(gray, texture)
            return NO_MOTION

        foreground = cv2.bitwise_and(self._subtractor.apply(gray), self._mask)
        if is_scene_change(foreground, self._monitored_pixels):
            self._restart_background(gray, texture)
            return SCENE_CHANGE

        cleaned = clean_mask(foreground)
        boxes = without_lighting_changes(extract_boxes(cleaned), self._texture_background, texture)
        cv2.accumulateWeighted(texture, self._texture_background, TEXTURE_ADAPTATION)
        score = largest_blob_ratio(cleaned, self._monitored_pixels) if boxes else 0.0
        return MotionSample(score=score, boxes=boxes, scene_change=False)

    def _restart_background(self, gray: np.ndarray, texture: np.ndarray) -> None:
        self._subtractor = _new_subtractor()
        self._subtractor.apply(gray)
        self._texture_background = texture.copy()

    def _rebuild_mask(self, width: int, height: int) -> None:
        mask = build_inclusion_mask(self._zones, width, height)
        monitored_pixels = int(np.count_nonzero(mask))
        if monitored_pixels == 0:
            raise ValueError("Exclusion zones cover the whole frame; nothing left to monitor")

        self._mask = mask
        self._monitored_pixels = monitored_pixels
