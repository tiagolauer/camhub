import type { FastifyInstance } from "fastify";
import { HTTP_CREATED, parse, sendError } from "../../shared/http.js";
import type { EventsRepository } from "./events.repository.js";
import {
  analysisFailureBody,
  completeAnalysisBody,
  createEventBody,
  eventChangesQuery,
  eventIdParams,
  listEventsQuery,
  pendingAnalysisQuery,
  skipAnalysisBody,
} from "./events.schema.js";

export const registerEventsRoutes = (app: FastifyInstance, repository: EventsRepository): void => {
  app.post("/events", async (request, reply) => {
    const body = parse(createEventBody, request.body);
    if (!body.ok) {
      return sendError(reply, body.error);
    }

    const result = await repository.create(body.value);
    return result.ok ? reply.code(HTTP_CREATED).send(result.value) : sendError(reply, result.error);
  });

  app.get("/events", async (request, reply) => {
    const query = parse(listEventsQuery, request.query);
    if (!query.ok) {
      return sendError(reply, query.error);
    }

    const result = await repository.list(query.value);
    return result.ok ? reply.send(result.value) : sendError(reply, result.error);
  });

  app.get("/events/summary", async (request, reply) => {
    const query = parse(listEventsQuery, request.query);
    if (!query.ok) {
      return sendError(reply, query.error);
    }

    const result = await repository.listSummaries(query.value);
    return result.ok ? reply.send(result.value) : sendError(reply, result.error);
  });

  app.get("/events/changes", async (request, reply) => {
    const query = parse(eventChangesQuery, request.query);
    if (!query.ok) {
      return sendError(reply, query.error);
    }

    const result = await repository.changeToken(query.value);
    return result.ok ? reply.send({ token: result.value }) : sendError(reply, result.error);
  });

  app.get("/events/pending-analysis", async (request, reply) => {
    const query = parse(pendingAnalysisQuery, request.query);
    if (!query.ok) {
      return sendError(reply, query.error);
    }

    const result = await repository.listPendingAnalysis(query.value.limit);
    return result.ok ? reply.send(result.value) : sendError(reply, result.error);
  });

  app.get("/events/:id", async (request, reply) => {
    const params = parse(eventIdParams, request.params);
    if (!params.ok) {
      return sendError(reply, params.error);
    }

    const result = await repository.get(params.value.id);
    return result.ok ? reply.send(result.value) : sendError(reply, result.error);
  });

  app.post("/events/:id/analysis", async (request, reply) => {
    const params = parse(eventIdParams, request.params);
    if (!params.ok) {
      return sendError(reply, params.error);
    }
    const body = parse(completeAnalysisBody, request.body);
    if (!body.ok) {
      return sendError(reply, body.error);
    }

    const result = await repository.completeAnalysis(params.value.id, body.value);
    return result.ok ? reply.send(result.value) : sendError(reply, result.error);
  });

  app.post("/events/:id/analysis-skip", async (request, reply) => {
    const params = parse(eventIdParams, request.params);
    if (!params.ok) {
      return sendError(reply, params.error);
    }
    const body = parse(skipAnalysisBody, request.body);
    if (!body.ok) {
      return sendError(reply, body.error);
    }

    const result = await repository.skipAnalysis(params.value.id, body.value);
    return result.ok ? reply.send(result.value) : sendError(reply, result.error);
  });

  app.post("/events/:id/analysis-failures", async (request, reply) => {
    const params = parse(eventIdParams, request.params);
    if (!params.ok) {
      return sendError(reply, params.error);
    }
    const body = parse(analysisFailureBody, request.body);
    if (!body.ok) {
      return sendError(reply, body.error);
    }

    const result = await repository.recordAnalysisFailure(params.value.id);
    if (!result.ok) {
      return sendError(reply, result.error);
    }

    reply.log.warn(
      { eventId: params.value.id, attempts: result.value.analysisAttempts, status: result.value.analysisStatus },
      `Analysis failed: ${body.value.reason}`,
    );
    return reply.send(result.value);
  });
};
