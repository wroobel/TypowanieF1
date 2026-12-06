/**
 * Parsowanie arkusza typów (format z Excela) i dopasowanie bloków do rund z API.
 * Czyste funkcje: wejściem jest siatka komórek, nie plik.
 */

export type Cell = string | number | null | undefined;

export interface SheetBlock {
  /** Numer wiersza (1-based) z nazwą GP */
  row: number;
  name: string;
  /** Dopisek w kolumnie A pod nazwą, np. „(Bahrain)” */
  note?: string;
  /** Wynik GP z arkusza [P1, P2, P3] lub null */
  gpResult: (string | null)[] | null;
  sprintResult: string | null;
  /** Typy GP per gracz (indeks = kolumna gracza); null = brak typu */
  gpPicks: ((string | null)[] | null)[];
  sprintPicks: (string | null)[];
}

export interface ParsedSheet {
  players: string[];
  blocks: SheetBlock[];
  warnings: string[];
}

export const normCode = (v: Cell): string | null => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim().toUpperCase();
  return s === '' || s === '-' ? null : s;
};

/**
 * Układ: A = nazwa GP (otwiera blok), B = pozycja (1/2/3 lub „S”), C = wynik,
 * D.. = typy graczy (nazwy graczy w wierszu nagłówka nad pierwszą kolumną typów).
 * Kolumny punktów (za typami) są ignorowane.
 * `grid[r][c]` – r, c od 0.
 */
export function parseSheet(grid: Cell[][], opts = { headerRow: 1, firstDataRow: 3, playerCols: [3, 4, 5] }): ParsedSheet {
  const warnings: string[] = [];
  const players = opts.playerCols.map((c) => String(grid[opts.headerRow]?.[c] ?? '').trim());
  if (players.some((p) => !p)) warnings.push('Brak nazwy gracza w nagłówku');

  const blocks: SheetBlock[] = [];
  let cur: SheetBlock | null = null;
  for (let r = opts.firstDataRow; r < grid.length; r++) {
    const row = grid[r] ?? [];
    const a = row[0] == null ? '' : String(row[0]).trim();
    if (a && /^\(.*\)$/.test(a)) {
      if (cur) cur.note = a;
    } else if (a && a.toUpperCase() !== 'TOTAL') {
      cur = {
        row: r + 1,
        name: a,
        gpResult: null,
        sprintResult: null,
        gpPicks: players.map(() => null),
        sprintPicks: players.map(() => null),
      };
      blocks.push(cur);
    }
    const pos = row[1] == null ? '' : String(row[1]).trim().toUpperCase();
    if (!pos) continue;
    if (!cur) {
      warnings.push(`Wiersz ${r + 1}: pozycja poza blokiem GP`);
      continue;
    }
    const result = normCode(row[2]);
    const picks = opts.playerCols.map((c) => normCode(row[c]));
    if (pos === 'S') {
      cur.sprintResult = result;
      cur.sprintPicks = picks;
    } else if (['1', '2', '3'].includes(pos)) {
      const i = Number(pos) - 1;
      cur.gpResult ??= [null, null, null];
      cur.gpResult[i] = result;
      picks.forEach((p, k) => {
        cur!.gpPicks[k] ??= [null, null, null];
        cur!.gpPicks[k]![i] = p;
      });
    } else {
      warnings.push(`Wiersz ${r + 1}: nieznana pozycja „${pos}”`);
    }
  }
  // Typ złożony z samych „-” = brak typu.
  for (const b of blocks) {
    b.gpPicks = b.gpPicks.map((p) => (p && p.some((x) => x !== null) ? p : null));
    b.gpPicks.forEach((p, k) => {
      if (p && p.some((x) => x === null)) warnings.push(`${b.name} (wiersz ${b.row}): niepełny typ GP gracza ${players[k]}`);
      if (p && new Set(p.filter(Boolean)).size !== p.filter(Boolean).length)
        warnings.push(`${b.name} (wiersz ${b.row}): powtórzony kierowca w typie gracza ${players[k]}`);
    });
  }
  return { players, blocks, warnings };
}

export const hasPicks = (b: SheetBlock) => b.gpPicks.some(Boolean) || b.sprintPicks.some(Boolean);

/* ------------------------------------------------------------------ dopasowanie */

export interface CalendarRound {
  round: number;
  name: string;
  country: string | null;
  locality: string | null;
  has_sprint: boolean;
}

export interface MatchRow {
  block: SheetBlock;
  round: CalendarRound | null;
  how: 'kraj' | 'nazwa GP' | 'brak';
  problems: string[];
}

/** Nazwy krajów w arkuszu → nazwy w API. */
const COUNTRY_ALIASES: Record<string, string[]> = {
  'united states': ['usa', 'united states'],
  'united kingdom': ['uk', 'united kingdom', 'great britain'],
  'united arab emirates': ['uae', 'united arab emirates', 'abu dhabi'],
  netherlands: ['netherlands', 'dutch'],
};

const simplify = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[()]/g, '')
    .trim();

function matchKind(sheetName: string, r: CalendarRound): MatchRow['how'] | null {
  const n = simplify(sheetName);
  const aliases = COUNTRY_ALIASES[n] ?? [n];
  if (r.country && aliases.includes(simplify(r.country))) return 'kraj';
  if (aliases.some((a) => simplify(r.name).includes(a) || (r.locality && simplify(r.locality) === a))) return 'nazwa GP';
  return null;
}

/**
 * Dopasowanie w kolejności: każdy blok arkusza szuka najbliższej kolejnej rundy kalendarza
 * o pasującym kraju/nazwie. Dzięki temu powtarzające się nazwy („United States”, „Spain”)
 * trafiają do kolejnych rund, a nie zawsze do pierwszej.
 */
export function matchBlocks(blocks: SheetBlock[], calendar: CalendarRound[]): MatchRow[] {
  const cal = [...calendar].sort((a, b) => a.round - b.round);
  let ptr = 0;
  const out: MatchRow[] = [];
  for (const block of blocks) {
    let found: MatchRow | null = null;
    for (let i = ptr; i < cal.length; i++) {
      const how = matchKind(block.name, cal[i]);
      if (how) {
        const skipped = cal.slice(ptr, i).map((c) => `${c.round}. ${c.name}`);
        found = { block, round: cal[i], how, problems: skipped.length ? [`pominięte rundy kalendarza: ${skipped.join(', ')}`] : [] };
        ptr = i + 1;
        break;
      }
    }
    if (!found) {
      out.push({ block, round: null, how: 'brak', problems: ['nie znaleziono rundy w kalendarzu'] });
      continue;
    }
    if (block.sprintResult || block.sprintPicks.some(Boolean)) {
      if (!found.round!.has_sprint) found.problems.push('arkusz ma sprint, kalendarz nie');
    }
    out.push(found);
  }
  return out;
}
