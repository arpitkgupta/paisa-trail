import { useEffect, useRef } from 'react';
import { COINS, COLUMNS, ROWS, sortIntoPiles, spread } from './coins.js';

const ARRIVE_MS = 500;
const ALL_ARRIVE_WITHIN_MS = 900; // a little under the second between two answers
const LEAVE_MS = 600;
const SORT_AFTER_MS = 700;
const SORT_MS = 1100;
const PILE_COIN = 6.5; // half its width

// One canvas over the whole stage, so coins can move from the field to the piles. Hidden from screen readers: the words
// beside it say the same. `problems` is null until the check is done.
export function Coins({ arrived, problems }) {
  const canvasRef = useRef(null);
  const coinsRef = useRef([]);
  const fieldRef = useRef(null); // where the field was, for when it's gone

  useEffect(() => {
    const canvas = canvasRef.current;
    const isStill = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const now = isStill ? -Infinity : performance.now();
    const coins = coinsRef.current;
    addArrived(coins, Math.min(arrived, COINS), now);
    // Opened after the run was done: there's nothing to watch, so everything is in its place at once.
    if (problems) sortCoins(coins, problems, fieldRef.current ? now : -Infinity);

    const show = () => draw(canvas, coins, fieldRef);
    let frame = requestAnimationFrame(function next() {
      if (show()) frame = requestAnimationFrame(next);
    });
    const onResize = new ResizeObserver(show);
    onResize.observe(canvas);
    return () => {
      cancelAnimationFrame(frame);
      onResize.disconnect();
    };
  }, [arrived, problems]);

  return <canvas ref={canvasRef} className="coins" aria-hidden="true" />;
}

// A coin goes from one spot to another. Spots are names, not points, so a resized page stays right.
function addArrived(coins, count, now) {
  const added = count - coins.length;
  for (let turn = 0; turn < added; turn += 1) {
    const index = coins.length;
    const start = now + (turn / added) * (ALL_ARRIVE_WITHIN_MS - ARRIVE_MS);
    coins.push({ from: { index, isOutside: true }, to: { index }, start, lasts: ARRIVE_MS });
  }
}

function sortCoins(coins, problems, now) {
  const { payments, extras } = sortIntoPiles(problems);
  for (const coin of coins) Object.assign(coin, { from: coin.to, to: { ...coin.to, isGone: true }, start: now, lasts: LEAVE_MS });
  spread(payments.length, coins.length).forEach((index, turn) => {
    Object.assign(coins[index], { to: { pile: payments[turn] }, isRed: true, start: now + SORT_AFTER_MS + turn * 9, lasts: SORT_MS });
  });
  extras.forEach((pile, turn) => {
    const start = now + SORT_AFTER_MS + 600 + turn * 60;
    coins.push({ from: { pile, isOutside: true }, to: { pile }, isRed: true, isEntry: pile.code === 'UNMATCHED', start, lasts: SORT_MS });
  });
}

function draw(canvas, coins, fieldRef) {
  const page = canvas.getBoundingClientRect();
  const ratio = window.devicePixelRatio;
  const [width, height] = [Math.round(page.width * ratio), Math.round(page.height * ratio)];
  if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });

  const inside = (element) => {
    const { left, top, width: wide, height: high } = element.getBoundingClientRect();
    return { left: left - page.left, top: top - page.top, width: wide, height: high };
  };
  const field = canvas.parentElement.querySelector('[data-field]');
  if (field) fieldRef.current = inside(field);
  const piles = {};
  for (const pile of canvas.parentElement.querySelectorAll('[data-pile]')) piles[pile.dataset.pile] = inside(pile);
  const where = (spot) => (spot.pile ? placeInPile(spot, piles[spot.pile.code], page.width) : placeInField(spot, fieldRef.current));

  const pen = canvas.getContext('2d');
  const colours = getComputedStyle(canvas);
  const [money, wrong, ink, back] = ['--money', '--missing', '--ink', '--back'].map((name) => colours.getPropertyValue(name));
  pen.setTransform(ratio, 0, 0, ratio, 0, 0);
  pen.clearRect(0, 0, page.width, page.height);

  const now = performance.now();
  let isMoving = false;
  for (const coin of coins) {
    const share = Math.min(1, (now - coin.start) / coin.lasts);
    if (share < 1) isMoving = true;
    if (share < 0 && coin.from.isOutside) continue;
    const [from, to] = [where(coin.from), where(coin.to)];
    if (!from || !to) continue;
    const eased = 1 - (1 - Math.max(0, share)) ** 3;
    const [x, y, size] = ['x', 'y', 'size'].map((name) => from[name] + (to[name] - from[name]) * eased);
    if (size < 0.3) continue;
    pen.beginPath();
    if (coin.isEntry) pen.rect(x - size, y - size * 0.35, size * 2, size * 0.7);
    else pen.arc(x, y, size, 0, 2 * Math.PI);
    pen.fillStyle = coin.isRed ? wrong : money;
    pen.fill();
    pen.strokeStyle = coin.isRed ? back : ink;
    pen.stroke();
  }
  return isMoving;
}

function placeInField({ index, isOutside, isGone }, field) {
  if (!field) return null;
  const space = field.width / COLUMNS;
  return {
    x: isOutside ? field.left - 40 : field.left + ((index % COLUMNS) + 0.5) * space,
    y: field.top + (Math.floor(index / COLUMNS) + 0.5) * (field.height / ROWS),
    size: isGone ? 0 : space * 0.38,
  };
}

function placeInPile({ pile: { code, place }, isOutside }, box, pageWidth) {
  if (!box) return null;
  const space = PILE_COIN * 2 + (code === 'UNMATCHED' ? 6 : 1);
  const inRow = Math.max(1, Math.floor((box.width + 2) / space));
  const row = Math.floor(place / inRow);
  return {
    x: isOutside ? pageWidth + 30 : box.left + PILE_COIN + (place % inRow) * space,
    y: box.top + PILE_COIN + 1 + row * (PILE_COIN * 2 + 2),
    size: PILE_COIN,
  };
}
