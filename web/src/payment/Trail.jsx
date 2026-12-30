import { Time } from '../components/Time.jsx';
import { formatRupees } from '../lib/money.js';
import { useMedia } from '../lib/useMedia.js';
import { EVENTS, MISSING_EVENTS, SOURCES } from '../lib/words.js';
import { LANES, readTrail } from './trail.js';

const DRAWN_IN_MS = 600;

// The money's way through the three records. It's an ordered list with a drawing beside it, so a screen reader hears
// the steps and nothing about the lines.
export function Trail({ story, isSmall = false }) {
  const isWide = useMedia('(min-width: 75rem)') && !isSmall;
  const gap = isWide ? 160 : 30;
  const steps = readTrail(story);
  return (
    <div className={isWide ? 'trail trail-wide' : 'trail'}>
      {isWide ? (
        <p className="trail-lanes small" aria-hidden="true">
          {LANES.map((source) => (
            <span key={source}>{SOURCES[source]}</span>
          ))}
        </p>
      ) : (
        <p className="trail-key muted small">Lines, left to right: shop, payment company, bank.</p>
      )}
      <ol>
        {steps.map((step, index) => (
          // Two steps can be the same in every field, so only their place tells them apart.
          <Step
            key={index}
            step={step}
            gap={gap}
            timing={{ '--draw-from': `${(index * DRAWN_IN_MS) / steps.length}ms`, '--draw-for': `${DRAWN_IN_MS / steps.length}ms` }}
            usualAmount={story.payment.amountPaise}
          />
        ))}
      </ol>
    </div>
  );
}

function Step({ step, gap, timing, usualAmount }) {
  const { at, source, type, amountPaise, missing, isExpected } = step;
  const cameBack = type === 'bank.credit' && !missing && !isExpected;
  // Every step has an amount, nearly always the same one. It's shown where money moves at the bank, or where it differs.
  const showsAmount = amountPaise !== null && (source === 'bank' || missing || amountPaise !== usualAmount);
  return (
    <li className="trail-step" style={timing}>
      <p className="trail-when small muted">
        <span className="trail-source">{SOURCES[source] ?? source}. </span>
        {whenWords(step)}
        <Time at={at} />
      </p>
      <Drawing step={step} gap={gap} />
      <div className="trail-what">
        <p className={missing ? 'trail-name missing' : 'trail-name'}>
          {missing && 'Missing. '}
          {nameOf(step)}
        </p>
        {showsAmount && <p className={cameBack ? 'trail-amount came-back' : 'trail-amount'}>{formatRupees(amountPaise)}</p>}
        <Origin step={step} />
      </div>
    </li>
  );
}

function whenWords({ missing, isExpected, type }) {
  if (isExpected) return 'Due by ';
  if (!missing) return null;
  return type === 'bank.credit' ? 'Expected by ' : 'Expected around ';
}

function nameOf({ missing, isExpected, type }) {
  if (isExpected) return 'The refund is not back yet, and still on time';
  return (missing ? MISSING_EVENTS : EVENTS)[type] ?? type;
}

function Origin({ step: { refundId, lineId, matchedBy } }) {
  if (!refundId && !lineId) return null;
  return (
    <p className="code">
      {[refundId, lineId].filter(Boolean).join(' ')}
      {matchedBy === 'amount_and_time' && ' (matched by amount and time)'}
      {matchedBy === 'reference' && ' (matched by reference number)'}
    </p>
  );
}

const TURN_FROM = 6;
const NODE_AT = 34;

// One step's part of the picture, as tall as its text. The slanted piece has a fixed height at the top, and what's
// under the dot stretches. Each part starts 1px early, or a hairline shows between two of them.
function Drawing({ step, gap }) {
  const x = (lane) => gap / 2 + lane * gap;
  const { lane, laneBefore, isJoined, goesOn, isBroken, missing, isExpected } = step;
  const here = x(lane);
  return (
    <svg className="trail-drawing" width={gap * LANES.length} height="100%" aria-hidden="true">
      {LANES.map((source, index) => (
        <line key={source} className="lane" x1={x(index)} x2={x(index)} y1="-1" y2="100%" />
      ))}
      {isJoined && (
        <path className="ink-line" pathLength="1" d={`M${x(laneBefore)} -1V${TURN_FROM}L${here} ${NODE_AT}`} />
      )}
      {(goesOn || isBroken) && <line className="ink-line ink-line-on" pathLength="1" x1={here} x2={here} y1={NODE_AT} y2="100%" />}
      {isBroken && <line className="break" x1={here - 11} x2={here + 11} y1="100%" y2="100%" transform="translate(0 -3)" />}
      {missing || isExpected ? (
        <circle className={missing ? 'ring ring-missing' : 'ring'} cx={here} cy={NODE_AT} r="9" />
      ) : (
        <circle className="node" cx={here} cy={NODE_AT} r="7" />
      )}
    </svg>
  );
}
