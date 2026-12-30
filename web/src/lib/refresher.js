// Loads something now, then again at a gentle pace for as long as the answer says there's more to come.
// Only one request runs at a time, so an older answer can never land on top of a newer one.
export function startRefreshing({ load, onAnswer, onError, expectsMore, isHidden, everyMs, stopsOnError = false }) {
  const controller = new AbortController();
  let timer = null;
  let isLoading = false;
  let moreToCome = false;

  async function refresh() {
    isLoading = true;
    try {
      const answer = await load(controller.signal);
      if (controller.signal.aborted) return;
      moreToCome = expectsMore(answer);
      onAnswer(answer);
    } catch (error) {
      if (controller.signal.aborted) return;
      if (stopsOnError) moreToCome = false;
      onError(error);
    }
    isLoading = false;
    planNext();
  }

  function planNext() {
    clearTimeout(timer);
    if (moreToCome && !isHidden()) timer = setTimeout(refresh, everyMs);
  }

  refresh();

  return {
    // Call this when the tab is hidden or shown again.
    visibilityChanged() {
      if (isLoading) return; // the next step is planned when the answer comes
      clearTimeout(timer);
      if (moreToCome && !isHidden()) refresh();
    },
    stop() {
      controller.abort();
      clearTimeout(timer);
    },
  };
}
