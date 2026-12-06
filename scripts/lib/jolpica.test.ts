import { describe, expect, it, vi } from 'vitest';
import calendar from '../../tests/fixtures/jolpica/calendar2026.json';
import race23 from '../../tests/fixtures/jolpica/results2026_23.json';
import sprint17 from '../../tests/fixtures/jolpica/sprint2026_17.json';
import standings from '../../tests/fixtures/jolpica/standings2026.json';
import {
  buildDrivers,
  fetchAll,
  podiumFromResults,
  racesToRounds,
  toTimestamp,
  type ApiDriver,
  type ApiResult,
} from './jolpica';

describe('kalendarz', () => {
  const rounds = racesToRounds(2026, calendar.MRData.RaceTable.Races as any);
  it('23 rundy, numeracja od 1', () => {
    expect(rounds).toHaveLength(23);
    expect(rounds.map((r) => r.round)).toEqual(Array.from({ length: 23 }, (_, i) => i + 1));
  });
  it('godziny sesji w UTC, sprinty z kwalifikacjami sprintu', () => {
    const china = rounds[1];
    expect(china.race_start).toBe('2026-03-15T07:00:00.000Z');
    expect(china.quali_start).toBe('2026-03-14T07:00:00.000Z');
    expect(china.sprint_start).toBe('2026-03-14T03:00:00.000Z');
    expect(china.sprint_quali_start).toBe('2026-03-13T07:30:00.000Z');
    expect(rounds.filter((r) => r.sprint_start).map((r) => r.round)).toEqual([2, 4, 5, 9, 12, 17]);
  });
  it('brak godziny → północ UTC', () => {
    expect(toTimestamp({ date: '2027-03-01' })).toBe('2027-03-01T00:00:00.000Z');
    expect(toTimestamp(undefined)).toBeNull();
  });
});

describe('podium z klasyfikacji', () => {
  it('wyścig: VER-PIA-ANT (Abu Zabi 2026)', () => {
    expect(podiumFromResults(race23.MRData.RaceTable.Races[0].Results as any)).toEqual(['VER', 'PIA', 'ANT']);
  });
  it('sprint: VER-HAM-LEC (Singapur 2026)', () => {
    expect(podiumFromResults(sprint17.MRData.RaceTable.Races[0].SprintResults as any)).toEqual(['VER', 'HAM', 'LEC']);
  });
  it('brak wyników → null', () => {
    expect(podiumFromResults([])).toBeNull();
  });
  it('niesklasyfikowani (DSQ) nie zajmują miejsca na podium', () => {
    const mk = (pos: string, text: string, code: string): ApiResult => ({
      position: pos,
      positionText: text,
      status: '',
      Driver: { driverId: code.toLowerCase(), code, givenName: '', familyName: '' },
      Constructor: { constructorId: 'x', name: 'x' },
    });
    // DSQ ma pozycję w tabeli, ale positionText = "D"
    expect(podiumFromResults([mk('1', 'D', 'AAA'), mk('2', '2', 'BBB'), mk('3', '3', 'CCC')])).toBeNull();
    expect(podiumFromResults([mk('20', 'D', 'AAA'), mk('1', '1', 'BBB'), mk('2', '2', 'CCC'), mk('3', '3', 'DDD')])).toEqual([
      'BBB',
      'CCC',
      'DDD',
    ]);
  });
});

describe('kierowcy', () => {
  const st = standings.MRData.StandingsTable.StandingsLists[0].DriverStandings as any[];
  const d = (code: string, id = code.toLowerCase()): ApiDriver => ({ driverId: id, code, givenName: 'X', familyName: 'Y' });
  it('zespół z klasyfikacji, rezerwowi nieaktywni', () => {
    const drivers = [...st.map((s) => s.Driver), d('FOR', 'fornaroli')];
    const { rows } = buildDrivers(2026, drivers, { mclaren: [d('FOR', 'fornaroli')] }, st);
    const ver = rows.find((r) => r.code === 'VER')!;
    expect(ver.constructor_id).toBe('red_bull');
    expect(ver.active).toBe(true);
    const res = rows.find((r) => r.code === 'FOR')!;
    expect(res).toMatchObject({ constructor_id: 'mclaren', active: false });
  });
  it('przed pierwszym wyścigiem wszyscy aktywni, zespół z listy', () => {
    const { rows, skipped } = buildDrivers(2027, [d('AAA'), { ...d('BBB'), code: undefined }], { x: [d('AAA')] }, []);
    expect(rows).toEqual([expect.objectContaining({ code: 'AAA', constructor_id: 'x', active: true })]);
    expect(skipped).toEqual(['bbb']);
  });
});

describe('stronicowanie', () => {
  it('pobiera wszystkie strony', async () => {
    const all = Array.from({ length: 237 }, (_, i) => i);
    const f = vi.fn(async (url: string) => {
      const u = new URL(url);
      const off = Number(u.searchParams.get('offset'));
      const lim = Number(u.searchParams.get('limit'));
      return new Response(JSON.stringify({ MRData: { total: '237', items: all.slice(off, off + lim) } }));
    });
    const out = await fetchAll<number>('x.json', (m) => m.items, f as any);
    expect(out).toEqual(all);
    expect(f).toHaveBeenCalledTimes(3);
  });
});
