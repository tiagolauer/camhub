import json
from dataclasses import dataclass
from pathlib import Path
from typing import Optional, Sequence, Tuple

import cv2
import numpy as np

from motionkit.result import Err, Ok, Result

Point = Tuple[float, float]

MIN_POLYGON_POINTS = 3
MASK_INCLUDED = 255
MASK_EXCLUDED = 0


@dataclass(frozen=True)
class Zone:
    name: str
    points: Tuple[Point, ...]


def load_zones(path: Path) -> Result[Tuple[Zone, ...], str]:
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        return Err(f"Failed to read zones file {path}: {error}")

    entries = raw.get("exclude") if isinstance(raw, dict) else None
    if not isinstance(entries, list):
        return Err(f"Zones file {path} must contain an 'exclude' list")

    zones = []
    for index, entry in enumerate(entries):
        parsed = _parse_zone(index, entry)
        if isinstance(parsed, Err):
            return parsed
        zones.append(parsed.value)
    return Ok(tuple(zones))


def load_configured_zones(zones_file: Optional[str]) -> Result[Tuple[Zone, ...], str]:
    if not zones_file:
        return Ok(())
    return load_zones(Path(zones_file))


def _is_normalized_point(point: object) -> bool:
    return (
        isinstance(point, list)
        and len(point) == 2
        and all(isinstance(value, (int, float)) and 0 <= value <= 1 for value in point)
    )


def _parse_zone(index: int, entry: object) -> Result[Zone, str]:
    if not isinstance(entry, dict):
        return Err(f"Zone #{index} must be an object")

    name = str(entry.get("name", f"zone-{index}"))
    points = entry.get("points")
    if not isinstance(points, list) or len(points) < MIN_POLYGON_POINTS:
        return Err(f"Zone '{name}' needs at least {MIN_POLYGON_POINTS} points")

    invalid = [point for point in points if not _is_normalized_point(point)]
    if invalid:
        return Err(f"Zone '{name}' has invalid points {invalid}; use [x, y] between 0 and 1")

    return Ok(Zone(name=name, points=tuple((float(x), float(y)) for x, y in points)))


def build_inclusion_mask(zones: Sequence[Zone], width: int, height: int) -> np.ndarray:
    mask = np.full((height, width), MASK_INCLUDED, dtype=np.uint8)
    for zone in zones:
        polygon = np.array(
            [[round(x * (width - 1)), round(y * (height - 1))] for x, y in zone.points],
            dtype=np.int32,
        )
        cv2.fillPoly(mask, [polygon], MASK_EXCLUDED)
    return mask
