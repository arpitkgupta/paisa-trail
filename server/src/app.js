import express from 'express';
import { demoRoutes } from './demo/routes.js';
import { healthRoute } from './health.js';
import { ApiError, describeForLog, invalidJson, isDatabaseDown, runNotFound } from './intake/errors.js';
import { intakeRoutes } from './intake/routes.js';
import { readRoutes } from './read/routes.js';
import { safetyHeaders, webPage } from './web-page.js';

// `demo` is { demo, visitorOf }. Without it there is no public button.
export function createApp({ pool, webhookSecret, wakeWorkers = () => {}, webFolder, demo }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(safetyHeaders);

  // The answers change while messages arrive, so a browser must not keep one.
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.get('/api/health', healthRoute(pool));
  app.use(readRoutes(pool));
  app.use(intakeRoutes({ pool, webhookSecret, wakeWorkers }));
  if (demo) app.use(demoRoutes({ pool, ...demo }));
  if (webFolder) app.use(webPage(webFolder));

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
  if (answer.retryAfterSeconds) res.set('Retry-After', String(answer.retryAfterSeconds));
  // A runId that is undefined is left out of the JSON.
  res.status(answer.status).json({ error: { code: answer.code, message: answer.message, runId: answer.runId } });
}

function toApiError(error) {
  if (error instanceof ApiError) return error;
  // A broken %-code in the address, like %E0%A4%A. The only addresses with a changing part are a run's.
  if (error instanceof URIError) return runNotFound();
  // The next three come from Express while it reads the body.
  if (error.type === 'entity.too.large') return new ApiError(413, 'BODY_TOO_LARGE', 'The body is over the size limit.');
  if (error.type === 'encoding.unsupported') return invalidJson('The body must be plain JSON, not compressed.');
  if (error.type === 'request.aborted') return invalidJson("The body didn't arrive completely.");
  if (isDatabaseDown(error)) return new ApiError(503, 'DATABASE_DOWN', 'The database is not answering.');
  return new ApiError(500, 'SERVER_ERROR', 'Something went wrong on our side.');
}
