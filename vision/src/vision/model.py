import base64
import json
from dataclasses import dataclass
from typing import Mapping, Optional, Sequence, Tuple

import httpx

from vision.prompt import (
    FIELD_MAX_LENGTH,
    MAX_ANIMALS,
    MAX_OBJECTS,
    MAX_PEOPLE,
    MAX_TIMELINE_STEPS,
    MAX_VEHICLES,
    OUTPUT_SCHEMA,
    STEP_MAX_LENGTH,
    SUMMARY_MAX_LENGTH,
    SYSTEM_PROMPT,
    USER_PROMPT,
)
from vision.result import Failure, Ok, Result, permanent, transient

ANALYSIS_PROVIDER = "anthropic"
API_BASE_URL = "https://api.anthropic.com"
API_VERSION = "2026-10-21"
MESSAGES_PATH = "/v1/messages"
MAX_RESPONSE_TOKENS = 8000
JPEG_MEDIA_TYPE = "image/jpeg"
ACCOUNT_OR_QUOTA_STATUSES = frozenset({401, 402, 403, 408, 429})
STOP_REASON_REFUSAL = "refusal"
STOP_REASON_MAX_TOKENS = "max_tokens"
TEXT_BLOCK = "text"
ERROR_BODY_PREVIEW = 300

LIGHTING_CODES = {"dia": "day", "noite": "night", "infravermelho": "infrared", "artificial": "artificial"}
RISK_CODES = {"nenhum": "none", "baixo": "low", "medio": "medium", "alto": "high"}


@dataclass(frozen=True)
class PersonDetails:
    position: str
    clothing: Optional[str]
    carrying: Optional[str]
    action: str
    movement: str


@dataclass(frozen=True)
class VehicleDetails:
    kind: str
    color: Optional[str]
    movement: str
    plate: Optional[str]


@dataclass(frozen=True)
class AnimalDetails:
    kind: str
    action: str


@dataclass(frozen=True)
class SceneAnalysis:
    description: str
    relevant: bool
    risk_level: str
    risk_reason: str
    lighting: str
    persons: Tuple[PersonDetails, ...]
    vehicles: Tuple[VehicleDetails, ...]
    animals: Tuple[AnimalDetails, ...]
    objects: Tuple[str, ...]
    timeline: Tuple[str, ...]


@dataclass(frozen=True)
class TokenUsage:
    input_tokens: int
    output_tokens: int


NO_USAGE = TokenUsage(input_tokens=0, output_tokens=0)


@dataclass(frozen=True)
class ModelReply:
    analysis: SceneAnalysis
    model: str
    usage: TokenUsage


def _image_block(jpeg: bytes) -> Mapping[str, object]:
    return {
        "type": "image",
        "source": {
            "type": "base64",
            "media_type": JPEG_MEDIA_TYPE,
            "data": base64.b64encode(jpeg).decode("ascii"),
        },
    }


def _output_config(effort: Optional[str]) -> Mapping[str, object]:
    output_format = {"type": "json_schema", "schema": OUTPUT_SCHEMA}
    if effort is None:
        return {"format": output_format}
    return {"format": output_format, "effort": effort}


class VisionModel:
    def __init__(
        self,
        api_key: str,
        model: str,
        scene_context: str,
        clip_seconds: float,
        timeout_seconds: float,
        effort: Optional[str],
    ) -> None:
        self._client = httpx.Client(
            base_url=API_BASE_URL,
            timeout=timeout_seconds,
            headers={"x-api-key": api_key, "anthropic-version": API_VERSION},
        )
        self._model = model
        self._scene_context = scene_context
        self._clip_seconds = clip_seconds
        self._output_config = _output_config(effort)

    @property
    def label(self) -> str:
        return f"{ANALYSIS_PROVIDER}:{self._model}"

    def describe(self, frames: Sequence[bytes]) -> Result[ModelReply, Failure]:
        payload = {
            "model": self._model,
            "max_tokens": MAX_RESPONSE_TOKENS,
            "system": SYSTEM_PROMPT.format(
                context=self._scene_context, frame_count=len(frames), seconds=self._clip_seconds
            ),
            "messages": [
                {
                    "role": "user",
                    "content": [*(_image_block(jpeg) for jpeg in frames), {"type": "text", "text": USER_PROMPT}],
                }
            ],
            "output_config": self._output_config,
        }
        try:
            response = self._client.post(MESSAGES_PATH, json=payload)
        except httpx.HTTPError as error:
            return transient(f"Claude API unreachable: {error}")

        detail = f"{response.status_code}: {response.text[:ERROR_BODY_PREVIEW]}"
        if response.is_server_error or response.status_code in ACCOUNT_OR_QUOTA_STATUSES:
            return transient(f"Claude API ({self._model}) unavailable, returned {detail}")
        if response.is_error:
            return permanent(f"Claude API ({self._model}) rejected the request, returned {detail}")
        return _parse_reply(response, self._model)

    def close(self) -> None:
        self._client.close()


