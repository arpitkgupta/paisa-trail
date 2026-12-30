import { SECOND } from './time.js';
import { OptionsError, checkRate } from './options.js';
import { createRandom } from './random.js';

export const DELIVERY_DEFAULTS = {
  // The share of messages sent twice, sent late, and sent in each other's place.
  duplicateRate: 0.1,
  delayRate: 0.1,
  shuffleRate: 0.1,
  maxDelaySeconds: 10,
};

// Time between two messages when nothing goes wrong: 200 messages a second.
const GAP_MS = 5;

// The chosen messages change places with each other. The rest stay where they are.
function shuffleSome(messages, rate, random) {
  const places = messages.map((_, place) => place).filter(() => random.chance(rate));
  const newPlaces = random.shuffle(places);
  const result = [...messages];
  places.forEach((place, i) => {
    result[newPlaces[i]] = messages[place];
  });
  return result;
}

// Decides, before anything is sent, which message goes out when. The same seed gives the same plan.
// Returns [{ dueMs, message, isDuplicate }] with the earliest first. `dueMs` counts from the start of the sending.
export function planDeliveries(messages, seed, givenOptions = {}) {
  const options = { ...DELIVERY_DEFAULTS, ...givenOptions };
  for (const name of ['duplicateRate', 'delayRate', 'shuffleRate']) checkRate(name, options[name]);
  if (!(options.maxDelaySeconds >= 1 && options.maxDelaySeconds <= 3600)) {
    throw new OptionsError('maxDelaySeconds must be a number from 1 to 3600');
  }
  // Its own sequence, so other delivery options never change the data.
  const random = createRandom(`delivery ${seed}`);
  const someDelay = () => random.whole(1, Math.round(options.maxDelaySeconds * SECOND));

  const deliveries = [];
  shuffleSome(messages, options.shuffleRate, random).forEach((message, place) => {
    const onTimeMs = place * GAP_MS;
    const dueMs = random.chance(options.delayRate) ? onTimeMs + someDelay() : onTimeMs;
    deliveries.push({ dueMs, message, isDuplicate: false });
    if (random.chance(options.duplicateRate)) {
      deliveries.push({ dueMs: dueMs + someDelay(), message, isDuplicate: true });
    }
  });
  return deliveries.sort((a, b) => a.dueMs - b.dueMs);
}
