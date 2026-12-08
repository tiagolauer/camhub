from typing import Tuple

import cv2
import numpy as np

Box = Tuple[float, float, float, float]

ANALYSIS_WIDTH = 320
BLUR_KERNEL = (21, 21)
PIXEL_DIFF_THRESHOLD = 25
OPEN_KERNEL = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
MERGE_KERNEL = np.ones((5, 5), np.uint8)
MERGE_ITERATIONS = 2
MIN_BOX_AREA_RATIO = 0.002
MAX_BOX_AREA_RATIO = 0.5
MAX_BOXES = 5
BOX_PRECISION = 4
CHANGED = 255
GLOBAL_CHANGE_RATIO = 0.6
BACKGROUND_LABEL = 0


def prepare_gray(frame: np.ndarray) -> np.ndarray:
    height, width = frame.shape[:2]
    scale = ANALYSIS_WIDTH / float(width)
    resized = cv2.resize(frame, (ANALYSIS_WIDTH, int(height * scale)))
    gray = cv2.cvtColor(resized, cv2.COLOR_BGR2GRAY)
    return cv2.GaussianBlur(gray, BLUR_KERNEL, 0)


def difference_mask(previous: np.ndarray, current: np.ndarray) -> np.ndarray:
    delta = cv2.absdiff(previous, current)
    _, changed = cv2.threshold(delta, PIXEL_DIFF_THRESHOLD, CHANGED, cv2.THRESH_BINARY)
    return changed


def clean_mask(mask: np.ndarray) -> np.ndarray:
    return cv2.morphologyEx(mask, cv2.MORPH_OPEN, OPEN_KERNEL)


def is_scene_change(mask: np.ndarray, monitored_pixels: int) -> bool:
    return np.count_nonzero(mask) >= GLOBAL_CHANGE_RATIO * monitored_pixels


def largest_blob_ratio(mask: np.ndarray, monitored_pixels: int) -> float:
    count, _, stats, _ = cv2.connectedComponentsWithStats(mask)
    if count <= BACKGROUND_LABEL + 1:
        return 0.0
    return float(stats[BACKGROUND_LABEL + 1 :, cv2.CC_STAT_AREA].max()) / float(monitored_pixels)


def _normalize(rect: Tuple[int, int, int, int], width: int, height: int) -> Box:
    x, y, w, h = rect
    return (
        round(x / width, BOX_PRECISION),
        round(y / height, BOX_PRECISION),
        round(w / width, BOX_PRECISION),
        round(h / height, BOX_PRECISION),
    )


def extract_boxes(changed: np.ndarray) -> Tuple[Box, ...]:
    height, width = changed.shape[:2]
    merged = cv2.dilate(changed, MERGE_KERNEL, iterations=MERGE_ITERATIONS)
    contours, _ = cv2.findContours(merged, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    frame_area = width * height
    min_area = MIN_BOX_AREA_RATIO * frame_area
    max_area = MAX_BOX_AREA_RATIO * frame_area
    rects = [cv2.boundingRect(contour) for contour in contours]
    plausible = (rect for rect in rects if min_area <= rect[2] * rect[3] <= max_area)
    largest = sorted(plausible, key=lambda rect: rect[2] * rect[3], reverse=True)
    return tuple(_normalize(rect, width, height) for rect in largest[:MAX_BOXES])
