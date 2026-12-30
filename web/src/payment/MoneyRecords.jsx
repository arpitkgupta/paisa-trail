import { Time } from '../components/Time.jsx';
import { formatRupees } from '../lib/money.js';
import { ACCOUNTS, EVENTS } from '../lib/words.js';

// For someone who checks the books. Closed, so nobody else has to get past it.
export function MoneyRecords({ movements }) {
  return (
    <details className="section">
      <summary>Money records, for accountants</summary>
      <p className="small">
        These follow what the payment company says, not the bank. Each movement has two sides or more that add up to zero.
      </p>
      {movements.length === 0 && (
        <p>None. The payment company hasn&apos;t said that any money moved.</p>
      )}
      <ol className="movements">
        {movements.map(({ at, cause, refundId, entries }, index) => (
          <li key={index} className="movement">
            <p>
              <strong>{EVENTS[cause] ?? cause}</strong>
            </p>
            <p className="muted small">
              Recorded <Time at={at} />
            </p>
            {refundId && <p className="code">{refundId}</p>}
            <dl>
              {entries.map(({ account, amountPaise }) => (
                <div key={account}>
                  <dt>{ACCOUNTS[account] ?? account}</dt>
                  <dd>
                    {amountPaise > 0 && '+'}
                    {formatRupees(amountPaise)}
                  </dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ol>
    </details>
  );
}
