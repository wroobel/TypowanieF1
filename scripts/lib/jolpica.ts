/**
 * Klient API Jolpica F1 (następca Ergast) i czyste funkcje przekształcające odpowiedzi
 * na wiersze tabel Supabase.
 */

export const JOLPICA_BASE = process.env.JOLPICA_BASE ?? 'https://api.jolpi.ca/ergast/f1';

/* --------------------------------------------------------------- typy API */
export interface ApiSession {
  date: string;
  time?: string;
}
export interface ApiRace {
  season: string;
  round: string;
  raceName: string;
  date: string;
  time?: string;
  Circuit: { circuitName: string; Location: { locality: string; country: string } };
  Qualifying?: ApiSession;
  Sprint?: ApiSession;
  SprintQualifying?: ApiSession;
  SprintShootout?: ApiSession;
}
export interface ApiDriver {
  driverId: string;
  code?: string;
  givenName: string;
  familyName: string;
}
export interface ApiConstructor {
  constructorId: string;
  name: string;
}
export interface ApiResult {
  position: string;
  positionText: string;
  status: string;
  Driver: ApiDriver;
  Constructor: ApiConstructor;
}
export interface ApiStanding {
  Driver: ApiDriver;
  Constructors: ApiConstructor[];
}

/* --------------------------------------------------------------- wiersze bazy */
export interface RoundRow {
  season: number;
  round: number;
  name: string;
  country: string | null;
  locality: string | null;
  race_start: string;
  quali_start: string | null;
  sprint_start: string | null;
  sprint_quali_start: string | null;
}
export interface TeamRow {
  season: number;
  constructor_id: string;
  name: string;
  color: string;
}
export interface DriverRow {
  season: number;
  code: string;
  driver_id: string;
  given_name: string;
  family_name: string;
  constructor_id: string | null;
  active: boolean;
}

/* --------------------------------------------------------------- pobieranie */
type Fetch = typeof fetch;

/** Pobiera wszystkie strony zasobu (API zwraca domyślnie 30 rekordów). */
export async function fetchAll<T>(
  path: string,
  pick: (mrData: any) => T[],
  fetchImpl: Fetch = fetch,
): Promise<T[]> {
  const out: T[] = [];
  let offset = 0;
  const limit = 100;
  for (;;) {
    const sep = path.includes('?') ? '&' : '?';
    const url = `${JOLPICA_BASE}/${path}${sep}limit=${limit}&offset=${offset}`;
    const data = await getJson(url, fetchImpl);
    const page = pick(data.MRData);
    out.push(...page);
    const total = Number(data.MRData.total);
    offset += limit;
    if (offset >= total || page.length === 0) return out;
  }
}

// API ma limit ok. 4 zapytań/s (i 500/h): zapytania idą po kolei, z odstępem.
// 1 zapytanie/s z zapasem – workflow i tak pobiera tylko kilka rund naraz.
const MIN_INTERVAL_MS = Number(process.env.JOLPICA_INTERVAL_MS ?? 1000);
let queue: Promise<unknown> = Promise.resolve();
let lastAt = 0;

function throttled<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    const wait = lastAt + MIN_INTERVAL_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastAt = Date.now();
    return fn();
  });
  queue = run.catch(() => undefined);
  return run;
}

async function getJson(url: string, fetchImpl: Fetch, attempt = 1): Promise<any> {
  const res = await throttled(() => fetchImpl(url, { headers: { Accept: 'application/json', 'User-Agent': 'TypowanieF1/1.0' } }));
  // 403/429 = przekroczony limit zapytań; 5xx = chwilowa awaria
  if (res.status === 403 || res.status === 429 || res.status >= 500) {
    if (attempt >= 6) throw new Error(`API ${res.status}: ${url}`);
    // czekamy tyle, ile każe API (Retry-After), inaczej rosnąco: 4, 8, 16, 32, 64 s
    const retryAfter = Number(res.headers.get('retry-after'));
    const waitMs = retryAfter > 0 ? retryAfter * 1000 + 500 : 2000 * 2 ** attempt;
    console.log(`API ${res.status} – czekam ${Math.round(waitMs / 1000)} s i ponawiam (${attempt}/5)`);
    await new Promise((r) => setTimeout(r, waitMs));
    return getJson(url, fetchImpl, attempt + 1);
  }
  if (!res.ok) throw new Error(`API ${res.status}: ${url}`);
  return res.json();
}

export const fetchCalendar = (year: number, f?: Fetch) =>
  fetchAll<ApiRace>(`${year}.json`, (m) => m.RaceTable.Races, f);
export const fetchDrivers = (year: number, f?: Fetch) =>
  fetchAll<ApiDriver>(`${year}/drivers.json`, (m) => m.DriverTable.Drivers, f);
export const fetchConstructors = (year: number, f?: Fetch) =>
  fetchAll<ApiConstructor>(`${year}/constructors.json`, (m) => m.ConstructorTable.Constructors, f);
export const fetchConstructorDrivers = (year: number, constructorId: string, f?: Fetch) =>
  fetchAll<ApiDriver>(`${year}/constructors/${constructorId}/drivers.json`, (m) => m.DriverTable.Drivers, f);
