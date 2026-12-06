/**
 * Moduł punktacji typowania F1.
 * Czyste funkcje: bez dostępu do bazy, sieci ani zegara.
 */

export type DriverCode = string;

/** Podium GP: [P1, P2, P3]. `null` oznacza brak wartości. */
export type Podium = [DriverCode | null, DriverCode | null, DriverCode | null];

export interface ScoringConfig {
  gp: {
    /** Całe podium w dokładnej kolejności */
    exactPodium: number;
    /** Ci sami 3 kierowcy w innej kolejności */
    fullPodium: number;
    /** Typ P1 = P1 i typ P2 = P2 */
    topTwoExact: number;
    /** Typ P1 = P2 i typ P2 = P1 */
    topTwoSwapped: number;
    /** Typ P1 = zwycięzca (liczenie po kierowcach) */
    winner: number;
    /** Każdy inny wytypowany kierowca na podium (liczenie po kierowcach) */
    onPodium: number;
  };
  sprint: {
    winner: number;
    onPodium: number;
    /** Czy wytypowany kierowca na podium sprintu (nie zwycięzca) dostaje punkty */
    podiumEnabled: boolean;
  };
}

export const DEFAULT_SCORING: ScoringConfig = {
  gp: { exactPodium: 10, fullPodium: 7, topTwoExact: 5, topTwoSwapped: 3, winner: 2, onPodium: 1 },
  sprint: { winner: 2, onPodium: 1, podiumEnabled: false },
};

export type GpCategory =
  | 'exact_podium'
  | 'full_podium'
  | 'top_two_exact'
  | 'top_two_swapped'
  | 'per_driver'
  | 'no_prediction';

export type SprintCategory = 'winner' | 'on_podium' | 'miss' | 'no_prediction';

export interface ScoreItem {
  /** Kod kierowcy, którego dotyczy pozycja (dla kategorii całościowych brak) */
  driver?: DriverCode;
  points: number;
  label: string;
}

export interface ScoreResult<C extends string> {
  points: number;
  category: C;
  /** Składniki punktów (dla liczenia po kierowcach) */
  items: ScoreItem[];
  /** Krótkie uzasadnienie po polsku, np. „zwycięzca +2, LEC +1” */
  explanation: string;
  /** Czy trafiono zwycięzcę (do statystyk rankingu) */
  winnerHit: boolean;
}

const norm = (c: DriverCode | null | undefined): DriverCode | null => {
  if (c == null) return null;
  const t = c.trim().toUpperCase();
  return t === '' || t === '-' ? null : t;
};

const normPodium = (p: readonly (DriverCode | null | undefined)[]): Podium => [
  norm(p[0]),
  norm(p[1]),
  norm(p[2]),
];

function isComplete(p: Podium): p is [DriverCode, DriverCode, DriverCode] {
  return p[0] !== null && p[1] !== null && p[2] !== null;
}

/**
 * Punkty za typ podium GP.
 * Zwraca `null`, gdy wynik nie jest jeszcze znany (runda nierozliczona).
 */
export function scoreGrandPrix(
  result: readonly (DriverCode | null | undefined)[] | null | undefined,
  prediction: readonly (DriverCode | null | undefined)[] | null | undefined,
  config: ScoringConfig = DEFAULT_SCORING,
): ScoreResult<GpCategory> | null {
  if (!result) return null;
  const res = normPodium(result);
  if (!isComplete(res)) return null;

  const typ = prediction ? normPodium(prediction) : ([null, null, null] as Podium);
  const winnerHit = typ[0] !== null && typ[0] === res[0];

  if (typ.every((c) => c === null)) {
    return { points: 0, category: 'no_prediction', items: [], explanation: 'brak typu', winnerHit: false };
  }

  const g = config.gp;
  const whole = (category: GpCategory, points: number, label: string): ScoreResult<GpCategory> => ({
    points,
    category,
    items: [{ points, label }],
    explanation: `${label} ${points}`,
    winnerHit,
  });

  if (isComplete(typ)) {
    if (typ[0] === res[0] && typ[1] === res[1] && typ[2] === res[2]) {
      return whole('exact_podium', g.exactPodium, 'podium w kolejności');
    }
    const typSet = new Set(typ);
    if (typSet.size === 3 && res.every((d) => typSet.has(d))) {
      return whole('full_podium', g.fullPodium, 'całe podium');
    }
  }
  // Kategoria „dwóch pierwszych” dotyczy wyłącznie slotów P1 i P2 typu.
  if (typ[0] !== null && typ[1] !== null) {
    if (typ[0] === res[0] && typ[1] === res[1]) {
      return whole('top_two_exact', g.topTwoExact, 'dwóch pierwszych');
    }
    if (typ[0] === res[1] && typ[1] === res[0]) {
      return whole('top_two_swapped', g.topTwoSwapped, 'dwóch pierwszych zamienionych');
    }
  }

  // Liczenie po kierowcach.
  const items: ScoreItem[] = [];
  const counted = new Set<DriverCode>();
  typ.forEach((driver, slot) => {
    if (driver === null || counted.has(driver)) return;
    if (slot === 0 && driver === res[0]) {
      items.push({ driver, points: g.winner, label: `zwycięzca +${g.winner}` });
      counted.add(driver);
    } else if (res.includes(driver)) {
      items.push({ driver, points: g.onPodium, label: `${driver} +${g.onPodium}` });
      counted.add(driver);
    }
  });
  const points = items.reduce((s, i) => s + i.points, 0);
  return {
    points,
    category: 'per_driver',
    items,
    explanation: items.length ? items.map((i) => i.label).join(', ') : 'brak trafień',
    winnerHit,
  };
}

