import { Dots } from './Dots.jsx';

// The start page and the live view share this layout, so the dots stay where they are when a run starts.
export function Stage({ children, dots, caption }) {
  return (
    <div className="stage">
      <div className="stage-words">{children}</div>
      {dots && (
        <figure className="stage-dots">
          <Dots {...dots} />
          <figcaption className="small muted">{caption}</figcaption>
        </figure>
      )}
    </div>
  );
}
