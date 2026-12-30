// Keeps a crowd, or one greedy visitor, from using up the server. Everything here is counted in memory: it only has to
// be about right, and it must cost less than the work it prevents.
import { ApiError } from './intake/errors.js';

export const serverBusy = () =>
  new ApiError(503, 'SERVER_BUSY', 'Too many people are using the site right now. Please try again in a few seconds.', {
    retryAfterSeconds: 3,
  });

// Lets at most `most` requests be inside at once and refuses the rest. enter() returns the function that leaves.
export function createGate(most) {
  let inside = 0;
  return {
    enter() {
      if (inside >= most) throw serverBusy();
      inside += 1;
      return () => {
        inside -= 1;
      };
    },
  };
}

const TOO_MANY = JSON.stringify({
  error: { code: 'TOO_MANY_REQUESTS', message: 'That was a lot of requests. Please wait a few seconds.' },
});

// Refuses a visitor who asks more than `most` times in `windowMs`. The page asks about twice a second at its busiest.
// It comes before everything else and answers by itself: during a flood, refusing has to cost almost nothing.
// `networkOf` gives the visitor's address, which stays in memory for one window and goes nowhere else.
export function limitEachVisitor({ networkOf, most = 300, windowMs = 10_000 }) {
  let counts = new Map();
  let startedAt = 0;
  return (req, res, next) => {
    const now = performance.now();
    // Starting again with an empty list also keeps it from growing for ever.
    if (now - startedAt >= windowMs) {
      counts = new Map();
      startedAt = now;
    }
    const network = networkOf(req);
    const count = (counts.get(network) ?? 0) + 1;
    counts.set(network, count);
    if (count <= most) return next();
    res.writeHead(429, {
      'Content-Type': 'application/json; charset=utf-8',
      'Retry-After': Math.ceil((startedAt + windowMs - now) / 1000),
      Connection: 'close',
    });
    res.end(TOO_MANY);
  };
}
