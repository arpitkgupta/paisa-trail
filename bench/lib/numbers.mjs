// Reads a whole number from the command line, and ends the program when it's something else.
export function readWhole(flags, name, min, max = Number.MAX_SAFE_INTEGER) {
  const number = Number(flags[name]);
  if (!/^\d+$/.test(flags[name]) || number < min || number > max) {
    console.error(`--${name} must be a whole number from ${min}${max === Number.MAX_SAFE_INTEGER ? '' : ` to ${max}`}`);
    process.exit(1);
  }
  return number;
}

// The value that `share` of the numbers are at or below. It's always one of the numbers, never made up in between.
export function percentile(numbers, share) {
  const sorted = numbers.toSorted((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(share * sorted.length) - 1)];
}

export function median(numbers) {
  const sorted = numbers.toSorted((a, b) => a - b);
  const middle = sorted.length / 2;
  return sorted.length % 2 ? sorted[Math.floor(middle)] : (sorted[middle - 1] + sorted[middle]) / 2;
}

// How far apart the lowest and highest are, as a share of the median.
export const spread = (numbers) => (Math.max(...numbers) - Math.min(...numbers)) / median(numbers);
