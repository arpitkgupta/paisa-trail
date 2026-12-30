// The free hosting sleeps when nobody uses it, and its first answers can be slow or fail. Asking again a few times,
// further apart each time, gets past that. Only for requests that change nothing: a second POST could start a second run.
const WAITS_MS = [1000, 2000, 4000, 8000];

export async function askPatiently(ask, signal) {
  for (const waitMs of WAITS_MS) {
    try {
      return await ask(signal);
    } catch (error) {
      if (signal.aborted || !error.mayPass) throw error;
    }
    await pause(waitMs, signal);
  }
  return ask(signal);
}

function pause(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    const stop = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    if (signal.aborted) stop();
    else signal.addEventListener('abort', stop, { once: true });
  });
}
