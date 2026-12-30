import express from 'express';
import { healthRoute } from './health.js';
import { ApiError, describeForLog, invalidJson, isDatabaseDown } from './intake/errors.js';
import { intakeRoutes } from './intake/routes.js';

export function createApp({ pool, webhookSecret }) {
  const app = express();
  app.disable('x-powered-by');

  app.get('/api/health', healthRoute(pool));
  app.use(intakeRoutes({ pool, webhookSecret }));

  app.use(() => {
    throw new ApiError(404, 'NOT_FOUND', 'There is nothing at this address.');
  });
  app.use(sendError);

  return app;
}

// Express knows this is the error handler because it takes four arguments.
function sendError(error, req, res, next) {
  if (res.headersSent) return next(error);
  const answer = toApiError(error);
  if (answer.status >= 500) console.error(`${req.method} ${req.path}: ${answer.code}\n${describeForLog(error)}`);
  res.status(answer.status).json({ error: { code: answer.code, message: answer.message } });
}

function toApiError(error) {
  if (error instanceof ApiError) return error;
  // The next three come from Express while it reads the body.
  if (error.type === 'entity.too.large') return new ApiError(413, 'BODY_TOO_LARGE', 'The body is over the size limit.');
  if (error.type === 'encoding.unsupported') return invalidJson('The body must be plain JSON, not compressed.');
  if (error.type === 'request.aborted') return invalidJson("The body didn't arrive completely.");
  if (isDatabaseDown(error)) return new ApiError(503, 'DATABASE_DOWN', 'The database is not answering.');
  return new ApiError(500, 'SERVER_ERROR', 'Something went wrong on our side.');
}
