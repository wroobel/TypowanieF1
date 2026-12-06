import { describe, expect, it } from 'vitest';
import { DEFAULT_SCORING, scoreGrandPrix, scoreSprint, type ScoringConfig } from './index';

const p = (s: string) => s.split('-');

describe('Grand Prix – obowiązkowe przypadki z sezonu 2026', () => {
  const cases: [number, string, string | null, number, string][] = [
    [1, 'ANT-PIA-LEC', 'ANT-RUS-LEC', 3, 'zwycięzca +2, LEC +1'],
    [2, 'ANT-PIA-LEC', 'RUS-PIA-ANT', 2, 'PIA +1, ANT +1'],
    [3, 'ANT-LEC-VER', 'ANT-RUS-LEC', 3, 'zwycięzca +2, LEC +1'],
    [4, 'ANT-RUS-VER', 'RUS-PIA-ANT', 2, 'RUS +1, ANT +1'],
    [5, 'NOR-ANT-RUS', 'ANT-NOR-PIA', 3, 'dwóch pierwszych zamienionych 3'],
    [6, 'ANT-VER-NOR', 'ANT-NOR-VER', 7, 'całe podium 7'],
    [7, 'VER-ANT-HAM', 'VER-ANT-HAM', 10, 'podium w kolejności 10'],
    [8, 'LEC-RUS-HAM', 'RUS-HAM-LEC', 7, 'całe podium 7'],
    [9, 'ANT-RUS-PIA', 'RUS-ANT-VER', 3, 'dwóch pierwszych zamienionych 3'],
    [10, 'RUS-VER-HAD', 'RUS-PIA-VER', 3, 'zwycięzca +2, VER +1'],
    [11, 'ANT-HAM-VER', 'LEC-VER-PIA', 1, 'VER +1'],
    [12, 'VER-RUS-HAD', null, 0, 'brak typu'],
    [13, 'AAA-BBB-CCC', 'AAA-BBB-XXX', 5, 'dwóch pierwszych 5'],
  ];
  it.each(cases)('#%i wynik %s, typ %s → %i', (_n, result, typ, expected, explanation) => {
    const r = scoreGrandPrix(p(result), typ ? p(typ) : null);
    expect(r?.points).toBe(expected);
    expect(r?.explanation).toBe(explanation);
  });
});

describe('Sprint – obowiązkowe przypadki', () => {
  it('#14 trafiony zwycięzca sprintu → 2', () => {
    expect(scoreSprint(['ANT', null, null], 'ANT')?.points).toBe(2);
  });
  it('#15 nietrafiony zwycięzca sprintu → 0', () => {
    expect(scoreSprint(['RUS', null, null], 'LEC')?.points).toBe(0);
  });
});

