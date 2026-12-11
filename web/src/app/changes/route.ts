import { NextResponse } from "next/server";
import { readEnv } from "@/lib/env";
import { fetchChangeToken } from "@/lib/events";
import { startOfToday } from "@/lib/format";
import { fetchCameraStatus } from "@/lib/media-status";
import { composePageToken } from "@/lib/page-token";

export const dynamic = "force-dynamic";

const HTTP_BAD_GATEWAY = 502;

export const GET = async () => {
  const cameraPath = readEnv("CAMERA_PATH");
  const [events, camera] = await Promise.all([
    fetchChangeToken(readEnv("API_INTERNAL_URL"), cameraPath, startOfToday(new Date())),
    fetchCameraStatus(readEnv("MEDIA_API_URL"), cameraPath),
  ]);
  if (!events.ok) {
    return NextResponse.json({ error: events.error.message }, { status: HTTP_BAD_GATEWAY });
  }
  return NextResponse.json({ token: composePageToken(events.value, camera) }, { headers: { "Cache-Control": "no-store" } });
};
