-- =====================================================================
-- Typowanie F1: schemat, funkcje pomocnicze, triggery i RLS
-- Uruchom w Supabase: SQL Editor → wklej całość → Run
-- (albo `supabase db push`).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Typy
-- ---------------------------------------------------------------------
create type public.event_kind as enum ('gp', 'sprint');
create type public.gp_lock_at as enum ('qualifying', 'race');
create type public.sprint_lock_at as enum ('sprint_qualifying', 'sprint');
create type public.result_source as enum ('api', 'manual');
create type public.player_role as enum ('admin', 'player');
create type public.prediction_origin as enum ('player', 'admin', 'import');

-- ---------------------------------------------------------------------
-- Tabele
-- ---------------------------------------------------------------------
create table public.seasons (
  year         int primary key check (year between 1950 and 2100),
  -- wartości punktowe; struktura = ScoringConfig w src/scoring/index.ts
  scoring      jsonb not null default '{
    "gp": {"exactPodium": 10, "fullPodium": 7, "topTwoExact": 5, "topTwoSwapped": 3, "winner": 2, "onPodium": 1},
    "sprint": {"winner": 2, "onPodium": 1, "podiumEnabled": false}
  }'::jsonb,
  -- moment zamknięcia typów
  gp_lock      public.gp_lock_at not null default 'qualifying',
  sprint_lock  public.sprint_lock_at not null default 'sprint_qualifying',
  created_at   timestamptz not null default now()
);

create table public.teams (
  season          int not null references public.seasons (year) on delete cascade,
  constructor_id  text not null,
  name            text not null,
  color           text not null default '#888888' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  primary key (season, constructor_id)
);

create table public.drivers (
  season          int not null references public.seasons (year) on delete cascade,
  code            text not null check (code ~ '^[A-Z]{3}$'),
  driver_id       text,
  given_name      text not null,
  family_name     text not null,
  constructor_id  text,
  -- kierowca startujący w wyścigach (rezerwowi domyślnie ukryci w formularzu)
  active          boolean not null default true,
  primary key (season, code),
  foreign key (season, constructor_id) references public.teams (season, constructor_id)
);

create table public.rounds (
  id                  bigint generated always as identity primary key,
  season              int not null references public.seasons (year) on delete cascade,
  round               int not null check (round > 0),
  name                text not null,
  country             text,
  locality            text,
  race_start          timestamptz not null,
  quali_start         timestamptz,
  sprint_start        timestamptz,
  sprint_quali_start  timestamptz,
  has_sprint          boolean generated always as (sprint_start is not null) stored,
  unique (season, round)
);

create table public.results (
  round_id    bigint not null references public.rounds (id) on delete cascade,
  event       public.event_kind not null,
  p1          text not null,
  p2          text,
  p3          text,
  source      public.result_source not null default 'api',
  updated_by  uuid references auth.users (id) on delete set null,
  updated_at  timestamptz not null default now(),
  primary key (round_id, event),
  check (event = 'sprint' or (p2 is not null and p3 is not null)),
  check (p1 <> coalesce(p2, '') and p1 <> coalesce(p3, '') and coalesce(p2, '-') <> coalesce(p3, '+'))
);

create table public.players (
  id            uuid primary key default gen_random_uuid(),
  display_name  text not null unique check (length(trim(display_name)) between 1 and 40),
  user_id       uuid unique references auth.users (id) on delete set null,
  role          public.player_role not null default 'player',
  created_at    timestamptz not null default now()
);

create table public.invites (
  code        text primary key default replace(gen_random_uuid()::text, '-', ''),
  -- opcjonalnie: zaproszenie dla istniejącego profilu (np. gracza z importu historii)
  player_id   uuid references public.players (id) on delete cascade,
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '14 days',
  used_at     timestamptz,
  used_by     uuid references auth.users (id) on delete set null
);

create table public.predictions (
  id                bigint generated always as identity primary key,
  player_id         uuid not null references public.players (id) on delete cascade,
  round_id          bigint not null references public.rounds (id) on delete cascade,
  event             public.event_kind not null,
  p1                text not null,
  p2                text,
  p3                text,
  -- kto wpisał typ: gracz, admin za gracza, import z arkusza
  origin            public.prediction_origin not null default 'player',
  entered_by        uuid references auth.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (player_id, round_id, event),
  -- GP: 3 różnych kierowców; sprint: tylko zwycięzca
  check (
    (event = 'gp' and p2 is not null and p3 is not null and p1 <> p2 and p1 <> p3 and p2 <> p3)
    or (event = 'sprint' and p2 is null and p3 is null)
  )
);

create index predictions_round_idx on public.predictions (round_id);
create index rounds_season_idx on public.rounds (season);

-- ---------------------------------------------------------------------
-- Funkcje pomocnicze (security definer: omijają RLS, więc nie zapętlają polityk)
-- ---------------------------------------------------------------------
create or replace function public.current_player_id()
returns uuid language sql stable security definer set search_path = public as $$
  select id from public.players where user_id = auth.uid()
