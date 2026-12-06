import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { DriverChip, makeLookup, type DriverLookup } from '../components/Driver';
import { ErrorBox, Loading, StatusBadge } from '../components/ui';
import { useAuth } from '../lib/auth';
import { useSeasonData } from '../lib/data';
import { findResult, isOpen, roundStatus, scoreRoundForPlayer } from '../lib/rounds';
import { useSeason } from '../lib/season';
import { formatCountdown, formatDate } from '../lib/time';

export const shortName = (name: string) => name.replace(/ Grand Prix/g, ' GP');

/** Lista weekendów sezonu – kompaktowe karty: nazwa | wynik + mój typ | punkty. */
export function RoundsPage() {
  const { year } = useSeason();
  const { me } = useAuth();
  const q = useSeasonData(year);
  const now = new Date();
  const nextOpen = q.data?.rounds.find((r) => isOpen(r.sprint_locks_at, now) || isOpen(r.gp_locks_at, now));

  // Po wejściu przewiń do najbliższej otwartej rundy.
  useEffect(() => {
    if (nextOpen) document.getElementById(`runda-${nextOpen.id}`)?.scrollIntoView({ block: 'center' });
  }, [nextOpen?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return null;
  const { rounds, results, predictions, season } = q.data;
  const lookup = makeLookup(q.data.drivers, q.data.teams);
  if (rounds.length === 0) return <p className="muted card">Brak rund w sezonie {year}.</p>;

  return (
    <div className="space-y-1.5">
      {rounds.map((r) => {
        const status = roundStatus(r, results, now);
        const mine = me ? scoreRoundForPlayer(r, results, predictions, me.id, season.scoring) : null;
        const gpResult = findResult(results, r.id, 'gp');
        const podium = gpResult ? [gpResult.p1, gpResult.p2, gpResult.p3] : null;
        const myPicks = mine?.gpPred ? [mine.gpPred.p1, mine.gpPred.p2, mine.gpPred.p3] : null;
        const points = status === 'rozliczone' ? (mine?.gp?.points ?? 0) + (mine?.sprint?.points ?? 0) : null;
        const gpOpen = isOpen(r.gp_locks_at, now);
        const sprintOpen = r.has_sprint && isOpen(r.sprint_locks_at, now);
        const firstLock = sprintOpen ? r.sprint_locks_at : r.gp_locks_at;
        const missing = (gpOpen && !mine?.gpPred) || (sprintOpen && !mine?.spPred);
        const highlight = nextOpen?.id === r.id;

        return (
          <Link
            key={r.id}
            id={`runda-${r.id}`}
            to={`/runda/${r.id}`}
            className={`grid grid-cols-[1.4rem_minmax(0,1fr)_auto_auto] items-center gap-x-2 rounded-2xl border bg-white px-2.5 py-2 transition active:scale-[0.99] dark:bg-zinc-900 ${
              highlight ? 'border-f1 ring-1 ring-f1' : 'border-zinc-200 dark:border-zinc-800'
            }`}
          >
            <span className="text-center text-sm font-extrabold text-zinc-400">{r.round}</span>

            <span className="min-w-0">
              <span className="flex items-center gap-1">
                <span className="truncate text-[15px] font-bold">{shortName(r.name)}</span>
                {r.has_sprint && (
                  <span className="shrink-0 rounded bg-zinc-200 px-1 text-[10px] font-bold text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300">
                    S
                  </span>
                )}
              </span>
              <span className="flex items-center gap-1.5 text-xs text-zinc-500">
                {formatDate(r.race_start)}
                {status !== 'rozliczone' && <StatusBadge status={status} />}
              </span>
            </span>

            {podium || myPicks ? (
              <span className="flex flex-col items-end gap-0.5 whitespace-nowrap">
                <Line label="wynik" picks={podium} lookup={lookup} manual={gpResult?.source === 'manual'} />
                <Line label="typ" picks={myPicks} podium={podium} lookup={lookup} empty="brak typu" />
              </span>
            ) : (
              <span />
            )}

            <span className="min-w-9 text-right">
              {points !== null && (
                <>
                  <span className="block text-lg font-extrabold leading-tight">{points}</span>
                  <span className="block text-[10px] text-zinc-500">pkt</span>
                </>
              )}
            </span>

            {status === 'otwarte' && (
              <span className={`col-span-3 col-start-2 mt-1 text-xs font-semibold ${missing ? 'text-f1' : 'text-zinc-500'}`}>
                Zamknięcie {sprintOpen ? 'typu sprintu' : 'typów'} {formatCountdown(firstLock, now)}
                {missing ? ' – dotknij, żeby wytypować' : ' – typ zapisany ✓'}
              </span>
            )}
          </Link>
        );
      })}
    </div>
  );
}

function Line({
  label,
  picks,
  podium,
  lookup,
  manual,
  empty = '—',
}: {
  label: string;
  picks: (string | null)[] | null;
  podium?: (string | null)[] | null;
  lookup: DriverLookup;
  manual?: boolean;
  empty?: string;
}) {
  return (
    <span className="flex items-center gap-0.5">
      <span className="mr-0.5 text-[9px] font-semibold uppercase text-zinc-400">{label}</span>
      {picks ? (
        picks.map((c, i) => <DriverChip key={i} code={c} lookup={lookup} size="xs" hit={!!podium && podium.includes(c)} />)
      ) : (
        <span className="text-xs text-zinc-500">{empty}</span>
      )}
      {manual && (
        <span className="text-xs text-zinc-400" title="Wynik poprawiony ręcznie">
          ✎
        </span>
      )}
    </span>
  );
}
