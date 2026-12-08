from typing import Sequence

import httpx

from motionkit.motion import Box
from motionkit.objects import Detection
from motionkit.result import Err, Ok, Result

REQUEST_TIMEOUT_SECONDS = 2.0


class LiveMotionPublisher:
    def __init__(self, api_url: str, camera_id: str) -> None:
        self._client = httpx.Client(base_url=api_url, timeout=REQUEST_TIMEOUT_SECONDS)
        self._path = f"/cameras/{camera_id}/motion"
        self._last_was_empty = True

    def update(self, boxes: Sequence[Box], objects: Sequence[Detection]) -> Result[None, str]:
        is_empty = len(boxes) == 0 and len(objects) == 0
        if is_empty and self._last_was_empty:
            return Ok(None)

        payload = {"boxes": [list(box) for box in boxes], "objects": [item.to_payload() for item in objects]}
        try:
            response = self._client.post(self._path, json=payload)
        except httpx.HTTPError as error:
            return Err(f"Failed to publish live motion: {error}")
        if response.is_error:
            return Err(f"API rejected live motion: {response.status_code} {response.text[:200]}")

        self._last_was_empty = is_empty
        return Ok(None)

    def close(self) -> None:
        self._client.close()