export const fetchDriverStandings = (year: number, f?: Fetch) =>
  fetchAll<ApiStanding>(
    `${year}/driverstandings.json`,
    (m) => m.StandingsTable.StandingsLists[0]?.DriverStandings ?? [],
    f,
  );
export const fetchRaceResults = (year: number, round: number, f?: Fetch) =>
  fetchAll<ApiResult>(`${year}/${round}/results.json`, (m) => m.RaceTable.Races[0]?.Results ?? [], f);
export const fetchSprintResults = (year: number, round: number, f?: Fetch) =>
  fetchAll<ApiResult>(`${year}/${round}/sprint.json`, (m) => m.RaceTable.Races[0]?.SprintResults ?? [], f);

/* --------------------------------------------------------------- przekształcenia */
export function toTimestamp(s: ApiSession | undefined): string | null {
  if (!s?.date) return null;
  const time = s.time ?? '00:00:00Z';
  return new Date(`${s.date}T${time.endsWith('Z') ? time : time + 'Z'}`).toISOString();
}

export function racesToRounds(year: number, races: ApiRace[]): RoundRow[] {
  return races.map((r) => ({
    season: year,
    round: Number(r.round),
    name: r.raceName,
    country: r.Circuit?.Location?.country ?? null,
    locality: r.Circuit?.Location?.locality ?? null,
    race_start: toTimestamp({ date: r.date, time: r.time })!,
    quali_start: toTimestamp(r.Qualifying),
    sprint_start: toTimestamp(r.Sprint),
    sprint_quali_start: toTimestamp(r.SprintQualifying ?? r.SprintShootout),
  }));
}

/** Domyślne kolory zespołów (admin może je zmienić w panelu). */
export const TEAM_COLORS: Record<string, string> = {
  mercedes: '#27F4D2',
  red_bull: '#3671C6',
  ferrari: '#E8002D',
  mclaren: '#FF8000',
  aston_martin: '#229971',
  alpine: '#0093CC',
  williams: '#1868DB',
  rb: '#6692FF',
  haas: '#B6BABD',
  audi: '#F50537',
  sauber: '#52E252',
  cadillac: '#AAAAAD',
};

export function constructorsToTeams(year: number, cs: ApiConstructor[]): TeamRow[] {
  return cs.map((c) => ({
    season: year,
    constructor_id: c.constructorId,
    name: c.name,
    color: TEAM_COLORS[c.constructorId] ?? '#888888',
  }));
}

/**
 * Kierowcy sezonu z przypisanym zespołem.
 * - zespół: ostatni z klasyfikacji (gdy kierowca już startował), inaczej z listy kierowców zespołu,
 * - aktywny: startował w wyścigu; przed pierwszym wyścigiem sezonu – wszyscy.
 */
export function buildDrivers(
  year: number,
  drivers: ApiDriver[],
  constructorDrivers: Record<string, ApiDriver[]>,
  standings: ApiStanding[],
): { rows: DriverRow[]; skipped: string[] } {
  const teamFromStandings = new Map<string, string>();
  for (const s of standings) {
    const last = s.Constructors.at(-1);
    if (last) teamFromStandings.set(s.Driver.driverId, last.constructorId);
  }
  const teamFromLists = new Map<string, string>();
  for (const [cid, list] of Object.entries(constructorDrivers)) {
    for (const d of list) if (!teamFromLists.has(d.driverId)) teamFromLists.set(d.driverId, cid);
  }
  const seasonStarted = standings.length > 0;
  const rows: DriverRow[] = [];
  const skipped: string[] = [];
  for (const d of drivers) {
    if (!d.code || !/^[A-Z]{3}$/.test(d.code)) {
      skipped.push(d.driverId);
      continue;
    }
    rows.push({
      season: year,
      code: d.code,
      driver_id: d.driverId,
      given_name: d.givenName,
      family_name: d.familyName,
      constructor_id: teamFromStandings.get(d.driverId) ?? teamFromLists.get(d.driverId) ?? null,
      active: seasonStarted ? teamFromStandings.has(d.driverId) : true,
    });
  }
  return { rows, skipped };
}

/**
 * Podium z oficjalnej klasyfikacji: pozycje 1–3 (DNF/DSQ nie mają pozycji podium).
 * Zwraca null, gdy wyników jeszcze nie ma.
 */
export function podiumFromResults(
  results: ApiResult[],
  codeByDriverId: Map<string, string> = new Map(),
): [string, string, string] | null {
  const byPos = new Map<number, ApiResult>();
  for (const r of results) {
    // positionText: liczba dla sklasyfikowanych, R/D/E/W/F/N dla pozostałych
    if (/^\d+$/.test(r.positionText)) byPos.set(Number(r.position), r);
  }
  const top = [1, 2, 3].map((p) => byPos.get(p));
  if (top.some((r) => !r)) return null;
  return top.map((r) => r!.Driver.code ?? codeByDriverId.get(r!.Driver.driverId) ?? '???') as [
    string,
    string,
    string,
  ];
}
