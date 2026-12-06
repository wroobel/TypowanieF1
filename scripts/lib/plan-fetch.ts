/** Wybór rund, dla których warto pobrać wyniki z API. Czysta funkcja – testowana w Vitest. */

export interface RoundState {
  id: number;
  round: number;
  name: string;
  race_start: string;
  sprint_start: string | null;
  results: { event: 'gp' | 'sprint'; source: 'api' | 'manual'; updated_at: string }[];
}

export interface FetchTask {
  roundId: number;
  round: number;
  name: string;
  event: 'gp' | 'sprint';
  reason: 'brak wyniku' | 'odświeżenie';
}

export const PLAN_DEFAULTS = {
  /** Ile po starcie wyścigu szukać wyniku (wyścig trwa ok. 2 h). */
  gpAfterMs: 2.5 * 3600_000,
  sprintAfterMs: 1.25 * 3600_000,
  /** Przez ile po wyścigu odświeżać wynik z API (kary po wyścigu). */
  refreshForMs: 3 * 24 * 3600_000,
};

export function planFetch(rounds: RoundState[], now: Date, opts = PLAN_DEFAULTS): FetchTask[] {
  const tasks: FetchTask[] = [];
  const t = now.getTime();
  for (const r of rounds) {
    const events: ['gp' | 'sprint', string | null, number][] = [
      ['sprint', r.sprint_start, opts.sprintAfterMs],
      ['gp', r.race_start, opts.gpAfterMs],
    ];
    for (const [event, start, after] of events) {
      if (!start) continue;
      const s = new Date(start).getTime();
      if (t < s + after) continue;
      const existing = r.results.find((x) => x.event === event);
      if (!existing) {
        tasks.push({ roundId: r.id, round: r.round, name: r.name, event, reason: 'brak wyniku' });
      } else if (existing.source === 'api' && t < s + opts.refreshForMs) {
        tasks.push({ roundId: r.id, round: r.round, name: r.name, event, reason: 'odświeżenie' });
      }
    }
  }
  return tasks;
}
