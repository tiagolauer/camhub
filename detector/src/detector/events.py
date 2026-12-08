from datetime import datetime, timezone

import httpx

from motionkit.result import Err, Ok, Result

REQUEST_TIMEOUT_SECONDS = 5.0
EVENT_TYPE_MOTION = "motion"


class EventPublisher:
    def __init__(self, api_url: str, camera_id: str) -> None:
        self._client = httpx.Client(base_url=api_url, timeout=REQUEST_TIMEOUT_SECONDS)
        self._camera_id = camera_id

    def publish_motion(self, score: float) -> Result[None, str]:
        payload = {
            "cameraId": self._camera_id,
            "type": EVENT_TYPE_MOTION,
            "score": round(min(score, 1.0), 4),
            "occurredAt": datetime.now(timezone.utc).isoformat(),
        }
        try:
            response = self._client.post("/events", json=payload)
        except httpx.HTTPError as error:
            return Err(f"Failed to reach API: {error}")

        if response.is_error:
            return Err(f"API rejected event: {response.status_code} {response.text}")
        return Ok(None)

    def close(self) -> None:
        self._client.close()
