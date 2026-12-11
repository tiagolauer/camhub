import logging
from typing import Dict, List, Optional, Sequence

import httpx

from detector.dispatch import LatestValueWorker
from motionkit.motion import Box
from motionkit.objects import Detection

REQUEST_TIMEOUT_SECONDS = 2.0

LivePayload = Dict[str, List[object]]

EMPTY_PAYLOAD: LivePayload = {"boxes": [], "objects": []}

logger = logging.getLogger(__name__)


def _build_payload(boxes: Sequence[Box], objects: Sequence[Detection]) -> LivePayload:
    return {"boxes": [list(box) for box in boxes], "objects": [item.to_payload() for item in objects]}


class LiveMotionPublisher:
    def __init__(self, api_url: str, camera_id: str) -> None:
        self._client = httpx.Client(base_url=api_url, timeout=REQUEST_TIMEOUT_SECONDS)
        self._path = f"/cameras/{camera_id}/motion"
        self._last_submitted: Optional[LivePayload] = EMPTY_PAYLOAD
        self._worker: LatestValueWorker[LivePayload] = LatestValueWorker(self._send, "live-publisher")

    def update(self, boxes: Sequence[Box], objects: Sequence[Detection]) -> None:
        payload = _build_payload(boxes, objects)
        if payload == self._last_submitted:
            return
        self._last_submitted = payload
        self._worker.submit(payload)

    def close(self) -> None:
        self._worker.close()
        self._client.close()

    def _send(self, payload: LivePayload) -> None:
        try:
            response = self._client.post(self._path, json=payload)
        except httpx.HTTPError as error:
            self._forget(f"Failed to publish live motion: {error}")
            return
        if response.is_error:
            self._forget(f"API rejected live motion: {response.status_code} {response.text[:200]}")

    def _forget(self, message: str) -> None:
        self._last_submitted = None
        logger.warning(message)
