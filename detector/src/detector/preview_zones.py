import itertools
import logging
import sys
from pathlib import Path

import cv2

from detector.config import load_config
from motionkit.result import Err
from detector.stream import sampled_frames
from motionkit.zones import MASK_EXCLUDED, build_inclusion_mask, load_configured_zones

DEFAULT_OUTPUT = Path("/tmp/zones-preview.jpg")
PREVIEW_SAMPLE_FPS = 1.0
WARMUP_FRAMES = 3
OVERLAY_COLOR = (0, 0, 255)
OVERLAY_ALPHA = 0.45
LABEL_COLOR = (255, 255, 255)
LABEL_SCALE = 0.4
LABEL_OFFSET = (4, 14)

logger = logging.getLogger("detector.preview")


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")

    config = load_config()
    if isinstance(config, Err):
        logger.error(config.error)
        return 1

    zones = load_configured_zones(config.value.zones_file)
    if isinstance(zones, Err):
        logger.error(zones.error)
        return 1

    frames = sampled_frames(config.value.stream_url, PREVIEW_SAMPLE_FPS)
    frame = next(itertools.islice(frames, WARMUP_FRAMES, None))
    height, width = frame.shape[:2]

    excluded = build_inclusion_mask(zones.value, width, height) == MASK_EXCLUDED
    overlay = frame.copy()
    overlay[excluded] = OVERLAY_COLOR
    preview = cv2.addWeighted(overlay, OVERLAY_ALPHA, frame, 1 - OVERLAY_ALPHA, 0)

    for zone in zones.value:
        x, y = zone.points[0]
        origin = (int(x * width) + LABEL_OFFSET[0], int(y * height) + LABEL_OFFSET[1])
        cv2.putText(preview, zone.name, origin, cv2.FONT_HERSHEY_SIMPLEX, LABEL_SCALE, LABEL_COLOR, 1, cv2.LINE_AA)

    output = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_OUTPUT
    if not cv2.imwrite(str(output), preview):
        logger.error("Failed to write preview to %s", output)
        return 1

    logger.info("Preview with %d zone(s) written to %s", len(zones.value), output)
    return 0


if __name__ == "__main__":
    sys.exit(main())
