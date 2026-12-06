/**
 * Jednorazowy (powtarzalny) import historii typów z arkusza Excel.
 *
 *   npm run import-xlsx -- data/import/Typowanie_F1.xlsx                 # tylko raport dopasowania
 *   npm run import-xlsx -- data/import/Typowanie_F1.xlsx --commit        # zapis do Supabase
 *
 * Opcje:
 *   --sheet 2026          nazwa arkusza (domyślnie: pierwszy arkusz o nazwie będącej rokiem)
 *   --calendar plik.json  kalendarz z pliku (odpowiedź API …/{rok}.json) zamiast z bazy/API
 *   --sheet-results 4,9   zapisz wyniki z arkusza dla podanych rund jako korektę ręczną
 *                         (ma pierwszeństwo przed API); „all” = wszystkie rundy z wynikiem
 *
 * Kolumny punktów z arkusza są ignorowane – punkty liczy moduł src/scoring.
 * Zapis jest idempotentny: ponowny import nadpisuje typy z importu, nie tworzy duplikatów.
 */
import ExcelJS from 'exceljs';
import { readFileSync } from 'node:fs';
import { computeStandings, type PredictionInput, type RoundInput } from '../src/scoring';
import { fetchCalendar, racesToRounds } from './lib/jolpica';
import { hasPicks, matchBlocks, parseSheet, type CalendarRound, type Cell, type MatchRow } from './lib/sheet';
import { adminClient, must } from './lib/supabase-admin';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
}

function cellValue(v: ExcelJS.CellValue): Cell {
  if (v === null || v === undefined) return null;
  if (typeof v === 'string' || typeof v === 'number') return v;
  if (typeof v === 'object' && 'result' in v) return (v.result as Cell) ?? null;
  if (typeof v === 'object' && 'richText' in v) return v.richText.map((t) => t.text).join('');
  return String(v);
}

const hasDb = () => !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);

async function loadCalendar(season: number): Promise<{ rounds: CalendarRound[]; source: string }> {
  const file = arg('--calendar');
  const toCal = (rs: ReturnType<typeof racesToRounds>) =>
    rs.map((r) => ({ round: r.round, name: r.name, country: r.country, locality: r.locality, has_sprint: !!r.sprint_start }));
  if (file) {
    const json = JSON.parse(readFileSync(file, 'utf8'));
    return { rounds: toCal(racesToRounds(season, json.MRData.RaceTable.Races)), source: `plik ${file}` };
  }
  if (hasDb()) {
    const rows = must(
      await adminClient().from('rounds').select('round, name, country, locality, has_sprint').eq('season', season).order('round'),
      'odczyt rund',
    );
    if (rows.length) return { rounds: rows as CalendarRound[], source: 'baza Supabase' };
  }
  return { rounds: toCal(racesToRounds(season, await fetchCalendar(season))), source: 'API Jolpica' };
}

function printReport(players: string[], matches: MatchRow[]) {
  const fmt = (p: (string | null)[] | null) => (p ? p.map((x) => x ?? '?').join('-') : '—');
  console.log('\nRAPORT DOPASOWANIA (arkusz → kalendarz)\n');
  console.log('wiersz | arkusz                 | runda | kalendarz                          | wynik GP     | sprint | typy');
  console.log('-------+------------------------+-------+------------------------------------+--------------+--------+-----');
  for (const m of matches) {
    const b = m.block;
    const name = (b.name + (b.note ? ' ' + b.note : '')).padEnd(22).slice(0, 22);
    const cal = m.round ? `${m.round.name}${m.round.has_sprint ? ' [S]' : ''}`.padEnd(34).slice(0, 34) : '??? BRAK'.padEnd(34);
    const picks = hasPicks(b) ? `${b.gpPicks.filter(Boolean).length} GP${b.sprintPicks.some(Boolean) ? ` + ${b.sprintPicks.filter(Boolean).length} S` : ''}` : 'brak (pominięta)';
    console.log(
      `${String(b.row).padStart(6)} | ${name} | ${String(m.round?.round ?? '-').padStart(5)} | ${cal} | ${fmt(b.gpResult).padEnd(12)} | ${(b.sprintResult ?? '—').padEnd(6)} | ${picks}`,
    );
    for (const p of m.problems) console.log(`       ⚠ ${p}`);
  }
  console.log(`\nGracze: ${players.join(', ')}`);
}

/** Suma punktów z typów i wyników zapisanych w arkuszu (kontrola przed zapisem). */
function sheetTotals(players: string[], matches: MatchRow[]) {
  const rounds: RoundInput[] = [];
  const preds: PredictionInput[] = [];
  for (const m of matches) {
    if (!m.round) continue;
    const b = m.block;
    rounds.push({ id: m.round.round, round: m.round.round, gpResult: b.gpResult, sprintResult: b.sprintResult ? [b.sprintResult, null, null] : null });
    players.forEach((p, k) => {
      if (b.gpPicks[k]) preds.push({ playerId: p, roundId: m.round!.round, event: 'gp', picks: b.gpPicks[k]! });
      if (b.sprintPicks[k]) preds.push({ playerId: p, roundId: m.round!.round, event: 'sprint', picks: [b.sprintPicks[k]] });
    });
  }
  return computeStandings(rounds, preds, players);
}

