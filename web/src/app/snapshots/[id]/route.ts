import { readFile } from "node:fs/promises";
import { NextResponse, type NextRequest } from "next/server";
import { EVENT_ID_PATTERN, isMissingFile, MAX_FRAMES, snapshotPath } from "@/lib/snapshots";

const HTTP_NOT_FOUND = 404;
const HTTP_INTERNAL_ERROR = 500;
const IMMUTABLE_CACHE = "private, max-age=86400, immutable";
const FRAME_PATTERN = /^\d$/;

type RouteContext = {
  readonly params: Promise<{ id: string }>;
};

const parseFrame = (raw: string | null): number | null | undefined => {
  if (raw === null) {
    return null;
  }
  if (!FRAME_PATTERN.test(raw) || Number(raw) >= MAX_FRAMES) {
    return undefined;
  }
  return Number(raw);
};

export const GET = async (request: NextRequest, { params }: RouteContext) => {
  const { id } = await params;
  const frame = parseFrame(request.nextUrl.searchParams.get("frame"));
  if (!EVENT_ID_PATTERN.test(id) || frame === undefined) {
    return new NextResponse(null, { status: HTTP_NOT_FOUND });
  }

  const snapshotsDir = process.env.SNAPSHOTS_DIR;
  if (!snapshotsDir) {
    console.error("SNAPSHOTS_DIR is not configured");
    return new NextResponse(null, { status: HTTP_INTERNAL_ERROR });
  }

  try {
    const image = await readFile(snapshotPath(snapshotsDir, id, frame));
    return new NextResponse(new Uint8Array(image), {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": IMMUTABLE_CACHE },
    });
  } catch (cause) {
    if (isMissingFile(cause)) {
      return new NextResponse(null, { status: HTTP_NOT_FOUND });
    }
    console.error("Failed to read snapshot", id, frame, cause);
    return new NextResponse(null, { status: HTTP_INTERNAL_ERROR });
  }
};
