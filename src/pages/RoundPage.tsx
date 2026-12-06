import { Link, useParams } from 'react-router-dom';
import { DriverChip, makeLookup, type DriverLookup } from '../components/Driver';
import { PicksForm } from '../components/PicksForm';
import { ErrorBox, Loading, Section, StatusBadge } from '../components/ui';
import { useAuth } from '../lib/auth';
import { useDeletePrediction, usePredictionStatus, useSavePrediction, useSeasonData, type SeasonData } from '../lib/data';
import { findResult, isOpen, roundStatus, scoreRoundForPlayer } from '../lib/rounds';
import { formatCountdown, formatDateTime } from '../lib/time';
import type { EventKind, Player, Round } from '../lib/types';

/** Ekran rundy: mój typ (formularz), faktyczne podium, typy wszystkich z punktami i uzasadnieniem. */
export function RoundPage({ year }: { year: number | undefined }) {
  const { id } = useParams();
  const q = useSeasonData(year);
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorBox error={q.error} />;
  const round = q.data?.rounds.find((r) => r.id === Number(id));
  if (!q.data || !round) return <p className="card muted">Nie znaleziono rundy.</p>;
  return <RoundView data={q.data} round={round} />;
}

function RoundView({ data, round }: { data: SeasonData; round: Round }) {
  const { me } = useAuth();
  const now = new Date();
  const lookup = makeLookup(data.drivers, data.teams);
  const status = roundStatus(round, data.results, now);

  return (
    <div className="space-y-4">
      <div>
        <Link to="/" className="muted">
          ← Rundy
        </Link>
        <div className="mt-1 flex items-start justify-between gap-2">
          <div>
            <div className="muted">
              Runda {round.round}
              {round.locality ? ` · ${round.locality}` : ''}
            </div>
            <h1 className="text-2xl font-bold">{round.name}</h1>
          </div>
          <StatusBadge status={status} />
        </div>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 text-sm">
          {round.has_sprint && (
            <>
              <dt className="muted">Kwal. sprintu</dt>
              <dd>{formatDateTime(round.sprint_quali_start)}</dd>
              <dt className="muted">Sprint</dt>
              <dd>{formatDateTime(round.sprint_start)}</dd>
            </>
          )}
          <dt className="muted">Kwalifikacje</dt>
          <dd>{formatDateTime(round.quali_start)}</dd>
          <dt className="muted">Wyścig</dt>
          <dd>{formatDateTime(round.race_start)}</dd>
        </dl>
        <p className="muted mt-1">Godziny w czasie polskim.</p>
      </div>

      {round.has_sprint && <EventSection data={data} round={round} event="sprint" me={me} lookup={lookup} />}
      <EventSection data={data} round={round} event="gp" me={me} lookup={lookup} />
    </div>
  );
}

