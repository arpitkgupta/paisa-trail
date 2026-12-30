// What went wrong, with a message that's safe to show on the page.
export class ApiError extends Error {
  constructor(message, { status = null, code = null } = {}) {
    super(message);
    this.status = status;
    this.code = code;
  }

  // A wrong link stays wrong however often it's tried. A server or network problem may pass.
  get mayPass() {
    return this.status === null || this.status >= 500;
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
  });
}
