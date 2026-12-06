/** Wszystkie godziny wyświetlamy w strefie Europe/Warsaw, niezależnie od ustawień telefonu. */
export const TZ = 'Europe/Warsaw';

const dateTimeFmt = new Intl.DateTimeFormat('pl-PL', {
  timeZone: TZ,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});
const dateFmt = new Intl.DateTimeFormat('pl-PL', { timeZone: TZ, day: 'numeric', month: 'short' });

export const formatDateTime = (iso: string | null | undefined) => (iso ? dateTimeFmt.format(new Date(iso)) : '—');
export const formatDate = (iso: string | null | undefined) => (iso ? dateFmt.format(new Date(iso)) : '—');

/** „za 2 dni 3 h”, „za 45 min”, „zamknięte”. */
export function formatCountdown(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return '—';
  let ms = new Date(iso).getTime() - now.getTime();
  if (ms <= 0) return 'zamknięte';
  const d = Math.floor(ms / 86_400_000);
  ms -= d * 86_400_000;
  const h = Math.floor(ms / 3_600_000);
  ms -= h * 3_600_000;
  const m = Math.ceil(ms / 60_000);
  if (d > 0) return `za ${d} ${d === 1 ? 'dzień' : 'dni'}${h ? ` ${h} h` : ''}`;
  if (h > 0) return `za ${h} h${m ? ` ${m} min` : ''}`;
  return `za ${m} min`;
}
