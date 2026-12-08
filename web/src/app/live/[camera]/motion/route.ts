import { NextResponse, type NextRequest } from "next/server";

export const dynamic = "force-dynamic";

const CAMERA_PATTERN = /^[a-z0-9_-]+$/;
const HTTP_BAD_REQUEST = 400;
const HTTP_INTERNAL_ERROR = 500;
const HTTP_BAD_GATEWAY = 502;

type RouteContext = {
  readonly params: Promise<{ camera: string }>;
};

export const GET = async (request: NextRequest, { params }: RouteContext) => {
  const { camera } = await params;
  if (!CAMERA_PATTERN.test(camera)) {
    return new NextResponse(null, { status: HTTP_BAD_REQUEST });
  }

  const apiUrl = process.env.API_INTERNAL_URL;
  if (!apiUrl) {
    console.error("API_INTERNAL_URL is not configured");
    return new NextResponse(null, { status: HTTP_INTERNAL_ERROR });
  }

  try {
    const upstream = await fetch(`${apiUrl}/cameras/${camera}/motion/stream`, {
      cache: "no-store",
      signal: request.signal,
    });
    if (!upstream.ok || !upstream.body) {
      console.error(`Live motion stream returned ${upstream.status}`);
      return new NextResponse(null, { status: HTTP_BAD_GATEWAY });
    }
    return new NextResponse(upstream.body, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (cause) {
    console.error("Live motion proxy failed", cause);
    return new NextResponse(null, { status: HTTP_BAD_GATEWAY });
  }
};
