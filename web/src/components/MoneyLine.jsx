// One line of money past three records: the bank, the payment company and the shop. What it can show is described in
// payment/picture.js. It's hidden from screen readers, because the words beside it say the same.

const LAYOUTS = {
  wide: { across: 52, second: 46, size: 15, bar: 15, end: 26 },
  upright: { across: 26, second: 32, size: 15, bar: 15, stops: [62, 170, 278], length: 310, breadth: 84 },
  mini: { across: 14, second: 24, size: 9, bar: 10, end: 14, stops: [40, 120, 200], length: 220 },
};

// `gap` is how far above the picture the amount in the headline is. The line starts there.
export function MoneyLine({ picture, layout = 'mini', width, gap = 0 }) {
  const shape = LAYOUTS[layout];
  const isUpright = layout === 'upright';
  const stops = shape.stops ?? [width / 6 - 60, width / 2 - 60, (width * 5) / 6 - 60];
  const y = shape.across;
  const y2 = y + shape.second;
  const { line, second, records } = picture;
  const isWrong = line && !line.isCalm;

  // A place on the way (1 is the bank, 1.5 a break after it) to a distance, and that to a point.
  const at = (place) => {
    if (place === 0) return layout === 'mini' ? 0 : -4;
    const before = stops[Math.floor(place) - 1];
    return place % 1 ? before * 0.45 + stops[Math.ceil(place) - 1] * 0.55 : before;
  };
  const point = (along, across) => (isUpright ? `${across} ${along}` : `${along} ${across}`);
  const path = (...points) => `M${points.map(([along, across]) => point(along, across)).join('L')}`;
  const fromHeadline = {
    mini: `M0 ${y}`,
    wide: `M-2 ${-gap}H-26V${y}`,
    upright: `M-2 ${-gap}H-11V14H${y}`,
  }[layout];
  const bar = (place, across) => path([at(place), across - shape.bar], [at(place), across + shape.bar]);

  const height = isUpright ? shape.length : (second ? y2 : y) + (second && layout === 'wide' ? 22 : shape.end);
  return (
    <svg className="money-line" width={isUpright ? shape.breadth : (shape.length ?? width)} height={height} aria-hidden="true">
      {line?.from === 0 && <Band d={`${fromHeadline}L${point(at(line.to), y)}`} />}
      {line?.from > 0 && (
        <>
          {records[0].mark === 'missing' && <path className="lost" d={`${fromHeadline}L${point(at(line.from), y)}`} />}
          <Band d={path([at(line.from), y], [at(line.to), y])} isClaim />
          {isWrong && records[0].mark === 'missing' && <path className="break" d={bar(line.from, y)} />}
        </>
      )}
      {isWrong && line.to % 1 !== 0 && (
        <>
          <path className="lost" d={path([at(line.to), y], [at(Math.ceil(line.to)), y])} />
          <path className="break" d={bar(line.to, y)} />
        </>
      )}
      {second && <Second {...second} at={at} draw={path} y={y} y2={y2} bar={bar} />}
      {arrowsOf(line, second, { at, y, y2 }).map(({ along, across, way }, index) => (
        <Arrow key={index} along={along} across={across} way={way} isUpright={isUpright} size={layout === 'mini' ? 2.5 : 4} />
      ))}
      {records.map(({ mark }, index) => {
        const [x, down] = isUpright ? [y, stops[index]] : [stops[index], y];
        return <Stop key={index} mark={mark} x={x} y={down} size={shape.size} />;
      })}
    </svg>
  );
}

function Band({ d, isClaim = false }) {
  return (
    <>
      <path className="band-edge" pathLength="1" d={d} />
      <path className={isClaim ? 'band band-claim' : 'band'} pathLength="1" d={d} />
    </>
  );
}

// The extra debit, or the refund going back. It runs beside the main line.
function Second({ path: [from, stops, end], isRefund, isOnTime, at, draw, y, y2, bar }) {
  const start = [[at(from), y], [at(from), y2]];
  const home = [[at(end), y2], [at(end), y]];
  if (isOnTime) return <path className="lost lost-on-time" d={draw(...start, ...home)} />;
  if (stops === end) return <Band d={draw(...start, ...home)} />;
  return (
    <>
      <Band d={draw(...start, [at(stops), y2])} />
      <path className="lost" d={draw([at(stops), y2], ...(isRefund ? home : [[at(end), y2]]))} />
      <path className="break" d={bar(stops, y2)} />
    </>
  );
}

// Which way the money went. A claim has none: no money is known to have moved.
function arrowsOf(line, second, { at, y, y2 }) {
  const between = (a, b) => (at(a) + at(b)) / 2;
  const arrows = [];
  if (line && !line.isClaim) {
    const way = line.isBack ? -1 : 1;
    arrows.push({ along: between(1, Math.min(2, line.to)), across: y, way });
    if (line.to > 2) arrows.push({ along: between(2, line.to), across: y, way });
  }
  if (second && !second.isOnTime) {
    const [from, stops, end] = second.path;
    arrows.push({ along: between(from, stops), across: y2, way: end < from ? -1 : 1 });
  }
  return arrows;
}

function Arrow({ along, across, way, isUpright, size }) {
  const [tip, side] = [way * size, size];
  const d = isUpright
    ? `M${across - side} ${along - tip / 2}l${side} ${tip}l${side} ${-tip}`
    : `M${along - tip / 2} ${across - side}l${tip} ${side}l${-tip} ${side}`;
  return <path className="arrow" d={d} />;
}

function Stop({ mark, x, y, size }) {
  const part = size * 0.4;
  return (
    <>
      <circle className={`stop stop-${mark}`} cx={x} cy={y} r={size} />
      {mark === 'ok' && <path className="sign" d={`M${x - part} ${y}l${part * 0.8} ${part * 0.8}l${part * 1.3} ${-part * 1.6}`} />}
      {(mark === 'bad' || mark === 'stopped') && (
        <path
          className={`sign sign-${mark}`}
          d={`M${x - part} ${y - part}l${2 * part} ${2 * part}m0 ${-2 * part}l${-2 * part} ${2 * part}`}
        />
      )}
    </>
  );
}
