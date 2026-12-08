import logging
import time
from typing import Iterator

import cv2
import numpy as np

RECONNECT_DELAY_SECONDS = 5.0

logger = logging.getLogger(__name__)


def sampled_frames(stream_url: str, sample_fps: float) -> Iterator[np.ndarray]:
    interval = 1.0 / sample_fps
    while True:
        capture = cv2.VideoCapture(stream_url, cv2.CAP_FFMPEG)
        if not capture.isOpened():
            logger.warning("Stream unavailable, retrying in %.0fs", RECONNECT_DELAY_SECONDS)
            time.sleep(RECONNECT_DELAY_SECONDS)
            continue

        logger.info("Stream connected")
        last_emit = 0.0
        while True:
            grabbed = capture.grab()
            if not grabbed:
                logger.warning("Stream dropped, reconnecting")
                break

            now = time.monotonic()
            if now - last_emit < interval:
                continue

            retrieved, frame = capture.retrieve()
            if not retrieved:
                continue

            last_emit = now
            yield frame

        capture.release()
        time.sleep(RECONNECT_DELAY_SECONDS)
