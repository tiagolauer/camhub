import tempfile
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import List, Optional, Sequence, Tuple

import cv2
import httpx
import numpy as np

from motionkit.lighting import prepare_texture, without_lighting_changes
from motionkit.motion import Box, clean_mask, difference_mask, extract_boxes, is_scene_change, prepare_gray
from motionkit.zones import Zone, build_inclusion_mask
from vision.result import Err, Failure, Ok, Result, permanent, transient

LEAD_SECONDS = 1.0
RECORDING_GRACE_SECONDS = 60.0
JPEG_QUALITY = 85
THUMBNAIL_WIDTH = 480
THUMBNAIL_JPEG_QUALITY = 80
HTTP_NOT_FOUND = 404
PLAYBACK_TIMEOUT_SECONDS = 20.0
MIN_BACKGROUND_FRAMES = 5

FrameBoxes = Tuple[Box, ...]


@dataclass(frozen=True)
class CapturedFrames:
    images: Tuple[np.ndarray, ...]
    jpegs: Tuple[bytes, ...]
    thumbnail: bytes
    boxes: Tuple[FrameBoxes, ...]
    moving_frames: int


def _download_clip(
    playback_url: str, path: str, start: datetime, duration: float, recording_may_be_pending: bool
) -> Result[bytes, Failure]:
    params = {
        "path": path,
        "start": start.isoformat().replace("+00:00", "Z"),
        "duration": f"{duration:.1f}",
        "format": "mp4",
    }
    try:
        response = httpx.get(f"{playback_url}/get", params=params, timeout=PLAYBACK_TIMEOUT_SECONDS)
    except httpx.HTTPError as error:
        return transient(f"Playback server unreachable: {error}")

    if response.status_code == HTTP_NOT_FOUND and recording_may_be_pending:
        return transient(f"Recording for {path} at {params['start']} not available yet")
    if response.status_code == HTTP_NOT_FOUND:
        return permanent(f"No recording for {path} at {params['start']}")
    if response.is_error:
        return transient(f"Playback returned {response.status_code}: {response.text[:200]}")
    return Ok(response.content)


@dataclass(frozen=True)
class ClipSignals:
    grays: Tuple[np.ndarray, ...]
    textures: Tuple[np.ndarray, ...]


def _read_signals(video_path: str) -> ClipSignals:
    grays = []
    textures = []
    capture = cv2.VideoCapture(video_path)
    try:
        while True:
            decoded, frame = capture.read()
            if not decoded:
                return ClipSignals(grays=tuple(grays), textures=tuple(textures))
            grays.append(prepare_gray(frame))
            textures.append(prepare_texture(frame))
    finally:
        capture.release()


def _decode_frames_at(video_path: str, indices: Sequence[int]) -> List[np.ndarray]:
    wanted = set(indices)
    frames = []
    capture = cv2.VideoCapture(video_path)
    try:
        for index in range(max(indices) + 1):
            if index not in wanted:
                if not capture.grab():
                    break
                continue
            decoded, frame = capture.read()
            if not decoded:
                break
            frames.append(frame)
    finally:
        capture.release()
    return frames


def _motion_per_frame(signals: ClipSignals, zones: Sequence[Zone]) -> List[FrameBoxes]:
    grays = signals.grays
    if len(grays) < MIN_BACKGROUND_FRAMES:
        return [() for _ in grays]

    height, width = grays[0].shape[:2]
    inclusion = build_inclusion_mask(zones, width, height)
    monitored_pixels = int(np.count_nonzero(inclusion))
    background = np.median(np.stack(grays), axis=0).astype(np.uint8)
    texture_background = np.median(np.stack(signals.textures), axis=0)

    boxes = []
    for gray, texture in zip(grays, signals.textures):
        changed = cv2.bitwise_and(difference_mask(background, gray), inclusion)
        if is_scene_change(changed, monitored_pixels):
            boxes.append(())
            continue
        boxes.append(without_lighting_changes(extract_boxes(clean_mask(changed)), texture_background, texture))
    return boxes


