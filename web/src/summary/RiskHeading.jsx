import { PageHeading } from '../components/PageHeading.jsx';
import { formatRupees } from '../lib/money.js';

export function RiskHeading({ amountPaise }) {
  if (amountPaise === 0) return <PageHeading className="result-heading">All the money adds up</PageHeading>;
  return (
    <PageHeading className="result-heading">
      <span className="money">{formatRupees(amountPaise)}</span> doesn&apos;t add up
    </PageHeading>
  );
}
