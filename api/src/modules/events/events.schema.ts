import { z } from "zod";
import { frameBoxes, frameDetections } from "../../shared/motion-box.js";

const MAX_MODEL_NAME_LENGTH = 100;
const MAX_FRAMES_PER_EVENT = 8;
const MAX_LIST_LIMIT = 200;
const DEFAULT_LIST_LIMIT = 50;
const MAX_PENDING_LIMIT = 20;
const DEFAULT_PENDING_LIMIT = 5;
const MAX_DESCRIPTION_LENGTH = 2000;
const MAX_REASON_LENGTH = 500;
const MAX_DETAIL_LENGTH = 1000;
const MAX_DETAIL_ITEMS = 20;

export const createEventBody = z.object({
  cameraId: z.string().min(1),
  type: z.enum(["motion"]),
  score: z.number().min(0).max(1),
  occurredAt: z.coerce.date(),
});

export const listEventsQuery = z.object({
  cameraId: z.string().min(1).optional(),
  since: z.coerce.date().optional(),
  limit: z.coerce.number().int().positive().max(MAX_LIST_LIMIT).default(DEFAULT_LIST_LIMIT),
});

export const eventChangesQuery = z.object({
  cameraId: z.string().min(1).optional(),
  since: z.coerce.date().optional(),
});

export const pendingAnalysisQuery = z.object({
  limit: z.coerce.number().int().positive().max(MAX_PENDING_LIMIT).default(DEFAULT_PENDING_LIMIT),
});

export const eventIdParams = z.object({
  id: z.string().uuid(),
});

const detailText = z.string().max(MAX_DETAIL_LENGTH);
const optionalDetailText = detailText.nullable();

const personDetails = z.object({
  position: detailText,
  clothing: optionalDetailText,
  carrying: optionalDetailText,
  action: detailText,
  movement: detailText,
});

const vehicleDetails = z.object({
  kind: detailText,
  color: optionalDetailText,
  movement: detailText,
  plate: optionalDetailText,
});

const animalDetails = z.object({
  kind: detailText,
  action: detailText,
});

export const analysisDetails = z.object({
  lighting: z.enum(["day", "night", "infrared", "artificial"]),
  persons: z.array(personDetails).max(MAX_DETAIL_ITEMS),
  vehicles: z.array(vehicleDetails).max(MAX_DETAIL_ITEMS),
  animals: z.array(animalDetails).max(MAX_DETAIL_ITEMS),
  objects: z.array(detailText).max(MAX_DETAIL_ITEMS),
  timeline: z.array(detailText).max(MAX_DETAIL_ITEMS),
  riskReason: detailText,
});

export const analysisProviders = ["openai", "local", "anthropic"] as const;

export const skipReasons = ["no_motion"] as const;

const frameFindings = {
  motionBoxes: z.array(frameBoxes).max(MAX_FRAMES_PER_EVENT),
  detections: z.array(frameDetections).max(MAX_FRAMES_PER_EVENT),
};

export const skipAnalysisBody = z.object({
  ...frameFindings,
  reason: z.enum(skipReasons),
});

export const completeAnalysisBody = z.object({
  analysisProvider: z.enum(analysisProviders),
  analysisModel: z.string().min(1).max(MAX_MODEL_NAME_LENGTH),
  ...frameFindings,
  description: z.string().min(1).max(MAX_DESCRIPTION_LENGTH),
  people: z.number().int().min(0),
  vehicles: z.number().int().min(0),
  relevant: z.boolean(),
  riskLevel: z.enum(["none", "low", "medium", "high"]),
  details: analysisDetails,
});

export type AnalysisDetails = z.infer<typeof analysisDetails>;

export const analysisFailureBody = z.object({
  reason: z.string().min(1).max(MAX_REASON_LENGTH),
});

export type CreateEventInput = z.infer<typeof createEventBody>;
export type ListEventsInput = z.infer<typeof listEventsQuery>;
export type EventChangesInput = z.infer<typeof eventChangesQuery>;
export type CompleteAnalysisInput = z.infer<typeof completeAnalysisBody>;
export type SkipAnalysisInput = z.infer<typeof skipAnalysisBody>;