$$;

create or replace function public.is_member()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.players where user_id = auth.uid())
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.players where user_id = auth.uid() and role = 'admin')
$$;

-- Moment zamknięcia typów dla rundy i rodzaju (wg ustawień sezonu).
create or replace function public.lock_time(p_round_id bigint, p_event public.event_kind)
returns timestamptz language sql stable security definer set search_path = public as $$
  select case
    when p_event = 'gp' then
      case s.gp_lock when 'qualifying' then coalesce(r.quali_start, r.race_start) else r.race_start end
    else
      case s.sprint_lock when 'sprint_qualifying' then coalesce(r.sprint_quali_start, r.sprint_start) else r.sprint_start end
  end
  from public.rounds r join public.seasons s on s.year = r.season
  where r.id = p_round_id
$$;

create or replace function public.is_locked(p_round_id bigint, p_event public.event_kind)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(now() >= public.lock_time(p_round_id, p_event), true)
$$;

-- ---------------------------------------------------------------------
-- Widok rund z czasami zamknięcia (frontend nie powiela logiki)
-- ---------------------------------------------------------------------
create view public.rounds_view with (security_invoker = true) as
select r.*,
       public.lock_time(r.id, 'gp') as gp_locks_at,
       case when r.has_sprint then public.lock_time(r.id, 'sprint') end as sprint_locks_at
from public.rounds r;

-- ---------------------------------------------------------------------
-- Triggery
-- ---------------------------------------------------------------------
-- Wspólna walidacja: kody kierowców istnieją w sezonie rundy, sprint tylko w rundzie ze sprintem.
create or replace function public.validate_codes(p_round_id bigint, p_event public.event_kind, variadic p_codes text[])
returns void language plpgsql stable security definer set search_path = public as $$
declare
  v_season int;
  v_has_sprint boolean;
  v_code text;
begin
  select season, has_sprint into v_season, v_has_sprint from public.rounds where id = p_round_id;
  if v_season is null then
    raise exception 'Nieznana runda %', p_round_id;
  end if;
  if p_event = 'sprint' and not v_has_sprint then
    raise exception 'Runda % nie ma sprintu', p_round_id;
  end if;
  foreach v_code in array p_codes loop
    if v_code is not null and not exists (select 1 from public.drivers where season = v_season and code = v_code) then
      raise exception 'Nieznany kierowca % w sezonie %', v_code, v_season;
    end if;
  end loop;
end $$;

-- Typy: blokada po zamknięciu (poza adminem), oznaczenie kto wpisał.
create or replace function public.predictions_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
begin
  if tg_op = 'UPDATE' and (new.player_id <> old.player_id or new.round_id <> old.round_id or new.event <> old.event) then
    raise exception 'Nie można zmienić gracza, rundy ani rodzaju typu';
  end if;

  new.p1 := upper(trim(new.p1));
  new.p2 := upper(trim(new.p2));
  new.p3 := upper(trim(new.p3));
  perform public.validate_codes(new.round_id, new.event, new.p1, new.p2, new.p3);

  if v_uid is null then
    -- klucz service_role (import / skrypty): zostawiamy origin z wiersza
    return new;
  end if;

  select user_id into v_owner from public.players where id = new.player_id;
  if v_owner is not distinct from v_uid then
    -- własny typ (także admina): obowiązuje termin zamknięcia
    if public.is_locked(new.round_id, new.event) then
      raise exception 'Typowanie zamknięte';
    end if;
    new.origin := 'player';
  elsif public.is_admin() then
    -- admin wpisuje typ za gracza (np. przysłany SMS-em), także po zamknięciu
    new.origin := 'admin';
  else
    raise exception 'Brak uprawnień';
  end if;
  new.entered_by := v_uid;
  if tg_op = 'UPDATE' then
    new.updated_at := now();
  end if;
  return new;
end $$;

create trigger predictions_guard
before insert or update on public.predictions
for each row execute function public.predictions_guard();

-- Usuwanie własnego typu po zamknięciu też jest zablokowane (admin może).
create or replace function public.predictions_delete_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() and public.is_locked(old.round_id, old.event) then
    raise exception 'Typowanie zamknięte';
  end if;
  return old;
end $$;

create trigger predictions_delete_guard
before delete on public.predictions
for each row execute function public.predictions_delete_guard();

-- Wyniki: korekta ręczna ma pierwszeństwo przed API.
create or replace function public.results_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.p1 := upper(trim(new.p1));
  new.p2 := upper(trim(new.p2));
  new.p3 := upper(trim(new.p3));
  if tg_op = 'UPDATE' and old.source = 'manual' and new.source = 'api' then
    -- API nie nadpisuje ręcznej korekty (cichy brak zmian)
    return null;
  end if;
  perform public.validate_codes(new.round_id, new.event, new.p1, new.p2, new.p3);
  if auth.uid() is not null then
    new.updated_by := auth.uid();
    new.source := 'manual';
  end if;
  new.updated_at := now();
  return new;
