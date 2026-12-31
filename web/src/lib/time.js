// The time zone is always India's, whatever the visitor's device is set to.
const indianTime = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

// "2026-12-30T17:05:00.000Z" -> "30 Dec 2026, 10:35 pm IST"
export function formatTime(isoTime) {
  const { day, month, year, hour, minute, dayPeriod } = readParts(indianTime, isoTime);
  return `${day} ${month} ${year}, ${hour}:${minute} ${dayPeriod.toLowerCase()} IST`;
}

const indianShortTime = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
  hour12: true,
});

// "28 Dec, 2:44 pm", or "28 Dec, 2:44:30 pm" where steps are seconds apart. The page has the year somewhere else.
export function formatShortTime(isoTime, { withSeconds = false } = {}) {
  const { day, month, hour, minute, second, dayPeriod } = readParts(indianShortTime, isoTime);
  return `${day} ${month}, ${hour}:${minute}${withSeconds ? `:${second}` : ''} ${dayPeriod.toLowerCase()}`;
}

export function formatDay(isoTime) {
  const { day, month } = readParts(indianShortTime, isoTime);
  return `${day} ${month}`;
}

function readParts(format, isoTime) {
  return Object.fromEntries(format.formatToParts(new Date(isoTime)).map(({ type, value }) => [type, value]));
}
