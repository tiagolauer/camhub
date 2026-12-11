import { access } from "node:fs/promises";
import path from "node:path";

export const MAX_FRAMES = 8;
export const EVENT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const isMissingFile = (cause: unknown): boolean =>
  cause instanceof Error && "code" in cause && cause.code === "ENOENT";

export const snapshotPath = (snapshotsDir: string, eventId: string, frame: number | null): string =>
  path.join(snapshotsDir, frame === null ? `${eventId}.jpg` : `${eventId}-${frame}.jpg`);

const fileExists = async (file: string): Promise<boolean> => {
  try {
    await access(file);
    return true;
  } catch (cause) {
    if (isMissingFile(cause)) {
      return false;
    }
    throw cause;
  }
};

export const countFrames = async (snapshotsDir: string, eventId: string): Promise<number> => {
  let count = 0;
  while (count < MAX_FRAMES && (await fileExists(snapshotPath(snapshotsDir, eventId, count)))) {
    count += 1;
  }
  return count;
};

export const hasCover = (snapshotsDir: string, eventId: string): Promise<boolean> =>
  fileExists(snapshotPath(snapshotsDir, eventId, null));
