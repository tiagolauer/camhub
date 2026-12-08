import { NextResponse, type NextRequest } from "next/server";

const PATH_PATTERN = /^[a-z0-9_-]+$/;
const MAX_DURATION_SECONDS = 300;
const MIN_CLIP_SECONDS = 1;
const MS_PER_SECOND = 1000;
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const HTTP_INTERNAL_ERROR = 500;
const HTTP_BAD_GATEWAY = 502;
const VIDEO_CONTENT_TYPE = "video/mp4";

type RouteContext = {
  readonly params: Promise<{ path: string }>;
};

type Window = {
  readonly startMs: number;
  readonly endMs: number;
};

type Segment = {
  readonly start: string;
  readonly duration: number;
};

const isSegment = (value: unknown): value is Segment =>
  typeof value === "object" &&
  value !== null &&
  "start" in value &&
  "duration" in value &&
  typeof value.start === "string" &&
  typeof value.duration === "number";

const parseWindow = (request: NextRequest): Window | null => {
  const start = request.nextUrl.searchParams.get("start");
  const duration = Number(request.nextUrl.searchParams.get("duration"));
  if (!start) {
    return null;
  }
  const startMs = Date.parse(start);
  if (Number.isNaN(startMs)) {
    return null;
  }
  if (!Number.isFinite(duration) || duration <= 0 || duration > MAX_DURATION_SECONDS) {
    return null;
  }
  return { startMs, endMs: startMs + duration * MS_PER_SECOND };
};

const toWindow = (segment: Segment): Window => {
  const startMs = Date.parse(segment.start);
  return { startMs, endMs: startMs + segment.duration * MS_PER_SECOND };
};

const fitToRecording = (requested: Window, segments: readonly Segment[]): Window | null => {
  const overlapping = segments
    .map(toWindow)
    .find((segment) => segment.endMs > requested.startMs && segment.startMs < requested.endMs);
  if (!overlapping) {
    return null;
  }
  const fitted = {
    startMs: Math.max(requested.startMs, overlapping.startMs),
    endMs: Math.min(requested.endMs, overlapping.endMs),
  };
  return fitted.endMs - fitted.startMs >= MIN_CLIP_SECONDS * MS_PER_SECOND ? fitted : null;
};

const listSegments = async (playbackUrl: string, path: string): Promise<Segment[] | null> => {
  const response = await fetch(`${playbackUrl}/list?${new URLSearchParams({ path }).toString()}`, {
    cache: "no-store",
  });
  if (response.status === HTTP_NOT_FOUND) {
    return [];
  }
  if (!response.ok) {
    console.error(`Recording list failed with status ${response.status}`);
    return null;
  }
  const body: unknown = await response.json();
  return Array.isArray(body) ? body.filter(isSegment) : [];
};

export const GET = async (request: NextRequest, { params }: RouteContext) => {
  const { path } = await params;
  const requested = parseWindow(request);
  if (!PATH_PATTERN.test(path) || !requested) {
    return new NextResponse(null, { status: HTTP_BAD_REQUEST });
  }

  const playbackUrl = process.env.PLAYBACK_INTERNAL_URL;
  if (!playbackUrl) {
    console.error("PLAYBACK_INTERNAL_URL is not configured");
    return new NextResponse(null, { status: HTTP_INTERNAL_ERROR });
  }

  try {
    const segments = await listSegments(playbackUrl, path);
    if (!segments) {
      return new NextResponse(null, { status: HTTP_BAD_GATEWAY });
    }

    const clip = fitToRecording(requested, segments);
    if (!clip) {
      return new NextResponse("Sem gravação neste intervalo.", { status: HTTP_NOT_FOUND });
    }

    const query = new URLSearchParams({
      path,
      start: new Date(clip.startMs).toISOString(),
      duration: String((clip.endMs - clip.startMs) / MS_PER_SECOND),
      format: "mp4",
    });
    const upstream = await fetch(`${playbackUrl}/get?${query.toString()}`, { cache: "no-store" });
    return new NextResponse(upstream.body, {
      status: upstream.status,
      headers: { "Content-Type": upstream.headers.get("content-type") ?? VIDEO_CONTENT_TYPE },
    });
  } catch (cause) {
    console.error("Recording proxy failed", cause);
    return new NextResponse(null, { status: HTTP_BAD_GATEWAY });
  }
};