def _centered_indices(total: int, count: int) -> List[int]:
    return sorted({min(total - 1, int((position + 0.5) * total / count)) for position in range(count)})


def _select_indices(motion: Sequence[FrameBoxes], count: int) -> List[int]:
    moving = [index for index, boxes in enumerate(motion) if boxes]
    pool = moving if moving else list(range(len(motion)))
    return [pool[position] for position in _centered_indices(len(pool), count)]


def _encode_jpeg(frame: np.ndarray, quality: int) -> Optional[bytes]:
    encoded, buffer = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, quality])
    return buffer.tobytes() if encoded else None


def _thumbnail(frame: np.ndarray) -> Optional[bytes]:
    height, width = frame.shape[:2]
    if width <= THUMBNAIL_WIDTH:
        return _encode_jpeg(frame, THUMBNAIL_JPEG_QUALITY)
    size = (THUMBNAIL_WIDTH, round(height * THUMBNAIL_WIDTH / width))
    return _encode_jpeg(cv2.resize(frame, size, interpolation=cv2.INTER_AREA), THUMBNAIL_JPEG_QUALITY)


def _missing_video(recording_may_be_pending: bool) -> Err[Failure]:
    if recording_may_be_pending:
        return transient("Recorded clip has no decodable frames yet")
    return permanent("Recording has no video for this event (recorder gap)")


def _sample_frames(
    clip: bytes, count: int, zones: Sequence[Zone], recording_may_be_pending: bool
) -> Result[CapturedFrames, Failure]:
    with tempfile.NamedTemporaryFile(suffix=".mp4") as handle:
        handle.write(clip)
        handle.flush()
        signals = _read_signals(handle.name)
        if not signals.grays:
            return _missing_video(recording_may_be_pending)
        motion = _motion_per_frame(signals, zones)
        indices = _select_indices(motion, count)
        frames = _decode_frames_at(handle.name, indices)

    if len(frames) != len(indices):
        return permanent(f"Decoded {len(frames)} of {len(indices)} frames from the recorded clip")

    jpegs = [_encode_jpeg(frame, JPEG_QUALITY) for frame in frames]
    encoded = tuple(jpeg for jpeg in jpegs if jpeg is not None)
    thumbnail = _thumbnail(frames[len(frames) // 2])
    if len(encoded) != len(jpegs) or thumbnail is None:
        return permanent("Failed to encode frames as JPEG")

    return Ok(
        CapturedFrames(
            images=tuple(frames),
            jpegs=encoded,
            thumbnail=thumbnail,
            boxes=tuple(motion[index] for index in indices),
            moving_frames=sum(1 for boxes in motion if boxes),
        )
    )


def capture_event_frames(
    playback_url: str, path: str, occurred_at: datetime, clip_seconds: float, count: int, zones: Sequence[Zone]
) -> Result[CapturedFrames, Failure]:
    start = occurred_at - timedelta(seconds=LEAD_SECONDS)
    age = datetime.now(timezone.utc) - occurred_at
    recording_may_be_pending = age < timedelta(seconds=RECORDING_GRACE_SECONDS)

    clip = _download_clip(playback_url, path, start, clip_seconds, recording_may_be_pending)
    if not isinstance(clip, Ok):
        return clip
    return _sample_frames(clip.value, count, zones, recording_may_be_pending)


def save_snapshots(snapshots_dir: Path, event_id: str, captured: CapturedFrames) -> Result[Path, Failure]:
    cover = snapshots_dir / f"{event_id}.jpg"
    targets = [(snapshots_dir / f"{event_id}-{index}.jpg", jpeg) for index, jpeg in enumerate(captured.jpegs)]
    targets.append((cover, captured.thumbnail))
    try:
        for target, jpeg in targets:
            target.write_bytes(jpeg)
    except OSError as error:
        return transient(f"Failed to write snapshots for {event_id}: {error}")
    return Ok(cover)