describe('Grand Prix – przypadki brzegowe', () => {
  it('obaj z P1/P2, ale jeden na slocie P3 typu → liczenie po kierowcach, nie „dwóch pierwszych”', () => {
    // faktyczne P1=ANT, P2=PIA; typ ma ANT na P1, PIA na P3
    const r = scoreGrandPrix(p('ANT-PIA-LEC'), p('ANT-RUS-PIA'));
    expect(r?.category).toBe('per_driver');
    expect(r?.points).toBe(3);
  });
  it('faktyczny P2 na slocie P1 typu, faktyczny P1 na slocie P3 → po kierowcach', () => {
    const r = scoreGrandPrix(p('ANT-PIA-LEC'), p('PIA-RUS-ANT'));
    expect(r?.category).toBe('per_driver');
    expect(r?.points).toBe(2);
  });
  it('dwóch pierwszych + P3 trafiony na złym miejscu? niemożliwe – to całe podium', () => {
    expect(scoreGrandPrix(p('ANT-PIA-LEC'), p('ANT-PIA-LEC'))?.points).toBe(10);
  });
  it('zero trafień → 0 i „brak trafień”', () => {
    const r = scoreGrandPrix(p('ANT-PIA-LEC'), p('HAM-ALO-SAI'));
    expect(r?.points).toBe(0);
    expect(r?.explanation).toBe('brak trafień');
  });
  it('maksimum po kierowcach: zwycięzca + dwóch innych na podium = 4 (gdy brak kategorii)', () => {
    // typ P1 trafiony, P2 typu = faktyczny P3, P3 typu = faktyczny P2 → całe podium (7), nie 4
    expect(scoreGrandPrix(p('ANT-PIA-LEC'), p('ANT-LEC-PIA'))?.points).toBe(7);
  });
  it('przycina spacje i ignoruje wielkość liter („LEC ”)', () => {
    expect(scoreGrandPrix(['LEC ', 'RUS', 'HAM'], ['lec', 'RUS ', 'HAM'])?.points).toBe(10);
  });
  it('„-” traktowane jako brak typu', () => {
    expect(scoreGrandPrix(p('VER-PIA-ANT'), ['-', '-', '-'])?.category).toBe('no_prediction');
  });
  it('brak wyniku → null (runda nierozliczona)', () => {
    expect(scoreGrandPrix(null, p('ANT-PIA-LEC'))).toBeNull();
    expect(scoreGrandPrix([null, null, null], p('ANT-PIA-LEC'))).toBeNull();
  });
  it('niepełny typ (tylko P1) → liczenie po kierowcach', () => {
    expect(scoreGrandPrix(p('ANT-PIA-LEC'), ['ANT', null, null])?.points).toBe(2);
    expect(scoreGrandPrix(p('ANT-PIA-LEC'), [null, null, 'PIA'])?.points).toBe(1);
  });
  it('niepełny typ z trafionymi P1 i P2 → dwóch pierwszych', () => {
    expect(scoreGrandPrix(p('ANT-PIA-LEC'), ['ANT', 'PIA', null])?.points).toBe(5);
  });
  it('powtórzony kierowca w typie liczony raz', () => {
    expect(scoreGrandPrix(p('ANT-PIA-LEC'), p('PIA-PIA-HAM'))?.points).toBe(1);
  });
  it('statystyka winnerHit', () => {
    expect(scoreGrandPrix(p('ANT-PIA-LEC'), p('ANT-RUS-HAM'))?.winnerHit).toBe(true);
    expect(scoreGrandPrix(p('ANT-PIA-LEC'), p('PIA-ANT-HAM'))?.winnerHit).toBe(false);
    expect(scoreGrandPrix(p('ANT-PIA-LEC'), p('ANT-PIA-LEC'))?.winnerHit).toBe(true);
  });
  it('wartości punktowe pochodzą z konfiguracji sezonu', () => {
    const cfg: ScoringConfig = {
      ...DEFAULT_SCORING,
      gp: { exactPodium: 25, fullPodium: 15, topTwoExact: 9, topTwoSwapped: 6, winner: 4, onPodium: 2 },
    };
    expect(scoreGrandPrix(p('A-B-C'), p('A-B-C'), cfg)?.points).toBe(25);
    expect(scoreGrandPrix(p('A-B-C'), p('C-A-B'), cfg)?.points).toBe(15);
    expect(scoreGrandPrix(p('A-B-C'), p('A-B-X'), cfg)?.points).toBe(9);
    expect(scoreGrandPrix(p('A-B-C'), p('B-A-X'), cfg)?.points).toBe(6);
    expect(scoreGrandPrix(p('A-B-C'), p('A-X-C'), cfg)?.points).toBe(6);
    expect(scoreGrandPrix(p('A-B-C'), p('A-X-C'), cfg)?.explanation).toBe('zwycięzca +4, C +2');
  });
});

describe('Sprint – przypadki brzegowe', () => {
  it('brak typu → 0', () => {
    expect(scoreSprint(['ANT', 'PIA', 'LEC'], null)?.category).toBe('no_prediction');
  });
  it('brak wyniku → null', () => {
    expect(scoreSprint(null, 'ANT')).toBeNull();
    expect(scoreSprint([null, null, null], 'ANT')).toBeNull();
  });
  it('opcja podium sprintu domyślnie wyłączona', () => {
    expect(scoreSprint(['ANT', 'PIA', 'LEC'], 'PIA')?.points).toBe(0);
  });
  it('opcja podium sprintu włączona → 1 za kierowcę na podium', () => {
    const cfg: ScoringConfig = { ...DEFAULT_SCORING, sprint: { ...DEFAULT_SCORING.sprint, podiumEnabled: true } };
    expect(scoreSprint(['ANT', 'PIA', 'LEC'], 'LEC', cfg)?.points).toBe(1);
    expect(scoreSprint(['ANT', 'PIA', 'LEC'], 'ANT', cfg)?.points).toBe(2);
    expect(scoreSprint(['ANT', 'PIA', 'LEC'], 'HAM', cfg)?.points).toBe(0);
  });
});
