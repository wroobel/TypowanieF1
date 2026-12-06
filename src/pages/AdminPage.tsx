import { useState } from 'react';
import { PicksForm } from '../components/PicksForm';
import { ErrorBox, Loading, Section } from '../components/ui';
import {
  useCreateInvite,
  useDeleteInvite,
  useDeletePrediction,
  useDeleteResult,
  useInvites,
  useSavePlayer,
  useSavePrediction,
  useSaveResult,
  useSeasonData,
  useUpdateDriver,
  useUpdateSeason,
  useUpdateTeam,
  type SeasonData,
} from '../lib/data';
import { findResult, isOpen } from '../lib/rounds';
import { useSeason } from '../lib/season';
import { appUrl } from '../lib/supabase';
import { formatDateTime } from '../lib/time';
import type { EventKind, Round, Season } from '../lib/types';
import type { ScoringConfig } from '../scoring';

const REPO = (import.meta.env.VITE_GITHUB_REPO as string | undefined) ?? '';
const workflowUrl = (file: string) => `https://github.com/${REPO}/actions/workflows/${file}`;

const TABS = ['Wyniki', 'Typy za graczy', 'Gracze', 'Sezon'] as const;
type Tab = (typeof TABS)[number];

export function AdminPage() {
  const { year } = useSeason();
  const q = useSeasonData(year);
  const [tab, setTab] = useState<Tab>('Wyniki');
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return null;

  return (
    <div className="space-y-4">
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`btn shrink-0 ${tab === t ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900' : 'btn-secondary'}`}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === 'Wyniki' && <ResultsAdmin data={q.data} />}
      {tab === 'Typy za graczy' && <PredictionsAdmin data={q.data} />}
      {tab === 'Gracze' && <PlayersAdmin data={q.data} />}
      {tab === 'Sezon' && <SeasonAdmin data={q.data} />}
    </div>
  );
}

/* ------------------------------------------------------------------ wspólne */

function defaultRound(rounds: Round[]) {
  const now = Date.now();
  // ostatnia rozpoczęta runda albo pierwsza
  return [...rounds].reverse().find((r) => new Date(r.gp_locks_at).getTime() < now) ?? rounds[0];
}

function RoundEventPicker({
  rounds,
  roundId,
  event,
  onRound,
  onEvent,
}: {
  rounds: Round[];
  roundId: number;
  event: EventKind;
  onRound: (id: number) => void;
  onEvent: (e: EventKind) => void;
}) {
  const round = rounds.find((r) => r.id === roundId);
  return (
    <div className="grid grid-cols-[1fr_auto] gap-2">
      <select className="input" value={roundId} onChange={(e) => onRound(Number(e.target.value))}>
        {rounds.map((r) => (
          <option key={r.id} value={r.id}>
            {r.round}. {r.name}
          </option>
        ))}
      </select>
      <select className="input" value={event} onChange={(e) => onEvent(e.target.value as EventKind)}>
        <option value="gp">GP</option>
        {round?.has_sprint && <option value="sprint">Sprint</option>}
      </select>
    </div>
  );
}

/* ------------------------------------------------------------------ wyniki */

