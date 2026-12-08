import Fastify, { type FastifyInstance } from "fastify";
import type { Database } from "./db/client.js";
import { createEventsRepository } from "./modules/events/events.repository.js";
import { registerEventsRoutes } from "./modules/events/events.routes.js";
import { registerHealthRoutes } from "./modules/health/health.routes.js";
import { createMotionHub } from "./modules/live/live.hub.js";
import { registerLiveRoutes } from "./modules/live/live.routes.js";

export const buildServer = (db: Database): FastifyInstance => {
  const app = Fastify({ logger: true });

  registerHealthRoutes(app);
  registerEventsRoutes(app, createEventsRepository(db));
  registerLiveRoutes(app, createMotionHub());

  return app;
};
