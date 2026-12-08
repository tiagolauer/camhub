import { EventEmitter } from "node:events";
import type { Detection, MotionBox } from "../../shared/motion-box.js";

export type LiveMotion = {
  readonly cameraId: string;
  readonly boxes: readonly MotionBox[];
  readonly objects: readonly Detection[];
  readonly at: string;
};

type Listener = (motion: LiveMotion) => void;

export type MotionHub = {
  readonly publish: (motion: LiveMotion) => void;
  readonly latest: (cameraId: string) => LiveMotion | null;
  readonly subscribe: (cameraId: string, listener: Listener) => () => void;
};

export const createMotionHub = (): MotionHub => {
  const latest = new Map<string, LiveMotion>();
  const emitter = new EventEmitter();
  emitter.setMaxListeners(0);

  return {
    publish: (motion) => {
      latest.set(motion.cameraId, motion);
      emitter.emit(motion.cameraId, motion);
    },
    latest: (cameraId) => latest.get(cameraId) ?? null,
    subscribe: (cameraId, listener) => {
      emitter.on(cameraId, listener);
      return () => {
        emitter.off(cameraId, listener);
      };
    },
  };
};
