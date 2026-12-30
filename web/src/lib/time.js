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
  const parts = {};
  for (const { type, value } of indianTime.formatToParts(new Date(isoTime))) parts[type] = value;
  const { day, month, year, hour, minute, dayPeriod } = parts;
  return `${day} ${month} ${year}, ${hour}:${minute} ${dayPeriod.toLowerCase()} IST`;
}
