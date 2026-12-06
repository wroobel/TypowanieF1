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
  size?: 'xs' | 'sm' | 'md';
}) {
  if (!code) return <span className="muted">—</span>;
  const d = lookup.driver(code);
  return (
    <span
      title={d ? `${d.given_name} ${d.family_name}` : code}
      className={`inline-flex items-center rounded-md font-mono font-semibold ${
        size === 'xs' ? 'gap-0.5 text-xs' : size === 'sm' ? 'gap-1.5 text-sm' : 'gap-1.5'
      } ${hit ? `bg-emerald-100 text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-100 ${size === 'xs' ? 'px-0.5' : 'px-1'}` : ''}`}
    >
      <span
        className={`inline-block rounded-full ${size === 'xs' ? 'h-3 w-0.5' : 'h-4 w-1'}`}
        style={{ backgroundColor: lookup.color(code) }}
      />
      {code}
    </span>
  );
}
