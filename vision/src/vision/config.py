import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Mapping, Optional

from vision.result import Err, Ok, Result

REQUIRED_KEYS = ("API_URL", "PLAYBACK_URL", "ANTHROPIC_API_KEY", "SNAPSHOTS_DIR")
DEFAULT_POLL_SECONDS = 3.0
DEFAULT_SETTLE_SECONDS = 4.0
DEFAULT_CLIP_SECONDS = 2.5
DEFAULT_FRAMES_PER_EVENT = 3
MAX_FRAMES_PER_EVENT = 8
DEFAULT_MODEL_TIMEOUT_SECONDS = 120.0
DEFAULT_SCENE_CONTEXT = "Camera de seguranca residencial."
DEFAULT_ANTHROPIC_MODEL = "claude-haiku-5-5"
DEFAULT_MIN_MOVING_FRAMES = 3
DEFAULT_OBJECT_MODEL = "/app/models/yolox_tiny.onnx"
DEFAULT_OBJECT_INPUT_SIZE = 416
DEFAULT_OBJECT_MIN_SCORE = 0.35


@dataclass(frozen=True)
class VisionConfig:
    api_url: str
    playback_url: str
    anthropic_api_key: str = field(repr=False)
    anthropic_model: str
    snapshots_dir: Path
    zones_file: Optional[str]
    scene_context: str
    poll_seconds: float
    settle_seconds: float
    clip_seconds: float
    model_timeout_seconds: float
    frames_per_event: int
    min_moving_frames: int
    object_model: Path
    object_input_size: int
    object_min_score: float


def _read_positive_float(env: Mapping[str, str], key: str, default: float) -> Result[float, str]:
    raw = env.get(key)
    if not raw:
        return Ok(default)
    try:
        value = float(raw)
    except ValueError:
        return Err(f"{key} must be a number, got '{raw}'")
    if value <= 0:
        return Err(f"{key} must be greater than zero")
    return Ok(value)


def _read_frames_per_event(env: Mapping[str, str]) -> Result[int, str]:
    raw = env.get("FRAMES_PER_EVENT")
    if not raw:
        return Ok(DEFAULT_FRAMES_PER_EVENT)
    if not raw.isdigit() or not 1 <= int(raw) <= MAX_FRAMES_PER_EVENT:
        return Err(f"FRAMES_PER_EVENT must be an integer between 1 and {MAX_FRAMES_PER_EVENT}, got '{raw}'")
    return Ok(int(raw))


def load_config(env: Mapping[str, str] = os.environ) -> Result[VisionConfig, str]:
    missing = [key for key in REQUIRED_KEYS if not env.get(key)]
    if missing:
        return Err(f"Missing required env vars: {', '.join(missing)}")

    numbers = {}
    for key, default in (
        ("POLL_SECONDS", DEFAULT_POLL_SECONDS),
        ("SETTLE_SECONDS", DEFAULT_SETTLE_SECONDS),
        ("CLIP_SECONDS", DEFAULT_CLIP_SECONDS),
        ("MODEL_TIMEOUT_SECONDS", DEFAULT_MODEL_TIMEOUT_SECONDS),
        ("MIN_MOVING_FRAMES", DEFAULT_MIN_MOVING_FRAMES),
        ("OBJECT_INPUT_SIZE", DEFAULT_OBJECT_INPUT_SIZE),
        ("OBJECT_MIN_SCORE", DEFAULT_OBJECT_MIN_SCORE),
    ):
        parsed = _read_positive_float(env, key, default)
        if isinstance(parsed, Err):
            return parsed
        numbers[key] = parsed.value

    frames_per_event = _read_frames_per_event(env)
    if isinstance(frames_per_event, Err):
        return frames_per_event

    object_model = Path(env.get("OBJECT_MODEL") or DEFAULT_OBJECT_MODEL)
    if not object_model.is_file():
        return Err(f"Object model not found at {object_model}")

    return Ok(
        VisionConfig(
            api_url=env["API_URL"].rstrip("/"),
            playback_url=env["PLAYBACK_URL"].rstrip("/"),
            anthropic_api_key=env["ANTHROPIC_API_KEY"].strip(),
            anthropic_model=env.get("ANTHROPIC_MODEL") or DEFAULT_ANTHROPIC_MODEL,
            snapshots_dir=Path(env["SNAPSHOTS_DIR"]),
            zones_file=env.get("ZONES_FILE") or None,
            scene_context=env.get("SCENE_CONTEXT") or DEFAULT_SCENE_CONTEXT,
            poll_seconds=numbers["POLL_SECONDS"],
            settle_seconds=numbers["SETTLE_SECONDS"],
            clip_seconds=numbers["CLIP_SECONDS"],
            model_timeout_seconds=numbers["MODEL_TIMEOUT_SECONDS"],
            frames_per_event=frames_per_event.value,
            min_moving_frames=int(numbers["MIN_MOVING_FRAMES"]),
            object_model=object_model,
            object_input_size=int(numbers["OBJECT_INPUT_SIZE"]),
            object_min_score=numbers["OBJECT_MIN_SCORE"],
        )
    )
