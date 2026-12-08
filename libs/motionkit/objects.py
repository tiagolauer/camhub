from dataclasses import dataclass
from pathlib import Path
from typing import Dict, Mapping, Tuple

import cv2
import numpy as np

from motionkit.motion import Box

STRIDES = (8, 16, 32)
PAD_VALUE = 114
NMS_IOU = 0.45
BOX_PRECISION = 4
OBJECTNESS_INDEX = 4
FIRST_CLASS_INDEX = 5

LABELS_OF_INTEREST: Mapping[int, str] = {
    0: "person",
    1: "bicycle",
    2: "car",
    3: "motorcycle",
    5: "bus",
    7: "truck",
    14: "bird",
    15: "cat",
    16: "dog",
    17: "horse",
    18: "sheep",
    19: "cow",
}


@dataclass(frozen=True)
class Detection:
    label: str
    score: float
    box: Box

    def to_payload(self) -> Dict[str, object]:
        return {"label": self.label, "score": self.score, "box": list(self.box)}


def _build_grids(input_size: int) -> Tuple[np.ndarray, np.ndarray]:
    grids = []
    strides = []
    for stride in STRIDES:
        cells = input_size // stride
        xs, ys = np.meshgrid(np.arange(cells), np.arange(cells))
        grid = np.stack((xs, ys), axis=2).reshape(-1, 2)
        grids.append(grid)
        strides.append(np.full((grid.shape[0], 1), stride))
    return np.concatenate(grids).astype(np.float32), np.concatenate(strides).astype(np.float32)


def _letterbox(frame: np.ndarray, input_size: int) -> Tuple[np.ndarray, float]:
    height, width = frame.shape[:2]
    ratio = min(input_size / height, input_size / width)
    resized = cv2.resize(frame, (int(width * ratio), int(height * ratio)), interpolation=cv2.INTER_LINEAR)
    padded = np.full((input_size, input_size, 3), PAD_VALUE, dtype=np.uint8)
    padded[: resized.shape[0], : resized.shape[1]] = resized
    return padded, ratio


def _normalize(x: float, y: float, w: float, h: float, width: int, height: int) -> Box:
    left = min(max(x / width, 0.0), 1.0)
    top = min(max(y / height, 0.0), 1.0)
    right = min(max((x + w) / width, 0.0), 1.0)
    bottom = min(max((y + h) / height, 0.0), 1.0)
    return (
        round(left, BOX_PRECISION),
        round(top, BOX_PRECISION),
        round(right - left, BOX_PRECISION),
        round(bottom - top, BOX_PRECISION),
    )


class ObjectDetector:
    def __init__(self, model_path: Path, input_size: int, min_score: float) -> None:
        self._net = cv2.dnn.readNetFromONNX(str(model_path))
        self._input_size = input_size
        self._min_score = min_score
        self._grids, self._strides = _build_grids(input_size)
        self._interest = np.array(sorted(LABELS_OF_INTEREST), dtype=np.int64)

    def detect(self, frame: np.ndarray) -> Tuple[Detection, ...]:
        height, width = frame.shape[:2]
        padded, ratio = _letterbox(frame, self._input_size)
        self._net.setInput(cv2.dnn.blobFromImage(padded))
        raw = self._net.forward()[0]

        centers = (raw[:, :2] + self._grids) * self._strides
        sizes = np.exp(raw[:, 2:4]) * self._strides
        class_scores = raw[:, OBJECTNESS_INDEX : OBJECTNESS_INDEX + 1] * raw[:, FIRST_CLASS_INDEX:]
        interest_scores = class_scores[:, self._interest]
        best = interest_scores.argmax(axis=1)
        scores = interest_scores[np.arange(len(best)), best]

        keep = scores >= self._min_score
        if not np.any(keep):
            return ()

        class_ids = self._interest[best[keep]]
        kept_scores = scores[keep]
        corners = (centers[keep] - sizes[keep] / 2) / ratio
        rects = np.concatenate((corners, sizes[keep] / ratio), axis=1)

        indices = cv2.dnn.NMSBoxesBatched(
            rects.tolist(), kept_scores.tolist(), class_ids.tolist(), self._min_score, NMS_IOU
        )
        detections = [
            Detection(
                label=LABELS_OF_INTEREST[int(class_ids[index])],
                score=round(float(kept_scores[index]), 3),
                box=_normalize(*rects[index].tolist(), width, height),
            )
            for index in np.array(indices).flatten()
        ]
        return tuple(sorted(detections, key=lambda detection: detection.score, reverse=True))
