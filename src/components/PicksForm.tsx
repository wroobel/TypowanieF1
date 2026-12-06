import { useEffect, useMemo, useState } from 'react';
import type { Driver, Team } from '../lib/types';
import { makeLookup } from './Driver';

/**
 * Wybór kierowców: sloty (P1/P2/P3 albo „Zwycięzca sprintu”) + siatka kierowców.
 * Dotknięcie kierowcy wpisuje go do aktywnego slotu i przechodzi do następnego pustego.
 * Kierowca wybrany w innym slocie jest zablokowany (ten sam kierowca nie może być dwa razy).
 */
export function PicksForm({
  slots,
  initial,
  drivers,
  teams,
  disabled,
  saving,
  onSave,
  onDelete,
  saveLabel = 'Zapisz typ',
}: {
  slots: string[];
  initial: (string | null)[] | null;
  drivers: Driver[];
  teams: Team[];
  disabled?: boolean;
  saving?: boolean;
  onSave: (picks: string[]) => void;
  onDelete?: () => void;
  saveLabel?: string;
}) {
  const empty = () => slots.map(() => null as string | null);
  const [picks, setPicks] = useState<(string | null)[]>(initial ?? empty());
  const [active, setActive] = useState(0);
  const [showReserve, setShowReserve] = useState(false);
  const lookup = useMemo(() => makeLookup(drivers, teams), [drivers, teams]);

  const initialKey = (initial ?? []).join(',');
  useEffect(() => {
    setPicks(initial ?? empty());
    setActive(0);
  }, [initialKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const teamOrder = new Map(teams.map((t, i) => [t.constructor_id, i]));
  const visible = drivers
    .filter((d) => d.active || showReserve || picks.includes(d.code))
    .sort(
      (a, b) =>
        (teamOrder.get(a.constructor_id ?? '') ?? 99) - (teamOrder.get(b.constructor_id ?? '') ?? 99) ||
        a.family_name.localeCompare(b.family_name),
    );
  const hasReserve = drivers.some((d) => !d.active);

  const choose = (code: string) => {
    const next = [...picks];
    next[active] = next[active] === code ? null : code;
    setPicks(next);
    const nextEmpty = next.findIndex((p, i) => !p && i !== active);
    if (next[active] && nextEmpty >= 0) setActive(nextEmpty);
  };

  const complete = picks.every(Boolean);
  const changed = picks.join(',') !== (initial ?? empty()).join(',');

  return (
    <div className="space-y-3">
      <div className={`grid gap-2 ${slots.length === 3 ? 'grid-cols-3' : 'grid-cols-1'}`}>
        {slots.map((label, i) => (
          <button
            key={label}
            type="button"
            disabled={disabled}
            onClick={() => setActive(i)}
            className={`flex min-h-16 flex-col items-center justify-center rounded-xl border-2 px-2 py-1 ${
              active === i && !disabled ? 'border-f1' : 'border-zinc-200 dark:border-zinc-700'
            } bg-white dark:bg-zinc-900`}
          >
            <span className="text-xs font-medium text-zinc-500">{label}</span>
            {picks[i] ? (
              <span className="flex items-center gap-1.5 font-mono text-lg font-bold">
                <span className="inline-block h-5 w-1 rounded-full" style={{ backgroundColor: lookup.color(picks[i]) }} />
                {picks[i]}
              </span>
            ) : (
              <span className="text-lg text-zinc-400">—</span>
            )}
          </button>
        ))}
      </div>

      {!disabled && (
        <>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {visible.map((d) => {
              const usedElsewhere = picks.some((p, i) => p === d.code && i !== active);
              const selectedHere = picks[active] === d.code;
              return (
                <button
                  key={d.code}
                  type="button"
                  disabled={usedElsewhere}
                  onClick={() => choose(d.code)}
                  aria-pressed={selectedHere}
                  className={`flex min-h-14 items-center gap-2 rounded-xl border px-2 text-left transition ${
                    selectedHere
                      ? 'border-f1 bg-red-50 dark:bg-red-950/40'
                      : 'border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900'
                  } disabled:opacity-30`}
                >
                  <span className="h-8 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: lookup.color(d.code) }} />
                  <span className="min-w-0">
                    <span className="block font-mono font-bold leading-tight">{d.code}</span>
                    <span className="block truncate text-xs text-zinc-500">{d.family_name}</span>
                  </span>
                </button>
              );
            })}
          </div>
          {hasReserve && (
            <label className="flex items-center gap-2 text-sm text-zinc-500">
              <input type="checkbox" checked={showReserve} onChange={(e) => setShowReserve(e.target.checked)} />
              pokaż kierowców rezerwowych
            </label>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              className="btn-primary flex-1"
              disabled={!complete || !changed || saving}
              onClick={() => onSave(picks as string[])}
            >
              {saving ? 'Zapisuję…' : saveLabel}
            </button>
            {onDelete && initial && (
              <button type="button" className="btn-secondary" disabled={saving} onClick={onDelete}>
                Usuń
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
