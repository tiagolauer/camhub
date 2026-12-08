from typing import Sequence, Tuple

import cv2
import numpy as np

from motionkit.motion import Box

TEXTURE_WIDTH = 640
TEXTURE_BLUR = (3, 3)
LIGHTING_SIMILARITY = 0.85
MIN_PATCH_PIXELS = 16


def prepare_texture(frame: np.ndarray) -> np.ndarray:
    height, width = frame.shape[:2]
    resized = cv2.resize(frame, (TEXTURE_WIDTH, int(height * TEXTURE_WIDTH / width)))
    gray = cv2.cvtColor(resized, cv2.COLOR_BGR2GRAY)
    return cv2.GaussianBlur(gray, TEXTURE_BLUR, 0).astype(np.float32)


def _similarity(reference: np.ndarray, current: np.ndarray) -> float:
    centered_reference = reference - reference.mean()
    centered_current = current - current.mean()
    energy = float(np.sqrt((centered_reference**2).sum() * (centered_current**2).sum()))
    if energy == 0:
        return 1.0
    return float((centered_reference * centered_current).sum()) / energy


def is_lighting_change(box: Box, background: np.ndarray, texture: np.ndarray) -> bool:
    height, width = background.shape[:2]
    x, y, box_width, box_height = box
    left, top = int(x * width), int(y * height)
    right, bottom = int((x + box_width) * width), int((y + box_height) * height)
    if (right - left) * (bottom - top) < MIN_PATCH_PIXELS:
        return False
    similarity = _similarity(background[top:bottom, left:right], texture[top:bottom, left:right])
    return similarity >= LIGHTING_SIMILARITY - box_width * box_height


def without_lighting_changes(boxes: Sequence[Box], background: np.ndarray, texture: np.ndarray) -> Tuple[Box, ...]:
    return tuple(box for box in boxes if not is_lighting_change(box, background, texture))
