/** Admin formatting — Pakistan time, rupees from paisa. Safe on server and client. */
const TZ = 'Asia/Karachi';

export function rupees(paisa: number): string {
  return `Rs ${Math.round(paisa / 100).toLocaleString('en-PK')}`;
}

/** "Abhi", "12 min", "5 h", "2 din", then a date. */
export function ago(iso: string | null, now = Date.now()): string {
  if (!iso) return '—';
  const mins = Math.floor((now - new Date(iso).getTime()) / 60_000);
  if (mins < 2) return 'Abhi';
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} din`;
  return shortDate(iso);
}

export function shortDate(iso: string): string {
  return new Intl.DateTimeFormat('en-PK', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: TZ,
  }).format(new Date(iso));
}

/** "10:42 AM" today, "Kal 6:12 PM" yesterday, otherwise "3 Dec, 6:12 PM". */
export function clockTime(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const day = (x: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(x);
  const time = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: TZ,
  }).format(d);
  if (day(d) === day(now)) return time;
  const yesterday = new Date(now.getTime() - 86_400_000);
  if (day(d) === day(yesterday)) return `Kal ${time}`;
  const date = new Intl.DateTimeFormat('en-PK', {
    day: 'numeric',
    month: 'short',
    timeZone: TZ,
  }).format(d);
  return `${date}, ${time}`;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join('');
}
