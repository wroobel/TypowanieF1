/**
 * Dodaje lub odświeża sezon: kalendarz (z godzinami sesji), zespoły i kierowców z API Jolpica.
 *
 *   npm run sync-season -- 2027            # zapis do Supabase
 *   npm run sync-season -- 2027 --dry-run  # tylko podgląd
 *
 * Nowy sezon dziedziczy zasady punktacji i moment zamknięcia typów z poprzedniego sezonu.
 * Ponowne uruchomienie jest bezpieczne (upsert): aktualizuje godziny sesji i składy,
 * nie zmienia kolorów zespołów ustawionych przez admina.
 */
import {
  buildDrivers,
  constructorsToTeams,
  fetchCalendar,
  fetchConstructorDrivers,
  fetchConstructors,
  fetchDrivers,
  fetchDriverStandings,
  racesToRounds,
} from './lib/jolpica';
import { adminClient, must, mustMaybe, parseYear } from './lib/supabase-admin';

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const year = parseYear(args.find((a) => !a.startsWith('--')));

  console.log(`Sezon ${year}: pobieram dane z API…`);
  const [races, constructors, drivers, standings] = await Promise.all([
    fetchCalendar(year),
    fetchConstructors(year),
    fetchDrivers(year),
    fetchDriverStandings(year),
  ]);
  if (races.length === 0) throw new Error(`API nie ma jeszcze kalendarza ${year}.`);

  const constructorDrivers: Record<string, Awaited<ReturnType<typeof fetchConstructorDrivers>>> = {};
  for (const c of constructors) constructorDrivers[c.constructorId] = await fetchConstructorDrivers(year, c.constructorId);

  const rounds = racesToRounds(year, races);
  const teams = constructorsToTeams(year, constructors);
  const { rows: driverRows, skipped } = buildDrivers(year, drivers, constructorDrivers, standings);

  console.log(`  rundy: ${rounds.length} (sprinty: ${rounds.filter((r) => r.sprint_start).length})`);
  console.log(`  zespoły: ${teams.length}, kierowcy: ${driverRows.length} (aktywni: ${driverRows.filter((d) => d.active).length})`);
  if (skipped.length) console.log(`  pominięci (brak 3-literowego kodu): ${skipped.join(', ')}`);
  for (const r of rounds) {
    console.log(`  ${String(r.round).padStart(2)}. ${r.name}${r.sprint_start ? ' [sprint]' : ''} – ${r.race_start}`);
  }
  if (dryRun) {
    console.log('Tryb --dry-run: nic nie zapisano.');
    return;
  }

  const db = adminClient();

  // Sezon: nowy dziedziczy ustawienia z poprzedniego.
  const existing = mustMaybe(await db.from('seasons').select('year').eq('year', year).maybeSingle(), 'odczyt sezonu');
  if (!existing) {
    const prev = mustMaybe(
      await db.from('seasons').select('scoring, gp_lock, sprint_lock').lt('year', year).order('year', { ascending: false }).limit(1).maybeSingle(),
      'odczyt poprzedniego sezonu',
    );
    must(await db.from('seasons').insert({ year, ...(prev ?? {}) }), 'zapis sezonu');
    console.log(`Utworzono sezon ${year}${prev ? ' (ustawienia skopiowane z poprzedniego)' : ' (ustawienia domyślne)'}.`);
  }

  // Zespoły: nowe z domyślnym kolorem, istniejące – tylko nazwa.
  const knownTeams = new Set(
    must(await db.from('teams').select('constructor_id').eq('season', year), 'odczyt zespołów').map((t) => t.constructor_id),
  );
  const newTeams = teams.filter((t) => !knownTeams.has(t.constructor_id));
  if (newTeams.length) must(await db.from('teams').insert(newTeams), 'zapis zespołów');
  for (const t of teams.filter((t) => knownTeams.has(t.constructor_id))) {
    must(await db.from('teams').update({ name: t.name }).eq('season', year).eq('constructor_id', t.constructor_id), 'aktualizacja zespołu');
  }

  must(await db.from('drivers').upsert(driverRows, { onConflict: 'season,code' }), 'zapis kierowców');
  must(await db.from('rounds').upsert(rounds, { onConflict: 'season,round' }), 'zapis rund');
  console.log('Zapisano.');
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
