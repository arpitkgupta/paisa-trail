// What went wrong, with a message that's safe to show on the page.
export class ApiError extends Error {
  constructor(message, { status = null, code = null, runId = null, retryAt = null } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.runId = runId; // the run that's already going
    this.retryAt = retryAt; // when a limit ends, as an ISO time
  }

  // A wrong link stays wrong however often it's tried. A server or network problem may pass.
  get mayPass() {
    return this.status === null || this.status >= 500 || this.code === 'TOO_MANY_REQUESTS';
  }
}

export const UNREACHABLE = "We couldn't reach the server. Check your internet connection and try again.";
export const UNREADABLE = "The server didn't answer properly. Please try again in a moment.";

export async function readAnswer(response) {
  const body = await response.json().catch(() => null);
  if (response.ok && body) return body;
  throw new ApiError(body?.error?.message ?? UNREADABLE, {
    status: response.ok ? 502 : response.status,
    code: body?.error?.code,
    runId: body?.error?.runId,
    retryAt: readRetryAfter(response.headers.get('Retry-After')),
  });
}

// HTTP allows a number of seconds or a date.
function readRetryAfter(value) {
  if (!value) return null;
  const at = /^\d+$/.test(value) ? Date.now() + Number(value) * 1000 : Date.parse(value);
  return Number.isNaN(at) ? null : new Date(at).toISOString();
}
