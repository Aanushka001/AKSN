const HOUR = 60 * 60 * 1000;

// Next half-hour mark, at least 15 minutes from now.
export function nextStartTime(now = new Date()) {
  const start = new Date(now.getTime() + 15 * 60 * 1000);
  start.setSeconds(0, 0);
  const minutes = start.getMinutes();
  if (minutes === 0 || minutes === 30) return start;
  start.setMinutes(minutes < 30 ? 30 : 60);
  return start;
}

// Value for <input type="datetime-local">, in the browser's time zone.
export function toLocalInputValue(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function addHours(date, hours) {
  return new Date(date.getTime() + hours * HOUR);
}

// Matches the database: every started hour is charged.
export function billableHours(start, end) {
  return Math.ceil((new Date(end) - new Date(start)) / HOUR);
}

export function estimateCost(ratePerHour, start, end) {
  return Number(ratePerHour) * billableHours(start, end);
}

const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
export const formatRupees = (amount) => rupees.format(Number(amount));

const dateTime = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
const timeOnly = new Intl.DateTimeFormat('en-IN', { timeStyle: 'short' });

export function formatRange(start, end) {
  const s = new Date(start);
  const e = new Date(end);
  const sameDay = s.toDateString() === e.toDateString();
  return `${dateTime.format(s)} – ${sameDay ? timeOnly.format(e) : dateTime.format(e)}`;
}
