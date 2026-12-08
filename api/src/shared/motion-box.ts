import { z } from "zod";

export const MAX_BOXES_PER_FRAME = 10;
export const MAX_DETECTIONS_PER_FRAME = 20;

export const objectLabels = [
  "person",
  "bicycle",
  "car",
  "motorcycle",
  "bus",
  "truck",
  "bird",
  "cat",
  "dog",
  "horse",
  "sheep",
  "cow",
] as const;

const coordinate = z.number().min(0).max(1);

export const motionBox = z.tuple([coordinate, coordinate, coordinate, coordinate]);

export const frameBoxes = z.array(motionBox).max(MAX_BOXES_PER_FRAME);

export const detection = z.object({
  label: z.enum(objectLabels),
  score: z.number().min(0).max(1),
  box: motionBox,
});

export const frameDetections = z.array(detection).max(MAX_DETECTIONS_PER_FRAME);

export type MotionBox = z.infer<typeof motionBox>;
export type Detection = z.infer<typeof detection>;
