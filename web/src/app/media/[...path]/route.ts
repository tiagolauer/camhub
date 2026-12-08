import { NextResponse, type NextRequest } from "next/server";

const WHEP_PATH_PATTERN = /^[a-z0-9_-]+\/whep$/;
const SDP_CONTENT_TYPE = "application/sdp";
const HTTP_NOT_FOUND = 404;
const HTTP_UNSUPPORTED_MEDIA_TYPE = 415;
const HTTP_INTERNAL_ERROR = 500;
const HTTP_BAD_GATEWAY = 502;

type RouteContext = {
  readonly params: Promise<{ path: string[] }>;
};

export const POST = async (request: NextRequest, { params }: RouteContext) => {
  const { path } = await params;
  const target = path.join("/");
  if (!WHEP_PATH_PATTERN.test(target)) {
    return new NextResponse(null, { status: HTTP_NOT_FOUND });
  }

  if (request.headers.get("content-type") !== SDP_CONTENT_TYPE) {
    return new NextResponse(null, { status: HTTP_UNSUPPORTED_MEDIA_TYPE });
  }

  const mediaUrl = process.env.MEDIA_INTERNAL_URL;
  if (!mediaUrl) {
    console.error("MEDIA_INTERNAL_URL is not configured");
    return new NextResponse(null, { status: HTTP_INTERNAL_ERROR });
  }

  try {
    const upstream = await fetch(`${mediaUrl}/${target}`, {
      method: "POST",
      headers: { "Content-Type": SDP_CONTENT_TYPE },
      body: await request.text(),
    });
    return new NextResponse(await upstream.text(), {
      status: upstream.status,
      headers: { "Content-Type": upstream.headers.get("content-type") ?? SDP_CONTENT_TYPE },
    });
  } catch (cause) {
    console.error("WHEP proxy failed", cause);
    return new NextResponse(null, { status: HTTP_BAD_GATEWAY });
  }
};
