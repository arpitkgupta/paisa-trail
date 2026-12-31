import { useLayoutEffect, useRef } from 'react';

// Whether the heading that just went away had the focus. The next one takes it over, so a screen reader reads it, and
// the keyboard's place isn't lost when the real page replaces "loading".
let hadFocus = false;

// tabIndex lets the app move focus here when the page changes, so a screen reader reads the new page's name.
export function PageHeading({ className, children }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const heading = ref.current;
    if (hadFocus && document.activeElement === document.body) heading.focus({ preventScroll: true });
    hadFocus = false;
    return () => {
      hadFocus = document.activeElement === heading;
    };
  }, []);
  return (
    <h1 ref={ref} id="page-heading" className={className} tabIndex={-1}>
      {children}
    </h1>
  );
}
