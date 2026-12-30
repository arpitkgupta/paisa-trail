import { formatCount, formatRupees } from '../lib/money.js';

export function Figures({ count, one, many, amountPaise }) {
  return (
    <p className="row-figures">
      <span className="row-money">{formatRupees(amountPaise)}</span>
      <span className="muted small">
        {formatCount(count)} {count === 1 ? one : many}
      </span>
    </p>
  );
}
