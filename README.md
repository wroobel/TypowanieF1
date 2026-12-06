# Typowanie F1

**Aplikacja: https://wroobel.github.io/TypowanieF1/**

Typowanie podium Grand Prix Formuły 1 i zwycięzców sprintów w gronie znajomych. Statyczna aplikacja (Vite + React + TypeScript + Tailwind) na GitHub Pages, dane i logowanie w Supabase, wyniki z darmowego API [Jolpica F1](https://github.com/jolpica/jolpica-f1).

- Punkty **nie są zapisywane** w bazie – liczy je moduł [`src/scoring`](src/scoring/index.ts) (czysta funkcja, 100% pokrycia testami) z typów i wyników. Po każdej korekcie wyniku ranking jest od razu aktualny.
- Zamknięcie typów i ukrywanie cudzych typów wymusza baza (RLS + triggery), nie przeglądarka.
- Sezon jest parametrem: nowy sezon dodaje się jednym uruchomieniem workflow.

## Spis treści

1. [Uruchomienie lokalne](#uruchomienie-lokalne)
2. [Konfiguracja Supabase](#konfiguracja-supabase)
3. [GitHub: sekrety, zmienne i Pages](#github-sekrety-zmienne-i-pages)
4. [Pierwsze uruchomienie: sezon 2026 i import historii](#pierwsze-uruchomienie-sezon-2026-i-import-historii)
5. [Pobieranie wyników](#pobieranie-wyników)
6. [Ręczna korekta wyniku](#ręczna-korekta-wyniku)
7. [Nowy sezon](#nowy-sezon)
8. [Zasady punktacji](#zasady-punktacji)
9. [Struktura projektu i testy](#struktura-projektu-i-testy)

## Uruchomienie lokalne

Wymagany Node.js 22.

```bash
npm install
cp .env.example .env     # uzupełnij wartości (patrz niżej)
npm run dev              # http://localhost:5173/TypowanieF1/
```

Przydatne komendy:

| Komenda | Co robi |
|---|---|
| `npm test` | testy jednostkowe (punktacja, skrypty, logika UI) |
| `npm run test:db` | testy schematu i RLS na lokalnym Postgresie (`PGHOST`, `PGUSER`, `PGPASSWORD`) |
| `npm run build` | build produkcyjny do `dist/` |
| `npm run sync-season -- 2026` | kalendarz, zespoły i kierowcy z API → Supabase |
| `npm run fetch-results -- 2026` | wyniki zakończonych rund z API → Supabase |
| `npm run import-xlsx -- <plik.xlsx>` | raport importu historii z arkusza (z `--commit` zapis) |
| `npm run standings -- 2026` | ranking policzony z danych w bazie |

Każdy skrypt ma `--dry-run` (albo w przypadku importu – działa bez zapisu, dopóki nie dodasz `--commit`).

## Konfiguracja Supabase

1. Załóż projekt na [supabase.com](https://supabase.com) (plan darmowy wystarczy).
2. **Schemat i RLS:** *SQL Editor* → wklej całą zawartość [`supabase/migrations/20261206000000_schema.sql`](supabase/migrations/20261206000000_schema.sql) → *Run*.
   (Alternatywnie z Supabase CLI: `supabase link` + `supabase db push`.)
3. **Logowanie:** *Authentication → Sign In / Providers → Email*: włączone, „Confirm email” może zostać włączone.
4. **Adres przekierowania:** *Authentication → URL Configuration*:
   - *Site URL*: `https://wroobel.github.io/TypowanieF1/`
   - *Redirect URLs*: `https://wroobel.github.io/TypowanieF1/` oraz do pracy lokalnej `http://localhost:5173/TypowanieF1/`
5. **Kod w mailu** (zalecane na telefony – gdy link otworzy się w innej przeglądarce): *Authentication → Emails → Magic Link* – dodaj do treści np.:
   ```html
   <p><a href="{{ .ConfirmationURL }}">Zaloguj się do Typowania F1</a></p>
   <p>albo wpisz kod: <b>{{ .Token }}</b></p>
   ```
   To samo warto dodać w szablonie *Confirm signup* (pierwsze logowanie nowego adresu).
6. **Klucze:** *Project Settings → API*:
   - `Project URL` i klucz `anon` (publiczny) → frontend,
   - klucz `service_role` (tajny!) → tylko lokalny `.env` do importu i GitHub Secrets.

> Darmowy projekt Supabase jest usypiany po tygodniu bez aktywności. Workflow pobierający wyniki co weekend odczytuje bazę, więc w sezonie to nie występuje; po przerwie zimowej projekt trzeba czasem wybudzić w panelu Supabase.

### Pierwszy admin

Po imporcie historii w bazie są gracze z arkusza (bez kont). Zaloguj się w aplikacji swoim e-mailem (zobaczysz „Brak dostępu do ligi”), a potem w *SQL Editor*:

```sql
update public.players
set user_id = (select id from auth.users where email = 'twoj@email'),
    role = 'admin'
where display_name = 'TwojeImię';
```

Dalej wszystko robisz w aplikacji: *Admin → Gracze → Zaproś* przy graczu tworzy link, który łączy jego konto z profilem i historią typów.

## GitHub: sekrety, zmienne i Pages

*Settings → Secrets and variables → Actions*:

| Rodzaj | Nazwa | Wartość |
|---|---|---|
| Variable | `SUPABASE_URL` | Project URL z Supabase |
| Variable | `SUPABASE_ANON_KEY` | klucz `anon` (publiczny, trafia do frontendu) |
| **Secret** | `SUPABASE_SERVICE_ROLE_KEY` | klucz `service_role` – używany wyłącznie w workflow pobierania wyników i synchronizacji sezonu |

Z wiersza poleceń (GitHub CLI):

```bash
gh variable set SUPABASE_URL --repo wroobel/TypowanieF1 --body "https://twoj-projekt.supabase.co"
```

```bash
gh variable set SUPABASE_ANON_KEY --repo wroobel/TypowanieF1 --body "twoj-klucz-anon"
```

```bash
gh secret set SUPABASE_SERVICE_ROLE_KEY --repo wroobel/TypowanieF1
```

**GitHub Pages:** *Settings → Pages → Build and deployment → Source: GitHub Actions*. Albo:

```bash
gh api -X POST repos/wroobel/TypowanieF1/pages -f build_type=workflow
```

Wdrożenie (`.github/workflows/deploy.yml`) uruchamia się przy każdym pushu na `main`: testy jednostkowe → kontrola typów → testy RLS na Postgresie → build → publikacja. Gdy testy nie przejdą, nic nie jest publikowane. Ręcznie: *Actions → Testy i wdrożenie → Run workflow*.

Routing używa HashRoutera (`…/TypowanieF1/#/runda/12`), więc odświeżenie i bezpośredni link do podstrony działają na GitHub Pages bez konfiguracji serwera. Logowanie używa przepływu PKCE (`?code=…` przed `#`), więc nie koliduje z trasami.

## Pierwsze uruchomienie: sezon 2026 i import historii

1. **Kalendarz i kierowcy 2026:** *Actions → Dodaj / odśwież sezon → Run workflow* → rok `2026` (albo lokalnie `npm run sync-season -- 2026`).
2. **Wyniki 2026:** *Actions → Pobierz wyniki → Run workflow* → rok `2026`.
3. **Historia typów z arkusza** (lokalnie, `.env` z kluczem `service_role`):
   ```bash
   mkdir -p data/import && cp ~/Pobrane/Typowanie_F1.xlsx data/import/
   ```
   ```bash
   npm run import-xlsx -- data/import/Typowanie_F1.xlsx
   ```
   Skrypt wypisze **raport dopasowania** (wiersz arkusza → runda kalendarza, wynik, sprint, liczba typów) i sumy punktów. Nic nie zapisuje. Po sprawdzeniu raportu:
   ```bash
   npm run import-xlsx -- data/import/Typowanie_F1.xlsx --commit
   ```
   Opcja `--sheet-results 4` zapisuje wynik z arkusza dla wskazanych rund jako korektę ręczną (gdy arkusz różni się od oficjalnej klasyfikacji, a liga chce zachować wynik z arkusza).
4. **Kontrola:**
   ```bash
   npm run standings -- 2026 --expect "Paweł=64,Ala=42,Bartek=35"
   ```

Katalog `data/import/` i pliki `*.xlsx` są w `.gitignore` – dane osobowe nie trafiają do repozytorium. Import jest idempotentny (ponowne uruchomienie nadpisuje typy z importu).

## Pobieranie wyników

- **Automatycznie:** workflow [`fetch-results.yml`](.github/workflows/fetch-results.yml) co 3 godziny w soboty, niedziele i poniedziałki (cron w UTC). Pobiera rundy zakończone bez wyniku, a przez 3 dni po wyścigu odświeża wyniki z API (kary po wyścigu).
- **Ręcznie („Pobierz wyniki teraz”):** w aplikacji *Admin → Wyniki → Otwórz workflow* albo *Actions → Pobierz wyniki → Run workflow*. Po ok. minucie odśwież aplikację.
- Podium = pozycje 1–3 z oficjalnej klasyfikacji (kierowcy z DNF/DSQ nie są na podium).

## Ręczna korekta wyniku

*Admin → Wyniki → Ręczna korekta wyniku*: wybierz rundę i GP/sprint, ustaw podium, *Zapisz korektę*. Wynik jest oznaczony w bazie jako `source = 'manual'` i ma pierwszeństwo przed API (trigger w bazie nie pozwala go nadpisać). *Usuń korektę* przywraca wynik z API przy następnym pobraniu.

Admin może też wpisać lub poprawić **typ za gracza** (*Admin → Typy za graczy*), także po zamknięciu typowania – typ jest oznaczony jako wpisany przez admina.

## Nowy sezon

Gdy API ma kalendarz (np. 2027): *Actions → Dodaj / odśwież sezon → Run workflow* → rok `2027`. Workflow tworzy sezon (zasady punktacji i moment zamknięcia kopiuje z poprzedniego), pobiera kalendarz z godzinami sesji, zespoły i kierowców. Ponowne uruchomienie odświeża godziny i składy (kolory zespołów ustawione w panelu zostają). Zmiany w kodzie nie są potrzebne. Ustawienia sezonu (punkty, moment zamknięcia, opcja podium sprintu, aktywni kierowcy, kolory) – *Admin → Sezon*.

## Zasady punktacji

**Grand Prix** (typ P1–P3) – pierwsza pasująca kategoria:

| Warunek | Pkt |
|---|---|
| Całe podium w dokładnej kolejności | 10 |
| Ci sami 3 kierowcy w innej kolejności | 7 |
| Typ P1 = P1 i typ P2 = P2 | 5 |
| Typ P1 = P2 i typ P2 = P1 | 3 |

W przeciwnym razie po kierowcach: typ P1 = zwycięzca **+2**, każdy inny wytypowany kierowca na podium **+1**. Kategoria „dwóch pierwszych” dotyczy tylko slotów P1 i P2 typu.

**Sprint:** trafiony zwycięzca **2**, inaczej 0 (opcja sezonu: kierowca na podium sprintu +1, domyślnie wyłączona). Brak typu = 0.

**Zamknięcie typów:** GP – start kwalifikacji, sprint – start kwalifikacji sprintu (ustawienie sezonu; można zmienić na start wyścigu/sprintu). Godziny wyświetlane w strefie Europe/Warsaw.

## Struktura projektu i testy

```
src/scoring/          punktacja (czysta) + testy, w tym test zbiorczy sezonu 2026
src/lib/              Supabase, dane (TanStack Query), logowanie, czas, statusy rund
src/pages/            ekrany: logowanie, zaproszenie, rundy, runda, ranking, admin
src/components/       wybór kierowców, chipy kierowców, elementy UI
supabase/migrations/  schemat, funkcje, triggery, RLS
supabase/tests/       testy RLS (atrapa środowiska Supabase dla zwykłego Postgresa)
scripts/              sync-season, fetch-results, import-xlsx, standings (+ testy w scripts/lib)
tests/fixtures/       zanonimizowane dane 2026 i odpowiedzi API do testów
.github/workflows/    deploy, fetch-results, sync-season
```

Bezpieczeństwo: do frontendu trafiają tylko URL Supabase i klucz `anon`. RLS gwarantuje, że:
- dane widzą tylko członkowie ligi (zalogowany spoza ligi nie widzi nic),
- gracz widzi cudze typy dopiero po zamknięciu typowania, a swoje może zmieniać tylko przed nim,
- admin widzi wszystkie typy i może je wpisywać za graczy w dowolnym momencie,
- wyniki, gracze, zaproszenia i ustawienia sezonu zmienia tylko admin.
