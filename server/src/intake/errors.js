// An error the caller may see. Anything else that's thrown becomes DATABASE_DOWN or SERVER_ERROR.
export class ApiError extends Error {
  // `extra` can hold retryAfterSeconds and runId.
  constructor(status, code, message, extra = {}) {
    super(message);
    Object.assign(this, extra);
    this.status = status;
    this.code = code;
  }
}

export const invalidMessage = (message) => new ApiError(400, 'INVALID_MESSAGE', message);
export const invalidJson = (message) => new ApiError(400, 'INVALID_JSON', message);
export const runNotFound = () => new ApiError(404, 'RUN_NOT_FOUND', "This run doesn't exist or has been removed.");

const DATABASE_DOWN_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EHOSTUNREACH',
  'EPIPE',
  'PROTOCOL_CONNECTION_LOST',
  'ER_SERVER_SHUTDOWN',
  'ER_CON_COUNT_ERROR',
]);

// mysql2 marks an error as fatal when the connection itself is gone.
export function isDatabaseDown(error) {
  return error.fatal === true || DATABASE_DOWN_CODES.has(error.code);
}

// A JSON or SQL error's message can quote the payment message it failed on, so only its name, its code
// and the lines of our code it passed through are logged.
export function describeForLog(error) {
  const places = String(error?.stack).split('\n').filter((line) => /^\s+at /.test(line));
  return [`${error?.name} ${error?.code ?? 'with no code'}`, ...places].join('\n');
}
