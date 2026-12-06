import { describe, expect, it } from 'vitest';
import fixture from '../../tests/fixtures/season2026.json';
import { computeStandings, type PredictionInput, type RoundInput } from './index';

// Zanonimizowane dane z arkusza 2026 (kolejność graczy jak w kolumnach D, E, F).
describe('Sezon 2026 – test zbiorczy', () => {
  const standings = computeStandings(
    fixture.rounds as RoundInput[],
    fixture.predictions as PredictionInput[],
    fixture.players,
  );
  const total = Object.fromEntries(standings.map((s) => [s.playerId, s.total]));

  it('sumy sezonu: kolumna D 42, E 35, F 64', () => {
    expect(total).toEqual({ gracz1: 42, gracz2: 35, gracz3: 64 });
  });

  it('wykres skumulowany kończy się na sumie i pomija rundy bez wyników', () => {
    for (const s of standings) {
      expect(s.cumulative.at(-1)?.total).toBe(s.total);
      expect(s.cumulative).toHaveLength(18);
    }
  });

  it('statystyki: „dziesiątki” i trafieni zwycięzcy', () => {
    const f = standings.find((s) => s.playerId === 'gracz3')!;
    expect(f.tens).toBe(1);
  });
});
