// The last run this browser started. Only its id is kept. A browser can refuse to store anything, and then even
// reading localStorage throws: the page works the same, without the way back.
const KEY = 'paisa-trail:run';

export function readSavedRun() {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function saveRun(runId) {
  try {
    window.localStorage.setItem(KEY, runId);
  } catch {
    // The run's own address still opens it.
  }
}

export function forgetRun() {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Nothing was kept.
  }
}
