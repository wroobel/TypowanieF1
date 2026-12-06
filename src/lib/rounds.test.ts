import { describe, expect, it } from 'vitest';
import { DEFAULT_SCORING } from '../scoring';
import { roundStatus, scoreRoundForPlayer, seasonStandings } from './rounds';
import { formatCountdown, formatDateTime } from './time';
import type { Prediction, Result, Round } from './types';

const now = new Date('2026-06-06T12:00:00Z');
const round = (over: Partial<Round> = {}): Round => ({
  id: 1,
  season: 2026,
  round: 1,
  name: 'GP',
  country: null,
  locality: null,
  race_start: '2026-06-07T13:00:00Z',
  quali_start: '2026-06-06T14:00:00Z',
  sprint_start: null,
  sprint_quali_start: null,
  has_sprint: false,
  gp_locks_at: '2026-06-06T14:00:00Z',
  sprint_locks_at: null,
  ...over,
});
const result = (over: Partial<Result> = {}): Result => ({
  round_id: 1,
  event: 'gp',
  p1: 'ANT',
  p2: 'PIA',
  p3: 'LEC',
  source: 'api',
  updated_at: '',
  ...over,
});
const pred = (over: Partial<Prediction> = {}): Prediction => ({
  id: 1,
  player_id: 'a',
  round_id: 1,
  event: 'gp',
  p1: 'ANT',
  p2: 'RUS',
  p3: 'LEC',
  origin: 'player',
  updated_at: '',
  ...over,
});

describe('status rundy', () => {
  it('otwarte przed zamknięciem', () => expect(roundStatus(round(), [], now)).toBe('otwarte'));
  it('zamknięte po starcie kwalifikacji, bez wyniku', () =>
    expect(roundStatus(round({ gp_locks_at: '2026-06-06T11:00:00Z' }), [], now)).toBe('zamknięte'));
  it('rozliczone z wynikiem GP', () => expect(roundStatus(round(), [result()], now)).toBe('rozliczone'));
  it('otwarte, gdy sprint jeszcze przyjmuje typy (nie dotyczy – sprint zamyka się wcześniej)', () =>
    expect(
      roundStatus(round({ gp_locks_at: '2026-06-06T11:00:00Z', sprint_locks_at: '2026-06-06T13:00:00Z' }), [], now),
    ).toBe('otwarte'));
});

describe('punkty rundy', () => {
  it('GP i sprint', () => {
    const r = round({ has_sprint: true, sprint_start: '2026-06-06T10:00:00Z' });
    const s = scoreRoundForPlayer(
      r,
      [result(), result({ event: 'sprint', p1: 'ANT', p2: null, p3: null })],
      [pred(), pred({ id: 2, event: 'sprint', p1: 'ANT', p2: null, p3: null })],
      'a',
      DEFAULT_SCORING,
    );
    expect(s.gp?.points).toBe(3);
    expect(s.sprint?.points).toBe(2);
  });
  it('ranking sumuje rundy', () => {
    const st = seasonStandings([round()], [result()], [pred()], ['a', 'b'], DEFAULT_SCORING);
    expect(st.map((s) => s.total)).toEqual([3, 0]);
  });
});

describe('czas', () => {
  it('godziny w strefie Europe/Warsaw (czas letni: UTC+2)', () => {
    expect(formatDateTime('2026-06-07T13:00:00Z')).toContain('15:00');
  });
  it('odliczanie', () => {
    expect(formatCountdown('2026-06-06T14:00:00Z', now)).toBe('za 2 h');
    expect(formatCountdown('2026-06-08T15:30:00Z', now)).toBe('za 2 dni 3 h');
    expect(formatCountdown('2026-06-06T12:20:00Z', now)).toBe('za 20 min');
    expect(formatCountdown('2026-06-06T11:00:00Z', now)).toBe('zamknięte');
  });
});
