import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { HTTP_NO_CONTENT, parse, sendError } from "../../shared/http.js";
import { frameBoxes, frameDetections } from "../../shared/motion-box.js";
import type { LiveMotion, MotionHub } from "./live.hub.js";

const HEARTBEAT_MS = 15_000;
const FRESH_MOTION_MS = 2_000;
const HTTP_OK = 200;

const cameraParams = z.object({
  cameraId: z.string().regex(/^[a-z0-9_-]+$/),
});

const liveMotionBody = z.object({
  boxes: frameBoxes,
  objects: frameDetections.default([]),
});

const toSseFrame = (motion: LiveMotion): string => `data: ${JSON.stringify(motion)}\n\n`;

export const registerLiveRoutes = (app: FastifyInstance, hub: MotionHub): void => {
  app.post("/cameras/:cameraId/motion", async (request, reply) => {
    const params = parse(cameraParams, request.params);
    if (!params.ok) {
      return sendError(reply, params.error);
    }
    const body = parse(liveMotionBody, request.body);
    if (!body.ok) {
      return sendError(reply, body.error);
    }

    hub.publish({
      cameraId: params.value.cameraId,
      boxes: body.value.boxes,
      objects: body.value.objects,
      at: new Date().toISOString(),
    });
    return reply.code(HTTP_NO_CONTENT).send();
  });

  app.get("/cameras/:cameraId/motion/stream", async (request, reply) => {
    const params = parse(cameraParams, request.params);
    if (!params.ok) {
      return sendError(reply, params.error);
    }
    const { cameraId } = params.value;

    reply.hijack();
    const stream = reply.raw;
    stream.writeHead(HTTP_OK, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    });

    const send = (motion: LiveMotion) => {
      stream.write(toSseFrame(motion));
    };
    const current = hub.latest(cameraId);
    if (current && Date.now() - Date.parse(current.at) < FRESH_MOTION_MS) {
      send(current);
    }

    const unsubscribe = hub.subscribe(cameraId, send);
    const heartbeat = setInterval(() => stream.write(": heartbeat\n\n"), HEARTBEAT_MS);
    request.raw.on("close", () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });
};
