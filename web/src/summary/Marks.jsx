const MOST_DRAWN = 120;

// One mark for each problem. The count is beside it in words, so this is only for the eye. Too many to draw: none are,
// because some of them would be a wrong picture.
export function Marks({ count, isEntry }) {
  if (count === 0 || count > MOST_DRAWN) return <span className="marks" />;
  return (
    <span className={isEntry ? 'marks marks-entries' : 'marks'} aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <i key={index} />
      ))}
    </span>
  );
}
