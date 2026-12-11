import os
from dataclasses import dataclass
from pathlib import Path
from typing import Mapping, Optional

from motionkit.result import Err, Ok, Result

DEFAULT_SAMPLE_FPS = 3.0
DEFAULT_MOTION_MIN_AREA = 0.003
DEFAULT_MOTION_CONFIRM_SAMPLES = 2
DEFAULT_COOLDOWN_SECONDS = 10.0
DEFAULT_OBJECT_MODEL = "/app/models/yolox_tiny.onnx"
DEFAULT_OBJECT_INPUT_SIZE = 416
DEFAULT_OBJECT_MIN_SCORE = 0.35
DEFAULT_OBJECT_ACTIVE_SECONDS = 3.0
DEFAULT_OBJECT_IDLE_INTERVAL_SECONDS = 2.0
DEFAULT_OPENCV_THREADS = 2
REQUIRED_KEYS = ("CAMERA_ID", "STREAM_URL", "API_URL")


@dataclass(frozen=True)
class DetectorConfig:
    camera_id: str
    stream_url: str
    api_url: str
    sample_fps: float
    motion_min_area: float
    motion_confirm_samples: int
    cooldown_seconds: float
    zones_file: Optional[str]
    object_model: Path
    object_input_size: int
    object_min_score: float
    object_active_seconds: float
    object_idle_interval_seconds: float
    opencv_threads: int


def _read_positive(env: Mapping[str, str], key: str, default: float) -> Result[float, str]:
    raw = env.get(key)
    if raw is None or raw == "":
        return Ok(default)
    try:
        value = float(raw)
    except ValueError:
        return Err(f"{key} must be a number, got '{raw}'")
    if value <= 0:
        return Err(f"{key} must be greater than zero")
    return Ok(value)


def load_config(env: Mapping[str, str] = os.environ) -> Result[DetectorConfig, str]:
    missing = [key for key in REQUIRED_KEYS if not env.get(key)]
    if missing:
        return Err(f"Missing required env vars: {', '.join(missing)}")

    numbers = {}
    for key, default in (
        ("SAMPLE_FPS", DEFAULT_SAMPLE_FPS),
        ("MOTION_MIN_AREA", DEFAULT_MOTION_MIN_AREA),
        ("MOTION_CONFIRM_SAMPLES", DEFAULT_MOTION_CONFIRM_SAMPLES),
        ("COOLDOWN_SECONDS", DEFAULT_COOLDOWN_SECONDS),
        ("OBJECT_INPUT_SIZE", DEFAULT_OBJECT_INPUT_SIZE),
        ("OBJECT_MIN_SCORE", DEFAULT_OBJECT_MIN_SCORE),
        ("OBJECT_ACTIVE_SECONDS", DEFAULT_OBJECT_ACTIVE_SECONDS),
        ("OBJECT_IDLE_INTERVAL_SECONDS", DEFAULT_OBJECT_IDLE_INTERVAL_SECONDS),
        ("OPENCV_THREADS", DEFAULT_OPENCV_THREADS),
    ):
        parsed = _read_positive(env, key, default)
        if isinstance(parsed, Err):
            return parsed
        numbers[key] = parsed.value

    object_model = Path(env.get("OBJECT_MODEL") or DEFAULT_OBJECT_MODEL)
    if not object_model.is_file():
        return Err(f"Object model not found at {object_model}")

    return Ok(
        DetectorConfig(
            camera_id=env["CAMERA_ID"],
            stream_url=env["STREAM_URL"],
            api_url=env["API_URL"].rstrip("/"),
            sample_fps=numbers["SAMPLE_FPS"],
            motion_min_area=numbers["MOTION_MIN_AREA"],
            motion_confirm_samples=int(numbers["MOTION_CONFIRM_SAMPLES"]),
            cooldown_seconds=numbers["COOLDOWN_SECONDS"],
            zones_file=env.get("ZONES_FILE") or None,
            object_model=object_model,
            object_input_size=int(numbers["OBJECT_INPUT_SIZE"]),
            object_min_score=numbers["OBJECT_MIN_SCORE"],
            object_active_seconds=numbers["OBJECT_ACTIVE_SECONDS"],
            object_idle_interval_seconds=numbers["OBJECT_IDLE_INTERVAL_SECONDS"],
            opencv_threads=int(numbers["OPENCV_THREADS"]),
        )
    )
