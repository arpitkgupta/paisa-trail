// Repeatable "random" numbers: the same seed gives the same numbers on every machine.
// Two small, well-known, public methods: FNV-1a turns the seed text into a number, and mulberry32 makes the sequence.

const LETTERS_AND_DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const DIGITS = '0123456789';

function numberFromText(text) {
  let hash = 0x811c9dc5;
  for (const byte of Buffer.from(text)) {
    hash = Math.imul(hash ^ byte, 0x01000193);
  }
  return hash >>> 0;
}

export function createRandom(seedText) {
  let state = numberFromText(seedText);

  // From 0 up to, but not including, 1.
  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  }

  // A whole number from min to max, both included.
  const whole = (min, max) => min + Math.floor(next() * (max - min + 1));
  const chance = (rate) => next() < rate;
  const pick = (list) => list[whole(0, list.length - 1)];
  const text = (length, characters) => Array.from({ length }, () => pick(characters)).join('');

  function shuffle(list) {
    const shuffled = [...list];
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const other = whole(0, i);
      [shuffled[i], shuffled[other]] = [shuffled[other], shuffled[i]];
    }
    return shuffled;
  }

  return {
    whole,
    chance,
    pick,
    shuffle,
    letters: (length) => text(length, LETTERS_AND_DIGITS),
    digits: (length) => text(length, DIGITS),
  };
}
