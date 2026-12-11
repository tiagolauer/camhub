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
DEFAULT_WORKERS = 2
MAX_WORKERS = 4
DEFAULT_OPENCV_THREADS = 2
MAX_OPENCV_THREADS = 16
DEFAULT_SNAPSHOT_RETENTION_DAYS = 30.0
EFFORT_LEVELS = ("low", "medium", "high", "xhigh", "max")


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
    workers: int
    opencv_threads: int
    snapshot_retention_days: float
    anthropic_effort: Optional[str]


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


def _read_bounded_int(env: Mapping[str, str], key: str, default: int, maximum: int) -> Result[int, str]:
    raw = env.get(key)
    if not raw:
        return Ok(default)
    if not raw.isdigit() or not 1 <= int(raw) <= maximum:
        return Err(f"{key} must be an integer between 1 and {maximum}, got '{raw}'")
    return Ok(int(raw))


def _read_effort(env: Mapping[str, str]) -> Result[Optional[str], str]:
    raw = env.get("ANTHROPIC_EFFORT")
    if not raw:
        return Ok(None)
    if raw not in EFFORT_LEVELS:
        return Err(f"ANTHROPIC_EFFORT must be one of {', '.join(EFFORT_LEVELS)}, got '{raw}'")
    return Ok(raw)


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
        ("SNAPSHOT_RETENTION_DAYS", DEFAULT_SNAPSHOT_RETENTION_DAYS),
    ):
        parsed = _read_positive_float(env, key, default)
        if isinstance(parsed, Err):
            return parsed
        numbers[key] = parsed.value

    integers = {}
    for key, default, maximum in (
        ("FRAMES_PER_EVENT", DEFAULT_FRAMES_PER_EVENT, MAX_FRAMES_PER_EVENT),
        ("VISION_WORKERS", DEFAULT_WORKERS, MAX_WORKERS),
        ("OPENCV_THREADS", DEFAULT_OPENCV_THREADS, MAX_OPENCV_THREADS),
    ):
        parsed_int = _read_bounded_int(env, key, default, maximum)
        if isinstance(parsed_int, Err):
            return parsed_int
        integers[key] = parsed_int.value

    effort = _read_effort(env)
    if isinstance(effort, Err):
        return effort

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
            frames_per_event=integers["FRAMES_PER_EVENT"],
            min_moving_frames=int(numbers["MIN_MOVING_FRAMES"]),
            object_model=object_model,
            object_input_size=int(numbers["OBJECT_INPUT_SIZE"]),
            object_min_score=numbers["OBJECT_MIN_SCORE"],
            workers=integers["VISION_WORKERS"],
            opencv_threads=integers["OPENCV_THREADS"],
            snapshot_retention_days=numbers["SNAPSHOT_RETENTION_DAYS"],
            anthropic_effort=effort.value,
        )
    )
