import { useEffect, useState } from 'react';
import { getStory } from '../api/client.js';

const NONE = [];

// An order charged twice is about two payments, so the page needs the other one's story too. Null while it loads. If it
// can't be loaded the page tells what it knows from one side.
export function useOtherStories(story) {
  const twice = story?.problems.find(({ code }) => code === 'DOUBLE_DEBIT');
  const ids = twice?.paymentIds.filter((id) => id !== story.payment.paymentId).join(' ') ?? '';
  const runId = story?.runId;
  const [loaded, setLoaded] = useState({ ids: '', stories: NONE });

  useEffect(() => {
    if (!ids) return undefined;
    const controller = new AbortController();
    Promise.all(ids.split(' ').map((id) => getStory(runId, id, controller.signal))).then(
      (stories) => setLoaded({ ids, stories }),
      () => !controller.signal.aborted && setLoaded({ ids, stories: NONE }),
    );
    return () => controller.abort();
  }, [runId, ids]);

  if (!ids) return NONE;
  return loaded.ids === ids ? loaded.stories : null;
}
