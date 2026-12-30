import { useCallback, useSyncExternalStore } from 'react';

// Whether the screen matches a CSS media query, and again each time that changes.
export function useMedia(query) {
  const subscribe = useCallback(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches);
}
