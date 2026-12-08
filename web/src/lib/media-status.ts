export type CameraStatus = {
  readonly online: boolean;
  readonly codec: string | null;
};

type PathInfo = {
  readonly ready: boolean;
  readonly tracks: readonly string[];
};

const OFFLINE: CameraStatus = { online: false, codec: null };
const VIDEO_CODEC_PREFIX = "H26";

export const fetchCameraStatus = async (mediaApiUrl: string, path: string): Promise<CameraStatus> => {
  try {
    const response = await fetch(`${mediaApiUrl}/v3/paths/get/${encodeURIComponent(path)}`, { cache: "no-store" });
    if (!response.ok) {
      return OFFLINE;
    }
    const info: PathInfo = await response.json();
    return {
      online: info.ready,
      codec: info.tracks.find((track) => track.startsWith(VIDEO_CODEC_PREFIX)) ?? null,
    };
  } catch (cause) {
    console.warn("MediaMTX API unreachable, reporting camera as offline", cause);
    return OFFLINE;
  }
};
