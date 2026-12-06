import { Link } from 'react-router-dom';
import { DriverChip, makeLookup } from '../components/Driver';
import { ErrorBox, Loading, StatusBadge } from '../components/ui';
import { useAuth } from '../lib/auth';
import { useSeasonData } from '../lib/data';
import { findResult, isOpen, roundStatus, scoreRoundForPlayer } from '../lib/rounds';
import { useSeason } from '../lib/season';
import { formatCountdown, formatDate, formatDateTime } from '../lib/time';

/** Lista weekendów sezonu ze statusem, moim typem i punktami. */
export function RoundsPage() {
  const { year } = useSeason();
  const { me } = useAuth();
  const q = useSeasonData(year);
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return null;
  const { rounds, results, predictions, season } = q.data;
  const lookup = makeLookup(q.data.drivers, q.data.teams);
  const now = new Date();
  const nextOpen = rounds.find((r) => isOpen(r.sprint_locks_at, now) || isOpen(r.gp_locks_at, now));

  if (rounds.length === 0) return <p className="muted card">Brak rund w sezonie {year}.</p>;

  return (
    <div className="space-y-3">
      {rounds.map((r) => {
        const status = roundStatus(r, results, now);
        const mine = me ? scoreRoundForPlayer(r, results, predictions, me.id, season.scoring) : null;
        const gpResult = findResult(results, r.id, 'gp');
        const myPoints = (mine?.gp?.points ?? 0) + (mine?.sprint?.points ?? 0);
        const needsPick =
          status === 'otwarte' &&
          ((isOpen(r.gp_locks_at, now) && !mine?.gpPred) || (r.has_sprint && isOpen(r.sprint_locks_at, now) && !mine?.spPred));
        return (
          <Link
            key={r.id}
            to={`/runda/${r.id}`}
            id={nextOpen?.id === r.id ? 'nastepna' : undefined}
            className={`card block transition active:scale-[0.99] ${nextOpen?.id === r.id ? 'ring-2 ring-f1' : ''}`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="muted">
                  Runda {r.round} · {formatDate(r.race_start)}
                  {r.has_sprint && <span className="ml-1 rounded bg-zinc-200 px-1 text-xs font-bold dark:bg-zinc-700">SPRINT</span>}
                </div>
                <div className="truncate text-lg font-bold">{r.name}</div>
              </div>
              <StatusBadge status={status} />
            </div>

            {status === 'otwarte' && (
              <div className="mt-2 text-sm">
                {r.has_sprint && isOpen(r.sprint_locks_at, now) && (
                  <div>
                    Sprint: zamknięcie {formatDateTime(r.sprint_locks_at)} ({formatCountdown(r.sprint_locks_at, now)})
                  </div>
                )}
                <div>
                  GP: zamknięcie {formatDateTime(r.gp_locks_at)} ({formatCountdown(r.gp_locks_at, now)})
                </div>
                {needsPick && <div className="mt-1 font-semibold text-f1">Nie masz jeszcze typu – dotknij, żeby wytypować</div>}
              </div>
            )}

            {(mine?.gpPred || gpResult) && (
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                {gpResult && (
                  <span className="flex items-center gap-1.5">
                    <span className="muted">Podium</span>
                    {[gpResult.p1, gpResult.p2, gpResult.p3].map((c) => (
                      <DriverChip key={c} code={c} lookup={lookup} size="sm" />
                    ))}
                  </span>
                )}
                {mine?.gpPred && (
                  <span className="flex items-center gap-1.5">
                    <span className="muted">Mój typ</span>
                    {[mine.gpPred.p1, mine.gpPred.p2, mine.gpPred.p3].map((c) => (
                      <DriverChip key={c} code={c} lookup={lookup} size="sm" />
                    ))}
                  </span>
                )}
                {status === 'rozliczone' && <span className="ml-auto text-base font-bold">{myPoints} pkt</span>}
              </div>
            )}
          </Link>
        );
      })}
    </div>
  );
}
