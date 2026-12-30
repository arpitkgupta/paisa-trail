import { useSyncExternalStore } from 'react';

const MOVED = 'paisa-trail:moved';

function subscribe(onMove) {
  window.addEventListener('popstate', onMove); // back and forward
  window.addEventListener(MOVED, onMove);
  return () => {
    window.removeEventListener('popstate', onMove);
    window.removeEventListener(MOVED, onMove);
  };
}

const currentAddress = () => window.location.pathname + window.location.search;

export function useAddress() {
  return useSyncExternalStore(subscribe, currentAddress);
}

export function goTo(address) {
  if (address === currentAddress()) return;
  const pathBefore = window.location.pathname;
  window.history.pushState(null, '', address);
  if (window.location.pathname !== pathBefore) window.scrollTo(0, 0);
  window.dispatchEvent(new Event(MOVED));
}