async function main() {
  const path = process.argv[2];
  if (!path || path.startsWith('--')) throw new Error('Podaj ścieżkę do pliku xlsx, np. data/import/Typowanie_F1.xlsx');
  const commit = process.argv.includes('--commit');

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path);
  const sheetName = arg('--sheet') ?? wb.worksheets.find((w) => /^\d{4}$/.test(w.name))?.name;
  const ws = sheetName ? wb.getWorksheet(sheetName) : undefined;
  if (!ws) throw new Error(`Nie znaleziono arkusza ${sheetName ?? '(rok)'}`);
  const season = Number(arg('--season') ?? sheetName);

  const grid: Cell[][] = [];
  ws.eachRow({ includeEmpty: true }, (row, r) => {
    grid[r - 1] = [];
    row.eachCell({ includeEmpty: true }, (cell, c) => (grid[r - 1][c - 1] = cellValue(cell.value)));
  });
  for (let i = 0; i < grid.length; i++) grid[i] ??= [];

  const parsed = parseSheet(grid);
  const { rounds: calendar, source } = await loadCalendar(season);
  console.log(`Arkusz „${sheetName}”, sezon ${season}; kalendarz: ${source} (${calendar.length} rund).`);
  const matches = matchBlocks(parsed.blocks, calendar);
  printReport(parsed.players, matches);
  for (const w of parsed.warnings) console.log(`⚠ ${w}`);

  const withPicks = matches.filter((m) => hasPicks(m.block));
  console.log(
    `Rundy z typami: ${withPicks.length}, sprinty z typami: ${withPicks.filter((m) => m.block.sprintPicks.some(Boolean)).length}, ` +
      `puste bloki: ${matches.length - withPicks.length}.`,
  );
  const totals = sheetTotals(parsed.players, matches);
  console.log(`Suma punktów (wyniki z arkusza, punktacja aplikacji): ${totals.map((t) => `${t.playerId} ${t.total}`).join(', ')}`);

  const blocking = matches.filter((m) => !m.round || m.problems.some((p) => !p.startsWith('pominięte')));
  if (blocking.length) {
    console.log(`\n✖ ${blocking.length} bloków wymaga poprawy – zapis niemożliwy.`);
    process.exitCode = 1;
    return;
  }
  if (!commit) {
    console.log('\nTo tylko raport. Po weryfikacji uruchom ponownie z --commit, aby zapisać typy w Supabase.');
    return;
  }

  /* ------------------------------------------------------------ zapis */
  const db = adminClient();
  const dbRounds = must(await db.from('rounds').select('id, round').eq('season', season), 'odczyt rund');
  const roundId = new Map(dbRounds.map((r) => [r.round as number, r.id as number]));
  const missing = withPicks.filter((m) => !roundId.has(m.round!.round));
  if (missing.length) throw new Error(`Brak rund w bazie (${missing.map((m) => m.round!.round).join(', ')}). Uruchom najpierw sync-season ${season}.`);

  const existing = must(await db.from('players').select('id, display_name'), 'odczyt graczy');
  const playerId = new Map(existing.map((p) => [p.display_name as string, p.id as string]));
  for (const name of parsed.players) {
    if (!playerId.has(name)) {
      const created = must(await db.from('players').insert({ display_name: name }).select('id').single(), `tworzenie gracza ${name}`);
      playerId.set(name, created.id);
      console.log(`Utworzono gracza: ${name}`);
    }
  }

  const rows = withPicks.flatMap((m) =>
    parsed.players.flatMap((name, k) => {
      const base = { player_id: playerId.get(name)!, round_id: roundId.get(m.round!.round)!, origin: 'import' as const };
      const out = [];
      const gp = m.block.gpPicks[k];
      if (gp) out.push({ ...base, event: 'gp' as const, p1: gp[0], p2: gp[1], p3: gp[2] });
      const sp = m.block.sprintPicks[k];
      if (sp) out.push({ ...base, event: 'sprint' as const, p1: sp, p2: null, p3: null });
      return out;
    }),
  );
  must(await db.from('predictions').upsert(rows, { onConflict: 'player_id,round_id,event' }), 'zapis typów');
  console.log(`Zapisano typów: ${rows.length}.`);

  const sr = arg('--sheet-results');
  if (sr) {
    const wanted = sr === 'all' ? null : new Set(sr.split(',').map(Number));
    const results = matches
      .filter((m) => m.round && (wanted === null || wanted.has(m.round.round)) && roundId.has(m.round.round))
      .flatMap((m) => {
        const out = [];
        const rid = roundId.get(m.round!.round)!;
        const g = m.block.gpResult;
        if (g && g.every(Boolean)) out.push({ round_id: rid, event: 'gp' as const, p1: g[0], p2: g[1], p3: g[2], source: 'manual' as const });
        if (m.block.sprintResult) out.push({ round_id: rid, event: 'sprint' as const, p1: m.block.sprintResult, p2: null, p3: null, source: 'manual' as const });
        return out;
      });
    must(await db.from('results').upsert(results, { onConflict: 'round_id,event' }), 'zapis wyników z arkusza');
    console.log(`Zapisano wyników z arkusza jako korekty ręczne: ${results.length}.`);
  }
  console.log('Sumy punktów z bazy (po pobraniu wyników): npm run standings -- ' + season);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