end $$;

create trigger results_guard
before insert or update on public.results
for each row execute function public.results_guard();

-- ---------------------------------------------------------------------
-- RPC
-- ---------------------------------------------------------------------
-- Przyjęcie zaproszenia: łączy konto z profilem gracza (istniejącym albo nowym).
create or replace function public.accept_invite(p_code text, p_display_name text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_inv public.invites;
  v_player uuid;
begin
  if v_uid is null then
    raise exception 'Musisz być zalogowany';
  end if;
  if exists (select 1 from public.players where user_id = v_uid) then
    return (select id from public.players where user_id = v_uid);
  end if;

  select * into v_inv from public.invites where code = p_code for update;
  if not found or v_inv.used_at is not null or v_inv.expires_at < now() then
    raise exception 'Zaproszenie jest nieważne lub zostało już użyte';
  end if;

  if v_inv.player_id is not null then
    update public.players set user_id = v_uid
    where id = v_inv.player_id and user_id is null
    returning id into v_player;
    if v_player is null then
      raise exception 'Ten profil gracza jest już połączony z innym kontem';
    end if;
  else
    if coalesce(trim(p_display_name), '') = '' then
      raise exception 'Podaj swoje imię';
    end if;
    insert into public.players (display_name, user_id) values (trim(p_display_name), v_uid)
    returning id into v_player;
  end if;

  update public.invites set used_at = now(), used_by = v_uid where code = p_code;
  return v_player;
end $$;

-- Podgląd zaproszenia przed zalogowaniem/przyjęciem (bez ujawniania danych innych osób).
create or replace function public.invite_info(p_code text)
returns table (valid boolean, player_name text)
language sql stable security definer set search_path = public as $$
  select (i.used_at is null and i.expires_at >= now()), p.display_name
  from public.invites i left join public.players p on p.id = i.player_id
  where i.code = p_code
$$;

-- Kto już wytypował rundę (bez treści typu) – widoczne dla członków ligi przed zamknięciem.
create or replace function public.prediction_status(p_round_id bigint)
returns table (player_id uuid, event public.event_kind, updated_at timestamptz)
language sql stable security definer set search_path = public as $$
  select pr.player_id, pr.event, pr.updated_at
  from public.predictions pr
  where pr.round_id = p_round_id and public.is_member()
$$;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.seasons enable row level security;
alter table public.teams enable row level security;
alter table public.drivers enable row level security;
alter table public.rounds enable row level security;
alter table public.results enable row level security;
alter table public.players enable row level security;
alter table public.invites enable row level security;
alter table public.predictions enable row level security;

-- Dane sezonu: czytają członkowie ligi, zmienia admin.
do $$
declare t text;
begin
  foreach t in array array['seasons', 'teams', 'drivers', 'rounds', 'results'] loop
    execute format('create policy %I on public.%I for select to authenticated using (public.is_member())', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.is_admin())', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.is_admin()) with check (public.is_admin())', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.is_admin())', t || '_delete', t);
  end loop;
end $$;

-- Gracze: czytają członkowie; zmienia admin.
create policy players_select on public.players for select to authenticated using (public.is_member());
create policy players_insert on public.players for insert to authenticated with check (public.is_admin());
create policy players_update on public.players for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy players_delete on public.players for delete to authenticated using (public.is_admin());

-- Zaproszenia: tylko admin (gracz przyjmuje przez accept_invite).
create policy invites_admin on public.invites for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Typy:
--  * swoje widzę zawsze, admin widzi wszystkie,
--  * cudze widzę dopiero po zamknięciu typowania,
--  * zapis: swoje przed zamknięciem (trigger), admin za każdego i zawsze.
create policy predictions_select on public.predictions for select to authenticated using (
  player_id = public.current_player_id()
  or public.is_admin()
  or (public.is_member() and public.is_locked(round_id, event))
);
create policy predictions_insert on public.predictions for insert to authenticated with check (
  public.is_admin()
  or (player_id = public.current_player_id() and not public.is_locked(round_id, event))
);
create policy predictions_update on public.predictions for update to authenticated
  using (public.is_admin() or (player_id = public.current_player_id() and not public.is_locked(round_id, event)))
  with check (public.is_admin() or (player_id = public.current_player_id() and not public.is_locked(round_id, event)));
create policy predictions_delete on public.predictions for delete to authenticated using (
  public.is_admin()
  or (player_id = public.current_player_id() and not public.is_locked(round_id, event))
);

-- Uprawnienia: anon nic nie widzi; funkcje dostępne dla zalogowanych.
revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from anon, public;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on function public.current_player_id(), public.is_member(), public.is_admin(),
  public.lock_time(bigint, public.event_kind), public.is_locked(bigint, public.event_kind),
  public.accept_invite(text, text), public.prediction_status(bigint) to authenticated;
-- podgląd zaproszenia przed zalogowaniem
grant execute on function public.invite_info(text) to anon, authenticated;
