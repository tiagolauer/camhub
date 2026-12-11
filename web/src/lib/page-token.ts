import type { CameraStatus } from "./media-status";

export const composePageToken = (eventsToken: string, camera: CameraStatus): string =>
  [eventsToken, camera.online, camera.codec ?? "none"].join("|");
