/**
 * Ranking sezonu policzony z danych w Supabase (ten sam moduł punktacji co frontend).
 * Służy do kontroli po imporcie: npm run standings -- 2026
 * Opcjonalnie: --expect "Paweł=64,Ala=42,Bartek=35" → kod wyjścia 1 przy niezgodności.
 */
import { computeStandings, DEFAULT_SCORING, type ScoringConfig } from '../src/scoring';
import { adminClient, must, parseYear } from './lib/supabase-admin';

async function main() {
  const args = process.argv.slice(2);
  const year = parseYear(args.find((a) => /^\d{4}$/.test(a)));
  const expectArg = args[args.indexOf('--expect') + 1];
  const db = adminClient();

  const season = must(await db.from('seasons').select('scoring').eq('year', year).single(), 'odczyt sezonu');
  const rounds = must(await db.from('rounds').select('id, round, results(event, p1, p2, p3)').eq('season', year), 'odczyt rund');
  const players = must(await db.from('players').select('id, display_name'), 'odczyt graczy');
  const preds = must(
    await db.from('predictions').select('player_id, round_id, event, p1, p2, p3, rounds!inner(season)').eq('rounds.season', year),
    'odczyt typów',
  );

  const standings = computeStandings(
    rounds.map((r: any) => ({
      id: r.id,
      round: r.round,
      gpResult: (() => { const g = r.results.find((x: any) => x.event === 'gp'); return g ? [g.p1, g.p2, g.p3] : null; })(),
      sprintResult: (() => { const s = r.results.find((x: any) => x.event === 'sprint'); return s ? [s.p1, s.p2, s.p3] : null; })(),
    })),
    preds.map((p: any) => ({ playerId: p.player_id, roundId: p.round_id, event: p.event, picks: [p.p1, p.p2, p.p3] })),
    players.map((p) => p.id),
    (season.scoring as ScoringConfig) ?? DEFAULT_SCORING,
  );
  const name = new Map(players.map((p) => [p.id, p.display_name]));
  const settled = rounds.filter((r: any) => r.results.some((x: any) => x.event === 'gp')).length;
  console.log(`Sezon ${year}: rozliczone rundy ${settled}/${rounds.length}`);
  const sorted = [...standings].sort((a, b) => b.total - a.total);
  for (const s of sorted) {
    console.log(`  ${String(name.get(s.playerId)).padEnd(12)} ${String(s.total).padStart(4)} pkt  zwycięzcy GP: ${s.gpWinnersHit}  „dziesiątki”: ${s.tens}`);
  }

  if (args.includes('--expect')) {
    const expected = Object.fromEntries(expectArg.split(',').map((kv) => kv.split('=')).map(([k, v]) => [k.trim(), Number(v)]));
    const bad = Object.entries(expected).filter(([n, v]) => sorted.find((s) => name.get(s.playerId) === n)?.total !== v);
    if (bad.length) {
      console.error(`✖ Niezgodne sumy: ${bad.map(([n, v]) => `${n} (oczekiwano ${v})`).join(', ')}`);
      process.exit(1);
    }
    console.log('✔ Sumy zgodne z oczekiwanymi.');
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
