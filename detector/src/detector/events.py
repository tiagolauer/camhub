import logging
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Dict

import httpx

from detector.dispatch import QueueWorker
from motionkit.result import Err, Ok, Result

REQUEST_TIMEOUT_SECONDS = 5.0
EVENT_TYPE_MOTION = "motion"
QUEUE_CAPACITY = 20
MAX_ATTEMPTS = 3
RETRY_DELAY_SECONDS = 2.0

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class SendFailure:
    message: str
    retryable: bool


class EventPublisher:
    def __init__(self, api_url: str, camera_id: str) -> None:
        self._client = httpx.Client(base_url=api_url, timeout=REQUEST_TIMEOUT_SECONDS)
        self._camera_id = camera_id
        self._worker: QueueWorker[Dict[str, object]] = QueueWorker(self._deliver, "event-publisher", QUEUE_CAPACITY)

    def publish_motion(self, score: float) -> Result[None, str]:
        payload: Dict[str, object] = {
            "cameraId": self._camera_id,
            "type": EVENT_TYPE_MOTION,
            "score": round(min(score, 1.0), 4),
            "occurredAt": datetime.now(timezone.utc).isoformat(),
        }
        return self._worker.submit(payload)

    def close(self) -> None:
        self._worker.close()
        self._client.close()

    def _deliver(self, payload: Dict[str, object]) -> None:
        for attempt in range(1, MAX_ATTEMPTS + 1):
            sent = self._send(payload)
            if isinstance(sent, Ok):
                return
            if not sent.error.retryable or attempt == MAX_ATTEMPTS:
                logger.error(
                    "Motion event at %s lost after %d attempt(s): %s", payload["occurredAt"], attempt, sent.error.message
                )
                return
            logger.warning("Motion event delivery failed (attempt %d), retrying: %s", attempt, sent.error.message)
            time.sleep(RETRY_DELAY_SECONDS * attempt)

    def _send(self, payload: Dict[str, object]) -> Result[None, SendFailure]:
        try:
            response = self._client.post("/events", json=payload)
        except httpx.HTTPError as error:
            return Err(SendFailure(f"Failed to reach API: {error}", retryable=True))

        if response.is_server_error:
            return Err(SendFailure(f"API failed: {response.status_code} {response.text[:200]}", retryable=True))
        if response.is_error:
            return Err(SendFailure(f"API rejected event: {response.status_code} {response.text[:200]}", retryable=False))
        return Ok(None)