function ResultsAdmin({ data }: { data: SeasonData }) {
  const [roundId, setRoundId] = useState(defaultRound(data.rounds)?.id ?? 0);
  const [event, setEvent] = useState<EventKind>('gp');
  const save = useSaveResult();
  const del = useDeleteResult();
  const result = findResult(data.results, roundId, event);

  return (
    <div className="space-y-4">
      <Section title="Pobierz wyniki teraz">
        <p className="text-sm">
          Wyniki pobierają się automatycznie (sobota–poniedziałek, co 3 godziny). Żeby pobrać od razu: otwórz stronę workflow, kliknij
          <b> Run workflow</b> → <b>Run workflow</b>. Po ok. minucie odśwież tę stronę.
        </p>
        <a className="btn-primary w-full" href={workflowUrl('fetch-results.yml')} target="_blank" rel="noreferrer">
          Otwórz workflow „Pobierz wyniki” ↗
        </a>
        {!REPO && <p className="muted">Brak VITE_GITHUB_REPO – link nie zadziała w tej wersji.</p>}
      </Section>

      <Section title="Ręczna korekta wyniku">
        <p className="muted">Korekta ma pierwszeństwo przed API (np. kara po wyścigu). Usunięcie korekty – przy następnym pobraniu wynik wróci z API.</p>
        <RoundEventPicker
          rounds={data.rounds}
          roundId={roundId}
          event={event}
          onRound={(id) => {
            setRoundId(id);
            setEvent('gp');
          }}
          onEvent={setEvent}
        />
        <p className="text-sm">
          Obecnie:{' '}
          {result ? (
            <>
              <b>{[result.p1, result.p2, result.p3].filter(Boolean).join('-')}</b> ({result.source === 'manual' ? 'korekta ręczna' : 'z API'},{' '}
              {formatDateTime(result.updated_at)})
            </>
          ) : (
            'brak wyniku'
          )}
        </p>
        <PicksForm
          key={`${roundId}-${event}`}
          slots={event === 'gp' ? ['P1', 'P2', 'P3'] : ['Zwycięzca', 'P2', 'P3']}
          initial={result ? [result.p1, result.p2, result.p3].slice(0, event === 'gp' || result.p2 ? 3 : 1).concat(event === 'sprint' && !result.p2 ? [null, null] : []) : null}
          drivers={data.drivers}
          teams={data.teams}
          saving={save.isPending}
          saveLabel="Zapisz korektę"
          onSave={(p) => save.mutate({ round_id: roundId, event, p1: p[0], p2: p[1], p3: p[2] })}
        />
        {result?.source === 'manual' && (
          <button className="btn-secondary w-full" disabled={del.isPending} onClick={() => del.mutate({ round_id: roundId, event })}>
            Usuń korektę (wróć do wyniku z API)
          </button>
        )}
        <ErrorBox error={save.error ?? del.error} />
      </Section>
    </div>
  );
}

/* ------------------------------------------------------------------ typy za graczy */

function PredictionsAdmin({ data }: { data: SeasonData }) {
  const upcoming = data.rounds.find((r) => isOpen(r.gp_locks_at)) ?? defaultRound(data.rounds);
  const [roundId, setRoundId] = useState(upcoming?.id ?? 0);
  const [event, setEvent] = useState<EventKind>('gp');
  const [playerId, setPlayerId] = useState(data.players[0]?.id ?? '');
  const save = useSavePrediction();
  const del = useDeletePrediction();
  const pred = data.predictions.find((p) => p.round_id === roundId && p.event === event && p.player_id === playerId);
  const round = data.rounds.find((r) => r.id === roundId);

  return (
    <Section title="Typ za gracza">
      <p className="muted">Np. gdy ktoś przysłał typ SMS-em. Typ zostanie oznaczony jako wpisany przez admina. Działa także po zamknięciu typowania.</p>
      <RoundEventPicker rounds={data.rounds} roundId={roundId} event={event} onRound={(id) => { setRoundId(id); setEvent('gp'); }} onEvent={setEvent} />
      <div className="flex flex-wrap gap-2">
        {data.players.map((p) => {
          const has = data.predictions.some((x) => x.round_id === roundId && x.event === event && x.player_id === p.id);
          return (
            <button key={p.id} onClick={() => setPlayerId(p.id)} className={`btn ${playerId === p.id ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900' : 'btn-secondary'}`}>
              {p.display_name} {has ? '✓' : ''}
            </button>
          );
        })}
      </div>
      {round && (
        <p className="muted">
          Zamknięcie: {formatDateTime(event === 'gp' ? round.gp_locks_at : round.sprint_locks_at)}
          {pred && ` · ostatnia zmiana ${formatDateTime(pred.updated_at)} (${pred.origin === 'admin' ? 'admin' : pred.origin === 'import' ? 'import' : 'gracz'})`}
        </p>
      )}
      <PicksForm
        key={`${roundId}-${event}-${playerId}`}
        slots={event === 'gp' ? ['P1', 'P2', 'P3'] : ['Zwycięzca sprintu']}
        initial={pred ? (event === 'gp' ? [pred.p1, pred.p2, pred.p3] : [pred.p1]) : null}
        drivers={data.drivers}
        teams={data.teams}
        saving={save.isPending || del.isPending}
        onSave={(p) => save.mutate({ player_id: playerId, round_id: roundId, event, p1: p[0], p2: p[1] ?? null, p3: p[2] ?? null })}
        onDelete={() => del.mutate({ player_id: playerId, round_id: roundId, event })}
      />
      <ErrorBox error={save.error ?? del.error} />
    </Section>
  );
}

/* ------------------------------------------------------------------ gracze */

