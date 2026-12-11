import { err, ok, type Result } from "./result";

export type AnalysisStatus = "pending" | "done" | "failed" | "skipped";

export type RiskLevel = "none" | "low" | "medium" | "high";

export type Lighting = "day" | "night" | "infrared" | "artificial";

export type PersonDetails = {
  readonly position: string;
  readonly clothing: string | null;
  readonly carrying: string | null;
  readonly action: string;
  readonly movement: string;
};

export type VehicleDetails = {
  readonly kind: string;
  readonly color: string | null;
  readonly movement: string;
  readonly plate: string | null;
};

export type AnimalDetails = {
  readonly kind: string;
  readonly action: string;
};

export type AnalysisDetails = {
  readonly lighting: Lighting;
  readonly persons: readonly PersonDetails[];
  readonly vehicles: readonly VehicleDetails[];
  readonly animals: readonly AnimalDetails[];
  readonly objects: readonly string[];
  readonly timeline: readonly string[];
  readonly riskReason: string;
};

export type MotionBox = readonly [number, number, number, number];

export type ObjectLabel =
  | "person"
  | "bicycle"
  | "car"
  | "motorcycle"
  | "bus"
  | "truck"
  | "bird"
  | "cat"
  | "dog"
  | "horse"
  | "sheep"
  | "cow";

export type Detection = {
  readonly label: ObjectLabel;
  readonly score: number;
  readonly box: MotionBox;
};

export type FrameFindings = {
  readonly boxes: readonly MotionBox[];
  readonly detections: readonly Detection[];
};

export type SkipReason = "no_motion";

export type AnalysisProvider = "openai" | "local" | "anthropic";

export type AiSource = {
  readonly provider: AnalysisProvider;
  readonly model: string;
};

export type CameraEvent = {
  readonly motionBoxes: readonly (readonly MotionBox[])[] | null;
  readonly detections: readonly (readonly Detection[])[] | null;
  readonly skipReason: SkipReason | null;
  readonly analysisProvider: AnalysisProvider | null;
  readonly analysisModel: string | null;
  readonly id: string;
  readonly cameraId: string;
  readonly type: "motion";
  readonly score: number;
  readonly occurredAt: string;
  readonly analysisStatus: AnalysisStatus;
  readonly analyzedAt: string | null;
  readonly description: string | null;
  readonly people: number | null;
  readonly vehicles: number | null;
  readonly relevant: boolean | null;
  readonly riskLevel: RiskLevel | null;
  readonly details: AnalysisDetails | null;
};

export type EventSummary = Pick<CameraEvent, "id" | "occurredAt" | "analysisStatus" | "relevant" | "skipReason">;

type ChangeToken = {
  readonly token: string;
};

export type FetchError = {
  readonly status: number | null;
  readonly message: string;
};

type ListOptions = {
  readonly cameraId: string;
  readonly limit: number;
  readonly since?: Date;
};

const fetchJson = async <T>(url: string): Promise<Result<T, FetchError>> => {
  try {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) {
      return err({ status: response.status, message: `API responded ${response.status}` });
    }
    const body: T = await response.json();
    return ok(body);
  } catch (cause) {
    return err({ status: null, message: cause instanceof Error ? cause.message : "Unknown error reaching API" });
  }
};

export const fetchEvents = (apiUrl: string, options: ListOptions): Promise<Result<CameraEvent[], FetchError>> => {
  const query = new URLSearchParams({ cameraId: options.cameraId, limit: String(options.limit) });
  if (options.since) {
    query.set("since", options.since.toISOString());
  }
  return fetchJson<CameraEvent[]>(`${apiUrl}/events?${query.toString()}`);
};

export const fetchEventSummaries = (
  apiUrl: string,
  options: ListOptions,
): Promise<Result<EventSummary[], FetchError>> => {
  const query = new URLSearchParams({ cameraId: options.cameraId, limit: String(options.limit) });
  if (options.since) {
    query.set("since", options.since.toISOString());
  }
  return fetchJson<EventSummary[]>(`${apiUrl}/events/summary?${query.toString()}`);
};

export const fetchChangeToken = async (
  apiUrl: string,
  cameraId: string,
  since: Date,
): Promise<Result<string, FetchError>> => {
  const query = new URLSearchParams({ cameraId, since: since.toISOString() });
  const result = await fetchJson<ChangeToken>(`${apiUrl}/events/changes?${query.toString()}`);
  return result.ok ? ok(result.value.token) : result;
};

export const fetchEvent = (apiUrl: string, id: string): Promise<Result<CameraEvent, FetchError>> =>
  fetchJson<CameraEvent>(`${apiUrl}/events/${encodeURIComponent(id)}`);

export const isRelevant = (event: Pick<CameraEvent, "relevant">): boolean => event.relevant === true;

export const isAnalyzed = (event: Pick<CameraEvent, "analysisStatus">): boolean => event.analysisStatus === "done";

export const isIgnored = (event: Pick<CameraEvent, "skipReason">): boolean => event.skipReason !== null;

export const hasSnapshots = (event: CameraEvent): boolean => isAnalyzed(event) || isIgnored(event);

const NO_BOXES: readonly MotionBox[] = [];
const NO_DETECTIONS: readonly Detection[] = [];

export const findingsAt = (event: CameraEvent, frame: number): FrameFindings => ({
  boxes: event.motionBoxes?.[frame] ?? NO_BOXES,
  detections: event.detections?.[frame] ?? NO_DETECTIONS,
});

export const frameCountOf = (event: CameraEvent): number =>
  Math.max(event.motionBoxes?.length ?? 0, event.detections?.length ?? 0);

const COVERED_BY_OBJECT_RATIO = 0.5;

const overlapArea = ([ax, ay, aw, ah]: MotionBox, [bx, by, bw, bh]: MotionBox): number => {
  const width = Math.min(ax + aw, bx + bw) - Math.max(ax, bx);
  const height = Math.min(ay + ah, by + bh) - Math.max(ay, by);
  return width > 0 && height > 0 ? width * height : 0;
};

const isCoveredByObject = (box: MotionBox, detections: readonly Detection[]): boolean => {
  const area = box[2] * box[3];
  return area > 0 && detections.some((detection) => overlapArea(box, detection.box) >= area * COVERED_BY_OBJECT_RATIO);
};

export const motionOutsideObjects = ({ boxes, detections }: FrameFindings): readonly MotionBox[] =>
  detections.length === 0 ? boxes : boxes.filter((box) => !isCoveredByObject(box, detections));

export const coverFindings = (event: CameraEvent): FrameFindings =>
  findingsAt(event, Math.floor(frameCountOf(event) / 2));

export const detectedLabels = (event: CameraEvent): readonly ObjectLabel[] => [
  ...new Set((event.detections ?? []).flat().map((detection) => detection.label)),
];

export const aiSourceOf = (event: CameraEvent | null, fallbackModel: string): AiSource =>
  event?.analysisProvider && event.analysisModel
    ? { provider: event.analysisProvider, model: event.analysisModel }
    : { provider: "anthropic", model: fallbackModel };

export const shortModelName = (model: string): string => model.split("/").pop() ?? model;
