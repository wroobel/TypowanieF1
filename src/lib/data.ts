import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DEFAULT_SCORING } from '../scoring';
import { supabase } from './supabase';
import type { Driver, EventKind, Invite, Player, Prediction, Result, Round, Season, Team } from './types';

function ok<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

/* ------------------------------------------------------------ odczyt */

export function useSeasons() {
  return useQuery({
    queryKey: ['seasons'],
    queryFn: async () => ok(await supabase.from('seasons').select('*').order('year', { ascending: false })) as Season[],
  });
}

export interface SeasonData {
  season: Season;
  rounds: Round[];
  results: Result[];
  drivers: Driver[];
  teams: Team[];
  predictions: Prediction[];
  players: Player[];
}

/** Cały sezon naraz: danych jest mało (kilku graczy, ~25 rund). */
export function useSeasonData(year: number | undefined) {
  return useQuery({
    queryKey: ['season', year],
    enabled: !!year,
    queryFn: async (): Promise<SeasonData> => {
      const [season, rounds, drivers, teams, players] = await Promise.all([
        supabase.from('seasons').select('*').eq('year', year!).single(),
        supabase.from('rounds_view').select('*').eq('season', year!).order('round'),
        supabase.from('drivers').select('*').eq('season', year!).order('code'),
        supabase.from('teams').select('*').eq('season', year!).order('name'),
        supabase.from('players').select('*').order('display_name'),
      ]);
      const roundRows = ok(rounds) as Round[];
      const ids = roundRows.map((r) => r.id);
      const [results, predictions] = ids.length
        ? await Promise.all([
            supabase.from('results').select('*').in('round_id', ids),
            // RLS zwraca tylko typy, które wolno zobaczyć (swoje, admin wszystkie, cudze po zamknięciu)
            supabase.from('predictions').select('*').in('round_id', ids),
          ])
        : [{ data: [], error: null }, { data: [], error: null }];
      const s = ok(season) as Season;
      return {
        season: { ...s, scoring: { ...DEFAULT_SCORING, ...s.scoring } },
        rounds: roundRows,
        results: ok(results) as Result[],
        drivers: ok(drivers) as Driver[],
        teams: ok(teams) as Team[],
        predictions: ok(predictions) as Prediction[],
        players: ok(players) as Player[],
      };
    },
  });
}

/** Kto już wytypował rundę (bez treści typów) – działa także przed zamknięciem. */
export function usePredictionStatus(roundId: number | undefined) {
  return useQuery({
    queryKey: ['prediction-status', roundId],
    enabled: !!roundId,
    queryFn: async () =>
      ok(await supabase.rpc('prediction_status', { p_round_id: roundId })) as { player_id: string; event: EventKind }[],
  });
}

export function useInvites(enabled: boolean) {
  return useQuery({
    queryKey: ['invites'],
    enabled,
    queryFn: async () => ok(await supabase.from('invites').select('*').order('created_at', { ascending: false })) as Invite[],
  });
}

/* ------------------------------------------------------------ zapis */

function useInvalidate() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries();
}

export interface PredictionInput {
  player_id: string;
  round_id: number;
  event: EventKind;
  p1: string;
  p2: string | null;
  p3: string | null;
}

export function useSavePrediction() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (p: PredictionInput) =>
      ok(await supabase.from('predictions').upsert(p, { onConflict: 'player_id,round_id,event' })),
    onSuccess: invalidate,
  });
}

export function useDeletePrediction() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (p: { player_id: string; round_id: number; event: EventKind }) =>
      ok(await supabase.from('predictions').delete().match(p)),
    onSuccess: invalidate,
  });
}

export function useSaveResult() {
  const invalidate = useInvalidate();
  return useMutation({
    // trigger w bazie oznacza wpis admina jako source = 'manual'
    mutationFn: async (r: { round_id: number; event: EventKind; p1: string; p2: string | null; p3: string | null }) =>
      ok(await supabase.from('results').upsert({ ...r, source: 'manual' }, { onConflict: 'round_id,event' })),
    onSuccess: invalidate,
  });
}

export function useDeleteResult() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (r: { round_id: number; event: EventKind }) => ok(await supabase.from('results').delete().match(r)),
    onSuccess: invalidate,
  });
}

export function useUpdateSeason() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ year, ...patch }: Partial<Season> & { year: number }) =>
      ok(await supabase.from('seasons').update(patch).eq('year', year)),
    onSuccess: invalidate,
  });
}

export function useUpdateDriver() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ season, code, ...patch }: Partial<Driver> & { season: number; code: string }) =>
      ok(await supabase.from('drivers').update(patch).eq('season', season).eq('code', code)),
    onSuccess: invalidate,
  });
}

export function useUpdateTeam() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ season, constructor_id, color }: { season: number; constructor_id: string; color: string }) =>
      ok(await supabase.from('teams').update({ color }).eq('season', season).eq('constructor_id', constructor_id)),
    onSuccess: invalidate,
  });
}

export function useSavePlayer() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (p: { id?: string; display_name?: string; role?: Player['role'] }) =>
      p.id
        ? ok(await supabase.from('players').update(p).eq('id', p.id))
        : ok(await supabase.from('players').insert({ display_name: p.display_name, role: p.role ?? 'player' })),
    onSuccess: invalidate,
  });
}

export function useCreateInvite() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (playerId: string | null) =>
      ok(await supabase.from('invites').insert({ player_id: playerId }).select('*').single()) as Invite,
    onSuccess: invalidate,
  });
}

export function useDeleteInvite() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (code: string) => ok(await supabase.from('invites').delete().eq('code', code)),
    onSuccess: invalidate,
  });
}
