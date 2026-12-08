from dataclasses import asdict, dataclass
from datetime import datetime
from enum import Enum
from typing import Dict, List, Sequence

import httpx

from motionkit.motion import Box
from motionkit.objects import Detection
from vision.model import ANALYSIS_PROVIDER, ModelReply
from vision.result import Failure, Ok, Result, permanent, transient

REQUEST_TIMEOUT_SECONDS = 10.0
PENDING_BATCH_SIZE = 5


class SkipReason(Enum):
    NO_MOTION = "no_motion"


@dataclass(frozen=True)
class FrameFindings:
    motion_boxes: Sequence[Sequence[Box]]
    detections: Sequence[Sequence[Detection]]

    def to_payload(self) -> Dict[str, object]:
        return {
            "motionBoxes": [[list(box) for box in frame] for frame in self.motion_boxes],
            "detections": [[detection.to_payload() for detection in frame] for frame in self.detections],
        }


@dataclass(frozen=True)
class PendingEvent:
    id: str
    camera_id: str
    occurred_at: datetime


class EventsApi:
    def __init__(self, api_url: str) -> None:
        self._client = httpx.Client(base_url=api_url, timeout=REQUEST_TIMEOUT_SECONDS)

    def list_pending(self) -> Result[List[PendingEvent], Failure]:
        response = self._request("GET", "/events/pending-analysis", params={"limit": PENDING_BATCH_SIZE})
        if not isinstance(response, Ok):
            return response
        return Ok(
            [
                PendingEvent(
                    id=item["id"],
                    camera_id=item["cameraId"],
                    occurred_at=datetime.fromisoformat(item["occurredAt"].replace("Z", "+00:00")),
                )
                for item in response.value.json()
            ]
        )

    def complete(self, event_id: str, reply: ModelReply, findings: FrameFindings) -> Result[None, Failure]:
        analysis = reply.analysis
        payload = {
            **findings.to_payload(),
            "analysisProvider": ANALYSIS_PROVIDER,
            "analysisModel": reply.model,
            "description": analysis.description,
            "people": len(analysis.persons),
            "vehicles": len(analysis.vehicles),
            "relevant": analysis.relevant,
            "riskLevel": analysis.risk_level,
            "details": {
                "lighting": analysis.lighting,
                "persons": [asdict(person) for person in analysis.persons],
                "vehicles": [asdict(vehicle) for vehicle in analysis.vehicles],
                "animals": [asdict(animal) for animal in analysis.animals],
                "objects": list(analysis.objects),
                "timeline": list(analysis.timeline),
                "riskReason": analysis.risk_reason,
            },
        }
        response = self._request("POST", f"/events/{event_id}/analysis", json=payload)
        return response if not isinstance(response, Ok) else Ok(None)

    def skip(self, event_id: str, reason: SkipReason, findings: FrameFindings) -> Result[None, Failure]:
        payload = {**findings.to_payload(), "reason": reason.value}
        response = self._request("POST", f"/events/{event_id}/analysis-skip", json=payload)
        return response if not isinstance(response, Ok) else Ok(None)

    def fail(self, event_id: str, reason: str) -> Result[None, Failure]:
        response = self._request("POST", f"/events/{event_id}/analysis-failures", json={"reason": reason})
        return response if not isinstance(response, Ok) else Ok(None)

    def _request(self, method: str, path: str, **kwargs: object) -> Result[httpx.Response, Failure]:
        try:
            response = self._client.request(method, path, **kwargs)
        except httpx.HTTPError as error:
            return transient(f"API unreachable: {error}")
        message = f"API {method} {path} returned {response.status_code}: {response.text[:200]}"
        if response.is_server_error:
            return transient(message)
        if response.is_client_error:
            return permanent(message)
        return Ok(response)

    def close(self) -> None:
        self._client.close()