function PlayersAdmin({ data }: { data: SeasonData }) {
  const savePlayer = useSavePlayer();
  const invites = useInvites(true);
  const createInvite = useCreateInvite();
  const deleteInvite = useDeleteInvite();
  const [newName, setNewName] = useState('');
  const [copied, setCopied] = useState<string | null>(null);
  const link = (code: string) => `${appUrl()}#/zaproszenie/${code}`;
  const copy = async (code: string) => {
    const url = link(code);
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Typowanie F1 – zaproszenie', url });
        return;
      } catch {
        /* anulowano – kopiujemy */
      }
    }
    await navigator.clipboard.writeText(url);
    setCopied(code);
  };
  const activeInvites = (invites.data ?? []).filter((i) => !i.used_at && new Date(i.expires_at) > new Date());

  return (
    <div className="space-y-4">
      <Section title="Gracze">
        <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {data.players.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="flex-1 font-semibold">
                {p.display_name}
                <span className="muted ml-2 font-normal">{p.user_id ? 'konto połączone' : 'bez konta'}</span>
              </span>
              <select
                className="input w-auto"
                value={p.role}
                onChange={(e) => savePlayer.mutate({ id: p.id, role: e.target.value as 'admin' | 'player' })}
              >
                <option value="player">gracz</option>
                <option value="admin">admin</option>
              </select>
              {!p.user_id && (
                <button className="btn-secondary" onClick={() => createInvite.mutate(p.id, { onSuccess: (i) => copy(i.code) })}>
                  Zaproś
                </button>
              )}
            </li>
          ))}
        </ul>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (newName.trim()) savePlayer.mutate({ display_name: newName.trim() }, { onSuccess: () => setNewName('') });
          }}
        >
          <input className="input" placeholder="Imię nowego gracza" value={newName} onChange={(e) => setNewName(e.target.value)} />
          <button className="btn-secondary">Dodaj</button>
        </form>
        <ErrorBox error={savePlayer.error} />
      </Section>

      <Section title="Zaproszenia">
        <p className="muted">
          „Zaproś” przy graczu bez konta tworzy link do jego profilu (z historią typów). Zaproszenie ogólne – nowy gracz poda imię sam. Link
          jest jednorazowy i ważny 14 dni.
        </p>
        <button className="btn-primary w-full" onClick={() => createInvite.mutate(null, { onSuccess: (i) => copy(i.code) })}>
          Nowe zaproszenie ogólne
        </button>
        <ul className="space-y-2">
          {activeInvites.map((i) => (
            <li key={i.code} className="flex items-center gap-2 text-sm">
              <span className="flex-1 truncate">
                {data.players.find((p) => p.id === i.player_id)?.display_name ?? 'ogólne'} · do {formatDateTime(i.expires_at)}
              </span>
              <button className="btn-secondary" onClick={() => copy(i.code)}>
                {copied === i.code ? 'Skopiowano' : 'Kopiuj link'}
              </button>
              <button className="btn-secondary" onClick={() => deleteInvite.mutate(i.code)} aria-label="Usuń zaproszenie">
                ✕
              </button>
            </li>
          ))}
        </ul>
        <ErrorBox error={createInvite.error ?? invites.error} />
      </Section>
    </div>
  );
}

/* ------------------------------------------------------------------ sezon */

const GP_LABELS: [keyof ScoringConfig['gp'], string][] = [
  ['exactPodium', 'Podium w kolejności'],
  ['fullPodium', 'Całe podium, inna kolejność'],
  ['topTwoExact', 'Dwóch pierwszych (P1 i P2)'],
  ['topTwoSwapped', 'Dwóch pierwszych zamienionych'],
  ['winner', 'Zwycięzca (po kierowcach)'],
  ['onPodium', 'Inny kierowca na podium'],
];