/**
 * Punkty za typ zwycięzcy sprintu.
 * `result` to podium sprintu [P1, P2, P3] (P2/P3 potrzebne tylko przy włączonej opcji podium).
 * Zwraca `null`, gdy zwycięzca sprintu nie jest jeszcze znany.
 */
export function scoreSprint(
  result: readonly (DriverCode | null | undefined)[] | null | undefined,
  prediction: DriverCode | null | undefined,
  config: ScoringConfig = DEFAULT_SCORING,
): ScoreResult<SprintCategory> | null {
  if (!result) return null;
  const res = normPodium(result);
  if (res[0] === null) return null;
  const typ = norm(prediction);
  const s = config.sprint;

  if (typ === null) {
    return { points: 0, category: 'no_prediction', items: [], explanation: 'brak typu', winnerHit: false };
  }
  if (typ === res[0]) {
    const label = `zwycięzca sprintu +${s.winner}`;
    return {
      points: s.winner,
      category: 'winner',
      items: [{ driver: typ, points: s.winner, label }],
      explanation: label,
      winnerHit: true,
    };
  }
  if (s.podiumEnabled && (typ === res[1] || typ === res[2])) {
    const label = `${typ} na podium sprintu +${s.onPodium}`;
    return {
      points: s.onPodium,
      category: 'on_podium',
      items: [{ driver: typ, points: s.onPodium, label }],
      explanation: label,
      winnerHit: false,
    };
  }
  return { points: 0, category: 'miss', items: [], explanation: 'brak trafień', winnerHit: false };
}

/* ------------------------------------------------------------------ */
/* Ranking sezonu                                                       */
/* ------------------------------------------------------------------ */

export interface RoundInput {
  id: string | number;
  /** Numer rundy (do sortowania i wykresu) */
  round: number;
  gpResult?: readonly (DriverCode | null)[] | null;
  sprintResult?: readonly (DriverCode | null)[] | null;
}

export interface PredictionInput {
  playerId: string;
  roundId: string | number;
  event: 'gp' | 'sprint';
  /** Dla GP [P1, P2, P3]; dla sprintu [zwycięzca] */
  picks: readonly (DriverCode | null)[];
}

export interface PlayerStanding {
  playerId: string;
  total: number;
  /** Trafieni zwycięzcy GP (typ P1 = faktyczne P1) */
  gpWinnersHit: number;
  /** Trafieni zwycięzcy sprintów */
  sprintWinnersHit: number;
  /** Liczba „dziesiątek” (podium w kolejności) */
  tens: number;
  /** Suma skumulowana po każdej rozliczonej rundzie, w kolejności rund */
  cumulative: { round: number; total: number }[];
}

/** Liczy ranking sezonu z wyników i typów. Rundy bez wyniku są pomijane. */
export function computeStandings(
  rounds: readonly RoundInput[],
  predictions: readonly PredictionInput[],
  playerIds: readonly string[],
  config: ScoringConfig = DEFAULT_SCORING,
): PlayerStanding[] {
  const byKey = new Map<string, PredictionInput>();
  for (const p of predictions) byKey.set(`${p.playerId}|${p.roundId}|${p.event}`, p);

  const sorted = [...rounds].sort((a, b) => a.round - b.round);
  const standings = playerIds.map<PlayerStanding>((playerId) => ({
    playerId,
    total: 0,
    gpWinnersHit: 0,
    sprintWinnersHit: 0,
    tens: 0,
    cumulative: [],
  }));

  for (const r of sorted) {
    let settled = false;
    for (const s of standings) {
      const gp = scoreGrandPrix(r.gpResult, byKey.get(`${s.playerId}|${r.id}|gp`)?.picks, config);
      const sp = scoreSprint(r.sprintResult, byKey.get(`${s.playerId}|${r.id}|sprint`)?.picks[0], config);
      if (gp) {
        settled = true;
        s.total += gp.points;
        if (gp.winnerHit) s.gpWinnersHit++;
        if (gp.category === 'exact_podium') s.tens++;
      }
      if (sp) {
        settled = true;
        s.total += sp.points;
        if (sp.winnerHit) s.sprintWinnersHit++;
      }
    }
    if (settled) for (const s of standings) s.cumulative.push({ round: r.round, total: s.total });
  }
  return standings;
}
