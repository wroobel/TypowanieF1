/**
 * Pobiera wyniki zakończonych rund z API Jolpica i zapisuje je w Supabase.
 * Uruchamiany przez GitHub Actions (cron + ręcznie) albo lokalnie:
 *
 *   npm run fetch-results              # bieżący sezon
 *   npm run fetch-results -- 2026      # wybrany sezon
 *   npm run fetch-results -- 2026 --dry-run
 *
 * Korekt ręcznych (source = 'manual') nie rusza – pilnuje tego także trigger w bazie.
 */
import { fetchRaceResults, fetchSprintResults, podiumFromResults } from './lib/jolpica';
import { planFetch, type RoundState } from './lib/plan-fetch';
import { adminClient, must, parseYear } from './lib/supabase-admin';

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const year = parseYear(args.find((a) => !a.startsWith('--')));
  const db = adminClient();

  const rounds = must(
    await db
      .from('rounds')
      .select('id, round, name, race_start, sprint_start, results(event, source, updated_at)')
      .eq('season', year)
      .order('round'),
    'odczyt rund',
  ) as unknown as RoundState[];
  if (rounds.length === 0) {
    console.log(`Brak rund sezonu ${year} w bazie (uruchom najpierw sync-season).`);
    return;
  }
  const drivers = must(await db.from('drivers').select('code, driver_id').eq('season', year), 'odczyt kierowców');
  const codeByDriverId = new Map(drivers.map((d) => [d.driver_id as string, d.code as string]));

  const tasks = planFetch(rounds, new Date());
  if (tasks.length === 0) {
    console.log('Nic do pobrania.');
    return;
  }

  let saved = 0;
  const failed: string[] = [];
  for (const t of tasks) {
    const label = `${t.round}. ${t.name} – ${t.event === 'gp' ? 'wyścig' : 'sprint'} (${t.reason})`;
    let results;
    try {
      results = t.event === 'gp' ? await fetchRaceResults(year, t.round) : await fetchSprintResults(year, t.round);
    } catch (e) {
      // błąd jednej rundy (np. limit zapytań API) nie przerywa pozostałych
      console.log(`${label}: błąd API – ${e instanceof Error ? e.message : e}`);
      failed.push(label);
      continue;
    }
    const podium = podiumFromResults(results, codeByDriverId);
    if (!podium) {
      console.log(`${label}: API nie ma jeszcze wyników`);
      continue;
    }
    console.log(`${label}: ${podium.join('-')}`);
    if (dryRun) continue;
    must(
      await db
        .from('results')
        .upsert({ round_id: t.roundId, event: t.event, p1: podium[0], p2: podium[1], p3: podium[2], source: 'api' }, { onConflict: 'round_id,event' }),
      `zapis wyniku ${label}`,
    );
    saved++;
  }
  console.log(dryRun ? 'Tryb --dry-run: nic nie zapisano.' : `Zapisano wyników: ${saved}.`);
  if (failed.length) {
    console.error(`Nie udało się pobrać: ${failed.length} (uruchom ponownie później – pobrane wyniki zostają).`);
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
