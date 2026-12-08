"use client";

import { useEffect, useState } from "react";
import type { Detection, FrameFindings, MotionBox } from "./events";

const FINDINGS_TTL_MS = 1500;
const NO_FINDINGS: FrameFindings = { boxes: [], detections: [] };

const isBox = (value: unknown): value is MotionBox =>
  Array.isArray(value) && value.length === 4 && value.every((item) => typeof item === "number");

const isDetection = (value: unknown): value is Detection =>
  typeof value === "object" &&
  value !== null &&
  "label" in value &&
  "score" in value &&
  "box" in value &&
  typeof value.label === "string" &&
  typeof value.score === "number" &&
  isBox(value.box);

const parseFindings = (data: string): FrameFindings | null => {
  let payload: unknown;
  try {
    payload = JSON.parse(data);
  } catch (cause) {
    console.warn("Live motion message is not JSON", cause);
    return null;
  }
  if (typeof payload !== "object" || payload === null || !("boxes" in payload) || !("objects" in payload)) {
    return null;
  }
  const { boxes, objects } = payload;
  if (!Array.isArray(boxes) || !Array.isArray(objects) || !boxes.every(isBox) || !objects.every(isDetection)) {
    return null;
  }
  return { boxes, detections: objects };
};

export const useLiveMotion = (streamUrl: string, enabled: boolean): FrameFindings => {
  const [findings, setFindings] = useState<FrameFindings>(NO_FINDINGS);

  useEffect(() => {
    if (!enabled) {
      setFindings(NO_FINDINGS);
      return;
    }

    const source = new EventSource(streamUrl);
    let expiry: ReturnType<typeof setTimeout> | undefined;

    source.onmessage = (message: MessageEvent<string>) => {
      const received = parseFindings(message.data);
      if (!received) {
        console.warn("Ignoring malformed live motion message");
        return;
      }
      setFindings(received);
      clearTimeout(expiry);
      expiry = setTimeout(() => setFindings(NO_FINDINGS), FINDINGS_TTL_MS);
    };
    source.onerror = () => {
      console.warn("Live motion stream interrupted; the browser will reconnect");
      setFindings(NO_FINDINGS);
    };

    return () => {
      clearTimeout(expiry);
      source.close();
    };
  }, [streamUrl, enabled]);

  return findings;
};
