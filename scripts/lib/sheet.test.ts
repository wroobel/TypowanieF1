import { describe, expect, it } from 'vitest';
import calendar from '../../tests/fixtures/jolpica/calendar2026.json';
import { racesToRounds } from './jolpica';
import { matchBlocks, parseSheet, type Cell } from './sheet';

// Siatka w układzie arkusza (wiersz 1: „Punktacja”, 2: nagłówek, 3: TOTAL, od 4: dane).
const grid: Cell[][] = [
  [null, null, null, null, null, null, 'Punktacja'],
  ['GP', 'LP', 'Podium', 'G1', 'G2', 'G3', 'G1', 'G2', 'G3'],
  ['TOTAL'],
  ['Australia'],
  ['Japan', 1, 'ANT', 'RUS', 'PIA', 'ANT', 0, 1, 2],
  [null, 2, 'PIA', 'PIA', 'RUS', 'RUS'],
  [null, 3, 'LEC ', 'ANT', 'HAD', 'LEC'],
  ['United States', 1, 'ANT', '-', 'LEC', 'ANT'],
  [null, 2, 'HAM', '-', 'VER', 'VER'],
  [null, 3, 'VER', '-', 'PIA', 'PIA'],
  ['United Kingdom', 'S', 'ANT', 'HAM', 'ANT', '-'],
  [null, 1, 'LEC ', 'RUS', 'ANT', 'ANT'],
  [null, 2, 'RUS', 'HAM', 'LEC', 'HAM'],
  [null, 3, 'HAM', 'LEC ', 'HAD', 'RUS '],
  ['Malaysia', 1, 'VER', 'HAM', 'HAD', 'VER'],
  ['(Bahrain)', 2, 'ANT', 'VER', 'HAM', 'ANT'],
  [null, 3, 'HAM', 'NOR', 'LEC', 'HAM'],
  ['United States', 1, 'ANT', 'VER', 'ANT', 'VER'],
  [null, 2, 'LEC', 'ANT', 'HAD', 'ANT'],
  [null, 3, 'VER', 'LEC', 'HAM', 'LEC'],
];

describe('parseSheet', () => {
  const s = parseSheet(grid);
  it('gracze z nagłówka i bloki rund (TOTAL pominięty)', () => {
    expect(s.players).toEqual(['G1', 'G2', 'G3']);
    expect(s.blocks.map((b) => b.name)).toEqual(['Australia', 'Japan', 'United States', 'United Kingdom', 'Malaysia', 'United States']);
  });
  it('przycina spacje w kodach', () => {
    expect(s.blocks[1].gpResult).toEqual(['ANT', 'PIA', 'LEC']);
    expect(s.blocks[3].gpPicks[0]).toEqual(['RUS', 'HAM', 'LEC']);
    expect(s.blocks[3].gpPicks[2]).toEqual(['ANT', 'HAM', 'RUS']);
  });
  it('„-” = brak typu', () => {
    expect(s.blocks[2].gpPicks[0]).toBeNull();
    expect(s.blocks[3].sprintPicks).toEqual(['HAM', 'ANT', null]);
  });
  it('pusta runda bez typów, dopisek w nawiasie przypięty do bloku', () => {
    expect(s.blocks[0].gpResult).toBeNull();
    expect(s.blocks[4].note).toBe('(Bahrain)');
    expect(s.blocks[4].gpResult).toEqual(['VER', 'ANT', 'HAM']);
  });
  it('bez ostrzeżeń dla poprawnych danych', () => {
    expect(s.warnings).toEqual([]);
  });
});

describe('matchBlocks', () => {
  const cal = racesToRounds(2026, calendar.MRData.RaceTable.Races as any).map((r) => ({
    round: r.round,
    name: r.name,
    country: r.country,
    locality: r.locality,
    has_sprint: !!r.sprint_start,
  }));
  it('powtarzające się nazwy dopasowane w kolejności', () => {
    const m = matchBlocks(parseSheet(grid).blocks, cal);
    expect(m.map((x) => x.round?.round)).toEqual([1, 3, 4, 9, 16, 18]);
    expect(m[2].round?.name).toBe('Miami Grand Prix');
    expect(m[5].round?.name).toBe('United States Grand Prix');
    expect(m[4].round?.name).toBe('Bahrain Grand Prix in Malaysia');
  });
  it('raportuje pominięte rundy i brak dopasowania', () => {
    const m = matchBlocks(parseSheet(grid).blocks, cal);
    expect(m[1].problems[0]).toContain('2. Chinese Grand Prix');
    const none = matchBlocks([{ ...parseSheet(grid).blocks[0], name: 'Atlantis' }], cal);
    expect(none[0].how).toBe('brak');
  });
  it('sprint w arkuszu, którego nie ma w kalendarzu', () => {
    const blocks = parseSheet(grid).blocks;
    const m = matchBlocks([{ ...blocks[3], name: 'Japan' }], cal);
    expect(m[0].problems).toContain('arkusz ma sprint, kalendarz nie');
  });
});
