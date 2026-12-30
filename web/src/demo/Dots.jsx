import { useEffect, useRef } from 'react';
import { COLUMNS, lookOfDots, ROWS } from './dots.js';

const FILL_MS = 150;
const FILL_ALL_WITHIN_MS = 800; // a little under the second between two answers
const SORT_MS = 400;

// One canvas rather than 1,000 elements. It's hidden from screen readers: the words under it say the same.
export function Dots({ arrived, withProblem = null }) {
  const canvasRef = useRef(null);
  const dotsRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    dotsRef.current = retarget(dotsRef.current, arrived, withProblem);
    let frame = requestAnimationFrame(function show(now) {
      const isMoving = draw(canvas, dotsRef.current, now);
      if (isMoving) frame = requestAnimationFrame(show);
    });
    const onResize = new ResizeObserver(() => draw(canvas, dotsRef.current, performance.now()));
    onResize.observe(canvas);
    return () => {
      cancelAnimationFrame(frame);
      onResize.disconnect();
    };
  }, [arrived, withProblem]);

  return <canvas ref={canvasRef} className="dots" aria-hidden="true" />;
}

// Gives each dot that has to change a start time. The first picture, and every one for someone who asked for less
// motion, is there at once.
function retarget(before, arrived, withProblem) {
  const looks = lookOfDots(arrived, withProblem);
  const isStill = !before || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (isStill) return looks.map((look) => ({ from: look, to: look, start: 0, lasts: 0 }));

  const now = performance.now();
  const changing = looks.filter((look, index) => look !== before[index].to).length;
  let turn = 0;
  return looks.map((look, index) => {
    if (look === before[index].to) return before[index];
    const wait = withProblem === null ? (turn++ / changing) * (FILL_ALL_WITHIN_MS - FILL_MS) : 0;
    return { from: lookAt(before[index], now), to: look, start: now + wait, lasts: withProblem === null ? FILL_MS : SORT_MS };
  });
}

function lookAt({ from, to, start, lasts }, now) {
  const share = lasts === 0 ? 1 : Math.min(1, Math.max(0, (now - start) / lasts));
  const between = (name) => from[name] + (to[name] - from[name]) * share;
  return { size: between('size'), square: between('square'), isMoving: share < 1 };
}

function draw(canvas, dots, now) {
  const width = canvas.clientWidth * window.devicePixelRatio;
  const space = width / COLUMNS;
  if (canvas.width !== Math.round(width)) {
    canvas.width = Math.round(width);
    canvas.height = Math.round(space * ROWS);
  }
  const pen = canvas.getContext('2d');
  const colours = getComputedStyle(canvas);
  const plain = colours.getPropertyValue('--dot');
  const problem = colours.getPropertyValue('--missing');
  pen.clearRect(0, 0, canvas.width, canvas.height);

  let isMoving = false;
  dots.forEach((dot, index) => {
    const look = lookAt(dot, now);
    isMoving ||= look.isMoving;
    const size = look.size * space;
    const left = (index % COLUMNS) * space + (space - size) / 2;
    const top = Math.floor(index / COLUMNS) * space + (space - size) / 2;
    pen.fillStyle = look.square > 0 ? problem : plain;
    pen.beginPath();
    pen.roundRect(left, top, size, size, (size / 2) * (1 - look.square));
    pen.fill();
  });
  return isMoving;
}
