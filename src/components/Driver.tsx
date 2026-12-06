import type { Driver, Team } from '../lib/types';

export interface DriverLookup {
  driver: (code: string | null | undefined) => Driver | undefined;
  color: (code: string | null | undefined) => string;
}

export function makeLookup(drivers: Driver[], teams: Team[]): DriverLookup {
  const byCode = new Map(drivers.map((d) => [d.code, d]));
  const teamColor = new Map(teams.map((t) => [t.constructor_id, t.color]));
  return {
    driver: (c) => (c ? byCode.get(c) : undefined),
    color: (c) => {
      const d = c ? byCode.get(c) : undefined;
      return (d?.constructor_id && teamColor.get(d.constructor_id)) || '#888888';
    },
  };
}

/** Kod kierowcy z paskiem w kolorze zespołu. `hit` – podświetlenie trafienia. */
export function DriverChip({
  code,
  lookup,
  hit,
  size = 'md',
}: {
  code: string | null | undefined;
  lookup: DriverLookup;
  hit?: boolean;
  size?: 'sm' | 'md';
}) {
  if (!code) return <span className="muted">—</span>;
  const d = lookup.driver(code);
  return (
    <span
      title={d ? `${d.given_name} ${d.family_name}` : code}
      className={`inline-flex items-center gap-1.5 rounded-md font-mono font-semibold ${size === 'sm' ? 'text-sm' : ''} ${
        hit ? 'bg-emerald-100 px-1 text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-100' : ''
      }`}
    >
      <span className="inline-block h-4 w-1 rounded-full" style={{ backgroundColor: lookup.color(code) }} />
      {code}
    </span>
  );
}