def _clip(value: object, max_length: int) -> str:
    return str(value).strip()[:max_length]


def _optional_text(value: object) -> Optional[str]:
    if value is None:
        return None
    return _clip(value, FIELD_MAX_LENGTH) or None


def _text_items(values: Sequence[object], max_items: int, max_length: int) -> Tuple[str, ...]:
    return tuple(text for text in (_clip(value, max_length) for value in values[:max_items]) if text)


def _person(raw: Mapping[str, object]) -> PersonDetails:
    return PersonDetails(
        position=_clip(raw["position"], FIELD_MAX_LENGTH),
        clothing=_optional_text(raw["clothing"]),
        carrying=_optional_text(raw["carrying"]),
        action=_clip(raw["action"], FIELD_MAX_LENGTH),
        movement=_clip(raw["movement"], FIELD_MAX_LENGTH),
    )


def _vehicle(raw: Mapping[str, object]) -> VehicleDetails:
    return VehicleDetails(
        kind=_clip(raw["kind"], FIELD_MAX_LENGTH),
        color=_optional_text(raw["color"]),
        movement=_clip(raw["movement"], FIELD_MAX_LENGTH),
        plate=_optional_text(raw["plate"]),
    )


def _animal(raw: Mapping[str, object]) -> AnimalDetails:
    return AnimalDetails(kind=_clip(raw["kind"], FIELD_MAX_LENGTH), action=_clip(raw["action"], FIELD_MAX_LENGTH))


def _code(codes: Mapping[str, str], value: object) -> str:
    return codes[str(value).strip().lower()]


def _reply_text(body: Mapping[str, object]) -> Result[str, Failure]:
    stop_reason = body.get("stop_reason")
    if stop_reason == STOP_REASON_REFUSAL:
        return permanent("Claude declined to analyze these frames")
    if stop_reason == STOP_REASON_MAX_TOKENS:
        return permanent(f"Claude reply was cut off at {MAX_RESPONSE_TOKENS} tokens")

    blocks = body.get("content")
    if not isinstance(blocks, list):
        return permanent("Claude reply has no content blocks")
    texts = [block.get("text") for block in blocks if isinstance(block, dict) and block.get("type") == TEXT_BLOCK]
    if not texts or not isinstance(texts[0], str):
        return permanent("Claude reply has no text block")
    return Ok(texts[0])


def _parse_analysis(text: str) -> Result[SceneAnalysis, Failure]:
    try:
        data = json.loads(text)
        analysis = SceneAnalysis(
            description=_clip(data["description"], SUMMARY_MAX_LENGTH),
            relevant=bool(data["relevant"]),
            risk_level=_code(RISK_CODES, data["risk_level"]),
            risk_reason=_clip(data["risk_reason"], SUMMARY_MAX_LENGTH),
            lighting=_code(LIGHTING_CODES, data["lighting"]),
            persons=tuple(_person(item) for item in data["people"][:MAX_PEOPLE]),
            vehicles=tuple(_vehicle(item) for item in data["vehicles"][:MAX_VEHICLES]),
            animals=tuple(_animal(item) for item in data["animals"][:MAX_ANIMALS]),
            objects=_text_items(data["objects"], MAX_OBJECTS, FIELD_MAX_LENGTH),
            timeline=_text_items(data["timeline"], MAX_TIMELINE_STEPS, STEP_MAX_LENGTH),
        )
    except json.JSONDecodeError as error:
        return permanent(f"Claude returned invalid JSON: {error}")
    except (KeyError, IndexError, TypeError, ValueError) as error:
        return permanent(f"Unexpected analysis shape: {error!r}")

    if not analysis.description:
        return permanent("Claude returned an empty description")
    return Ok(analysis)


def _usage(body: Mapping[str, object]) -> TokenUsage:
    usage = body.get("usage")
    if not isinstance(usage, dict):
        return NO_USAGE
    input_tokens = usage.get("input_tokens")
    output_tokens = usage.get("output_tokens")
    if not isinstance(input_tokens, int) or not isinstance(output_tokens, int):
        return NO_USAGE
    return TokenUsage(input_tokens=input_tokens, output_tokens=output_tokens)


def _parse_reply(response: httpx.Response, model: str) -> Result[ModelReply, Failure]:
    try:
        body = response.json()
    except ValueError as error:
        return transient(f"Claude API returned a non-JSON body: {error}")
    if not isinstance(body, dict):
        return permanent("Claude API returned an unexpected body")

    text = _reply_text(body)
    if not isinstance(text, Ok):
        return text
    analysis = _parse_analysis(text.value)
    if not isinstance(analysis, Ok):
        return analysis
    return Ok(ModelReply(analysis=analysis.value, model=model, usage=_usage(body)))
