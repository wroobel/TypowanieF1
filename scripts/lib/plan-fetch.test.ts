import { describe, expect, it } from 'vitest';
import { planFetch, type RoundState } from './plan-fetch';

const now = new Date('2026-12-06T18:00:00Z');
const r = (over: Partial<RoundState>): RoundState => ({
  id: 1,
  round: 1,
  name: 'GP',
  race_start: '2026-12-06T13:00:00Z',
  sprint_start: null,
  results: [],
  ...over,
});

describe('planFetch', () => {
  it('zakończony wyścig bez wyniku → pobierz', () => {
    expect(planFetch([r({})], now)).toEqual([{ roundId: 1, round: 1, name: 'GP', event: 'gp', reason: 'brak wyniku' }]);
  });
  it('wyścig jeszcze trwa → pomiń', () => {
    expect(planFetch([r({ race_start: '2026-12-06T16:00:00Z' })], now)).toEqual([]);
  });
  it('przyszła runda → pomiń', () => {
    expect(planFetch([r({ race_start: '2026-12-20T13:00:00Z' })], now)).toEqual([]);
  });
  it('świeży wynik z API → odśwież (kary po wyścigu)', () => {
    const t = planFetch([r({ results: [{ event: 'gp', source: 'api', updated_at: '' }] })], now);
    expect(t[0].reason).toBe('odświeżenie');
  });
  it('korekta ręczna → nigdy nie pobieraj', () => {
    expect(planFetch([r({ results: [{ event: 'gp', source: 'manual', updated_at: '' }] })], now)).toEqual([]);
  });
  it('stary wynik z API → nie odświeżaj', () => {
    expect(
      planFetch([r({ race_start: '2026-11-01T13:00:00Z', results: [{ event: 'gp', source: 'api', updated_at: '' }] })], now),
    ).toEqual([]);
  });
  it('sprint w sobotę, wyścig w niedzielę', () => {
    const sat = new Date('2026-12-05T18:00:00Z');
    const t = planFetch([r({ sprint_start: '2026-12-05T15:00:00Z' })], sat);
    expect(t.map((x) => x.event)).toEqual(['sprint']);
  });
});
