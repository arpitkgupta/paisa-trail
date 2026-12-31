import { useLayoutEffect, useRef, useState } from 'react';
import { formatShortTime } from '../lib/time.js';
import { useMedia } from '../lib/useMedia.js';
import { MoneyLine } from './MoneyLine.jsx';
import { PageHeading } from './PageHeading.jsx';

const NAMES = ['The bank', 'The payment company', 'The shop'];

// An amount in a headline, and a line that leaves it and goes past the three records.
export function CaseTop({ amount, first, second, picture }) {
  const isWide = useMedia('(min-width: 60rem)');
  const topRef = useRef(null);
  const { width, gap } = useRoom(topRef);
  return (
    <div className="case-top" ref={topRef}>
      <PageHeading className="case-heading">
        <span className="money">{amount}</span> {first} {second && <span className="case-second">{second}</span>}
      </PageHeading>
      <div className={isWide ? 'picture' : 'picture picture-upright'}>
        {width > 0 && <MoneyLine picture={picture} layout={isWide ? 'wide' : 'upright'} width={width} gap={gap} />}
        <ul className="records">
          {picture.records.map((record, index) => (
            <Record key={NAMES[index]} name={NAMES[index]} {...record} />
          ))}
        </ul>
      </div>
    </div>
  );
}

const COLOURS = { bad: 'missing', missing: 'missing', silent: 'muted' };

function Record({ name, says, notes, mark }) {
  return (
    <li className="record">
      <p className="muted">{mark === 'silent' ? name : `${name} says`}</p>
      <p className={`record-says ${COLOURS[mark] ?? ''}`}>{says}</p>
      {notes.map((note, index) => (
        <p key={index} className="small muted">
          {typeof note === 'string' ? note : <time dateTime={note.at}>{formatShortTime(note.at)}</time>}
        </p>
      ))}
    </li>
  );
}

// How wide the picture can be, and how far above it the amount is. Both change with the window and when the font loads.
function useRoom(topRef) {
  const [room, setRoom] = useState({ width: 0, gap: 0 });
  useLayoutEffect(() => {
    const top = topRef.current;
    const money = top.querySelector('.money');
    const picture = top.querySelector('.picture');
    const observer = new ResizeObserver(() => {
      const amount = money.getBoundingClientRect();
      setRoom({
        width: picture.clientWidth,
        gap: Math.round(picture.getBoundingClientRect().top - amount.top - amount.height / 2),
      });
    });
    observer.observe(top);
    observer.observe(money);
    return () => observer.disconnect();
  }, [topRef]);
  return room;
}