function EventSection({
  data,
  round,
  event,
  me,
  lookup,
}: {
  data: SeasonData;
  round: Round;
  event: EventKind;
  me: Player | null;
  lookup: DriverLookup;
}) {
  const save = useSavePrediction();
  const del = useDeletePrediction();
  const status = usePredictionStatus(round.id);
  const locksAt = event === 'gp' ? round.gp_locks_at : round.sprint_locks_at;
  const open = isOpen(locksAt);
  const result = findResult(data.results, round.id, event);
  const podium = result ? [result.p1, result.p2, result.p3] : null;
  const myPred = me && data.predictions.find((p) => p.round_id === round.id && p.player_id === me.id && p.event === event);
  const title = event === 'gp' ? 'Grand Prix – podium' : 'Sprint – zwycięzca';
  const slots = event === 'gp' ? ['P1', 'P2', 'P3'] : ['Zwycięzca sprintu'];
  const typed = new Set((status.data ?? []).filter((s) => s.event === event).map((s) => s.player_id));

  return (
    <Section
      title={title}
      right={
        <span className="muted text-right">
          {open ? `zamknięcie ${formatCountdown(locksAt)}` : 'typy zamknięte'}
        </span>
      }
    >
      {podium && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-zinc-100 p-3 dark:bg-zinc-800">
          <span className="text-sm font-semibold">Wynik{result?.source === 'manual' ? ' (korekta)' : ''}:</span>
          {(event === 'gp' ? podium : podium.slice(0, 1)).map((c, i) => (
            <span key={i} className="flex items-center gap-1">
              <span className="muted">{event === 'gp' ? `P${i + 1}` : ''}</span>
              <DriverChip code={c} lookup={lookup} />
            </span>
          ))}
        </div>
      )}

      {me && open && (
        <div>
          <h3 className="mb-2 font-semibold">Mój typ</h3>
          <PicksForm
            slots={slots}
            initial={myPred ? (event === 'gp' ? [myPred.p1, myPred.p2, myPred.p3] : [myPred.p1]) : null}
            drivers={data.drivers}
            teams={data.teams}
            saving={save.isPending || del.isPending}
            onSave={(p) =>
              save.mutate({ player_id: me.id, round_id: round.id, event, p1: p[0], p2: p[1] ?? null, p3: p[2] ?? null })
            }
            onDelete={() => del.mutate({ player_id: me.id, round_id: round.id, event })}
          />
          {save.isSuccess && !save.isPending && <p className="mt-2 text-sm text-emerald-600">Zapisano.</p>}
          <ErrorBox error={save.error ?? del.error} />
        </div>
      )}

      <PredictionsTable data={data} round={round} event={event} me={me} lookup={lookup} open={open} typed={typed} podium={podium} />
    </Section>
  );
}

function PredictionsTable({
  data,
  round,
  event,
  me,
  lookup,
  open,
  typed,
  podium,
}: {
  data: SeasonData;
  round: Round;
  event: EventKind;
  me: Player | null;
  lookup: DriverLookup;
  open: boolean;
  typed: Set<string>;
  podium: (string | null)[] | null;
}) {
  const rows = data.players.map((p) => {
    const s = scoreRoundForPlayer(round, data.results, data.predictions, p.id, data.season.scoring);
    return { player: p, pred: event === 'gp' ? s.gpPred : s.spPred, score: event === 'gp' ? s.gp : s.sprint };
  });
  rows.sort((a, b) => (b.score?.points ?? -1) - (a.score?.points ?? -1) || a.player.display_name.localeCompare(b.player.display_name));

  return (
    <div>
      {open && (
        <p className="muted mb-2">
          {me?.role === 'admin'
            ? 'Jako admin widzisz typy wszystkich już teraz; pozostali gracze zobaczą je po zamknięciu typowania.'
            : 'Typy innych graczy będą widoczne po zamknięciu typowania.'}
        </p>
      )}
      <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
        {rows.map(({ player, pred, score }) => {
          const picks = pred ? (event === 'gp' ? [pred.p1, pred.p2, pred.p3] : [pred.p1]) : null;
          return (
            <li key={player.id} className="py-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-semibold">
                  {player.display_name}
                  {player.id === me?.id && <span className="muted font-normal"> (ja)</span>}
                  {pred?.origin === 'admin' && (
                    <span className="ml-1 text-xs font-normal text-zinc-400" title="Typ wpisany przez admina">
                      wpisany przez admina
                    </span>
                  )}
                </span>
                {score && <span className="text-lg font-bold">{score.points} pkt</span>}
              </div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {picks ? (
                    picks.map((c, i) => (
                      <DriverChip
                        key={i}
                        code={c}
                        lookup={lookup}
                        size="sm"
                        hit={!!podium && (event === 'gp' ? podium.includes(c) : podium[0] === c)}
                      />
                    ))
                  ) : typed.has(player.id) ? (
                    <span className="muted">✓ wytypowane</span>
                  ) : (
                    <span className="muted">{open ? 'jeszcze nie typował(a)' : 'brak typu'}</span>
                  )}
                </div>
                {score && <span className="text-right text-xs text-zinc-500">{score.explanation}</span>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