function SeasonAdmin({ data }: { data: SeasonData }) {
  const update = useUpdateSeason();
  const updDriver = useUpdateDriver();
  const updTeam = useUpdateTeam();
  const [s, setS] = useState<Season>(data.season);
  const setGp = (k: keyof ScoringConfig['gp'], v: number) => setS({ ...s, scoring: { ...s.scoring, gp: { ...s.scoring.gp, [k]: v } } });
  const setSprint = (patch: Partial<ScoringConfig['sprint']>) => setS({ ...s, scoring: { ...s.scoring, sprint: { ...s.scoring.sprint, ...patch } } });
  const nextYear = Math.max(...[data.season.year]) + 1;

  return (
    <div className="space-y-4">
      <Section title={`Ustawienia sezonu ${s.year}`}>
        <div>
          <label className="label">Zamknięcie typów GP</label>
          <select className="input" value={s.gp_lock} onChange={(e) => setS({ ...s, gp_lock: e.target.value as Season['gp_lock'] })}>
            <option value="qualifying">start kwalifikacji</option>
            <option value="race">start wyścigu</option>
          </select>
        </div>
        <div>
          <label className="label">Zamknięcie typów sprintu</label>
          <select className="input" value={s.sprint_lock} onChange={(e) => setS({ ...s, sprint_lock: e.target.value as Season['sprint_lock'] })}>
            <option value="sprint_qualifying">start kwalifikacji sprintu</option>
            <option value="sprint">start sprintu</option>
          </select>
        </div>
        <h3 className="font-semibold">Punkty – Grand Prix</h3>
        <div className="grid grid-cols-[1fr_5rem] items-center gap-2">
          {GP_LABELS.map(([k, label]) => (
            <label key={k} className="contents">
              <span className="text-sm">{label}</span>
              <input className="input text-center" type="number" min={0} value={s.scoring.gp[k]} onChange={(e) => setGp(k, Number(e.target.value))} />
            </label>
          ))}
        </div>
        <h3 className="font-semibold">Punkty – sprint</h3>
        <div className="grid grid-cols-[1fr_5rem] items-center gap-2">
          <span className="text-sm">Zwycięzca sprintu</span>
          <input className="input text-center" type="number" min={0} value={s.scoring.sprint.winner} onChange={(e) => setSprint({ winner: Number(e.target.value) })} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={s.scoring.sprint.podiumEnabled} onChange={(e) => setSprint({ podiumEnabled: e.target.checked })} />
            Kierowca na podium sprintu (opcja)
          </label>
          <input
            className="input text-center"
            type="number"
            min={0}
            disabled={!s.scoring.sprint.podiumEnabled}
            value={s.scoring.sprint.onPodium}
            onChange={(e) => setSprint({ onPodium: Number(e.target.value) })}
          />
        </div>
        <button className="btn-primary w-full" disabled={update.isPending} onClick={() => update.mutate(s)}>
          Zapisz ustawienia
        </button>
        {update.isSuccess && <p className="text-sm text-emerald-600">Zapisano. Ranking przeliczy się automatycznie.</p>}
        <ErrorBox error={update.error} />
      </Section>

      <Section title="Kierowcy">
        <p className="muted">Nieaktywni (rezerwowi) są domyślnie ukryci w formularzu typu.</p>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {data.drivers.map((d) => (
            <li key={d.code}>
              <label className="flex min-h-11 items-center gap-2 rounded-xl border border-zinc-200 px-2 dark:border-zinc-800">
                <input type="checkbox" checked={d.active} onChange={(e) => updDriver.mutate({ season: d.season, code: d.code, active: e.target.checked })} />
                <span className="font-mono font-bold">{d.code}</span>
                <span className="truncate text-sm text-zinc-500">{d.family_name}</span>
              </label>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Kolory zespołów">
        <ul className="grid grid-cols-2 gap-2">
          {data.teams.map((t) => (
            <li key={t.constructor_id} className="flex items-center gap-2">
              <input
                type="color"
                className="h-10 w-12 rounded"
                defaultValue={t.color}
                onBlur={(e) => e.target.value !== t.color && updTeam.mutate({ season: t.season, constructor_id: t.constructor_id, color: e.target.value })}
              />
              <span className="text-sm">{t.name}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Nowy sezon">
        <p className="text-sm">
          Gdy API ma już kalendarz (np. {nextYear}): otwórz workflow <b>Dodaj / odśwież sezon</b>, kliknij <b>Run workflow</b>, wpisz rok i uruchom.
          Workflow pobierze kalendarz z godzinami sesji, zespoły i kierowców, a zasady punktacji skopiuje z poprzedniego sezonu. Ten sam workflow
          odświeża godziny sesji po zmianach w kalendarzu.
        </p>
        <a className="btn-secondary w-full" href={workflowUrl('sync-season.yml')} target="_blank" rel="noreferrer">
          Otwórz workflow „Dodaj / odśwież sezon” ↗
        </a>
      </Section>
    </div>
  );
}
