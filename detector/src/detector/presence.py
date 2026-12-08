from typing import Sequence, Tuple

from motionkit.motion import Box
from motionkit.objects import Detection


def _overlaps(first: Box, second: Box) -> bool:
    first_x, first_y, first_width, first_height = first
    second_x, second_y, second_width, second_height = second
    return (
        first_x < second_x + second_width
        and second_x < first_x + first_width
        and first_y < second_y + second_height
        and second_y < first_y + first_height
    )


class PresenceTracker:
    def __init__(self) -> None:
        self._previous: Tuple[Detection, ...] = ()

    def observe(self, detections: Sequence[Detection]) -> Tuple[Detection, ...]:
        previous = self._previous
        self._previous = tuple(detections)
        return tuple(
            detection
            for detection in detections
            if any(seen.label == detection.label and _overlaps(seen.box, detection.box) for seen in previous)
        )
