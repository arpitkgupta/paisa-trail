import { goTo } from '../lib/navigation.js';

// A real link, so copying it or opening it in a new tab works. Only a plain click is handled here.
export function Link({ href, children, ...rest }) {
  function onClick(event) {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    goTo(href);
  }
  return (
    <a href={href} onClick={onClick} {...rest}>
      {children}
    </a>
  );
}
