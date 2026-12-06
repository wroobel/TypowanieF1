-- Testy RLS i triggerów. Uruchamiane na lokalnym Postgresie z 00_supabase_stub.sql
-- (skrypt: npm run test:db). Każdy test kończy się błędem, jeśli warunek nie jest spełniony.
\set ON_ERROR_STOP 1
\set QUIET 1

-- Pomocnicze: przełączenie na użytkownika
create or replace function pg_temp.login(p_uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_uid, ''), true);
  if p_uid is null then
    execute 'set local role anon';
  else
    execute 'set local role authenticated';
  end if;
end $$;

-- klucz service_role: brak użytkownika w JWT, RLS pominięte
create or replace function pg_temp.service() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  execute 'set local role service_role';
end $$;

create or replace function pg_temp.expect_error(p_sql text, p_msg text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    raise notice 'ok: % (%)', p_msg, sqlerrm;
    return;
  end;
  raise exception 'OCZEKIWANO BŁĘDU: %', p_msg;
end $$;

create or replace function pg_temp.check(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin
  if not coalesce(p_ok, false) then raise exception 'NIEZALICZONE: %', p_msg; end if;
  raise notice 'ok: %', p_msg;
end $$;

-- ------------------------------------------------------------- dane
insert into auth.users values
  ('00000000-0000-0000-0000-00000000000a', 'admin@x'),
  ('00000000-0000-0000-0000-00000000000b', 'b@x'),
  ('00000000-0000-0000-0000-00000000000c', 'c@x'),
  ('00000000-0000-0000-0000-00000000000d', 'obcy@x'),
  ('00000000-0000-0000-0000-00000000000f', 'nowy@x');

insert into seasons (year) values (2026);
insert into teams values (2026, 'mercedes', 'Mercedes', '#27F4D2'), (2026, 'mclaren', 'McLaren', '#FF8000');
insert into drivers (season, code, given_name, family_name, constructor_id) values
  (2026, 'ANT', 'Kimi', 'Antonelli', 'mercedes'), (2026, 'RUS', 'George', 'Russell', 'mercedes'),
  (2026, 'PIA', 'Oscar', 'Piastri', 'mclaren'), (2026, 'NOR', 'Lando', 'Norris', 'mclaren'),
  (2026, 'LEC', 'Charles', 'Leclerc', null), (2026, 'VER', 'Max', 'Verstappen', null);

-- R1: otwarta (sprint też), R2: kwalifikacje były, wyścig jutro, R3: rozegrana
insert into rounds (season, round, name, race_start, quali_start, sprint_start, sprint_quali_start) overriding system value
select 2026, 1, 'Otwarta', now() + interval '3 days', now() + interval '2 days', now() + interval '2 days', now() + interval '1 day';
insert into rounds (season, round, name, race_start, quali_start)
select 2026, 2, 'Zamknięta', now() + interval '1 day', now() - interval '1 day';
insert into rounds (season, round, name, race_start, quali_start)
select 2026, 3, 'Rozegrana', now() - interval '10 days', now() - interval '11 days';

insert into players (id, display_name, user_id, role) values
  ('10000000-0000-0000-0000-00000000000a', 'Admin', '00000000-0000-0000-0000-00000000000a', 'admin'),
  ('10000000-0000-0000-0000-00000000000b', 'Bea', '00000000-0000-0000-0000-00000000000b', 'player'),
  ('10000000-0000-0000-0000-00000000000c', 'Cez', '00000000-0000-0000-0000-00000000000c', 'player'),
  ('10000000-0000-0000-0000-00000000000e', 'Ewa (bez konta)', null, 'player');

insert into predictions (player_id, round_id, event, p1, p2, p3, origin) values
  ('10000000-0000-0000-0000-00000000000b', 1, 'gp', 'ANT', 'PIA', 'LEC', 'import'),
  ('10000000-0000-0000-0000-00000000000c', 1, 'gp', 'RUS', 'PIA', 'LEC', 'import'),
  ('10000000-0000-0000-0000-00000000000b', 2, 'gp', 'ANT', 'PIA', 'LEC', 'import'),
  ('10000000-0000-0000-0000-00000000000c', 2, 'gp', 'NOR', 'PIA', 'LEC', 'import');

-- ------------------------------------------------------------- klucz serwisowy
begin;
select pg_temp.service();
select pg_temp.check((select count(*) from seasons) = 1 and (select count(*) from players) = 4 and (select count(*) from predictions) = 4
  and (select count(*) from rounds_view) = 3 and (select count(*) from drivers) = 6 and (select count(*) from teams) = 2
  and (select count(*) from invites) = 0 and (select count(*) from results) = 0, 'klucz serwisowy czyta wszystkie tabele');
insert into seasons (year) values (2027);
update players set role = 'player' where display_name = 'Bea';
select pg_temp.check(true, 'klucz serwisowy zapisuje (sezon, gracze)');
rollback;

-- ------------------------------------------------------------- widoczność typów
begin;
select pg_temp.login('00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select count(*) from predictions where round_id = 1) = 1, 'gracz widzi tylko swój typ w otwartej rundzie');
select pg_temp.check((select player_id from predictions where round_id = 1) = '10000000-0000-0000-0000-00000000000b', 'widoczny typ to typ gracza');
select pg_temp.check((select count(*) from predictions where round_id = 2) = 2, 'po zamknięciu gracz widzi typy wszystkich');
select pg_temp.check((select count(*) from prediction_status(1)) = 2, 'prediction_status pokazuje, kto już typował (bez treści)');
rollback;

begin;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select count(*) from predictions where round_id = 1) = 2, 'admin widzi wszystkie typy przed zamknięciem');
rollback;

begin;
select pg_temp.login('00000000-0000-0000-0000-00000000000d');
select pg_temp.check((select count(*) from predictions) = 0, 'zalogowany spoza ligi nie widzi typów');
select pg_temp.check((select count(*) from rounds) = 0, 'zalogowany spoza ligi nie widzi rund');
select pg_temp.check((select count(*) from players) = 0, 'zalogowany spoza ligi nie widzi graczy');
rollback;

begin;
select pg_temp.login(null);
select pg_temp.expect_error('select * from predictions', 'anon nie ma dostępu do typów');
rollback;

-- ------------------------------------------------------------- zapis typów przez gracza
begin;
select pg_temp.login('00000000-0000-0000-0000-00000000000b');
update predictions set p1 = 'NOR' where round_id = 1 and player_id = '10000000-0000-0000-0000-00000000000b';
select pg_temp.check((select p1 from predictions where round_id = 1) = 'NOR', 'gracz zmienia swój typ przed zamknięciem');
select pg_temp.check((select origin from predictions where round_id = 1) = 'player', 'origin = player po edycji przez gracza');
insert into predictions (player_id, round_id, event, p1) values ('10000000-0000-0000-0000-00000000000b', 1, 'sprint', ' ant ');
select pg_temp.check((select p1 from predictions where round_id = 1 and event = 'sprint') = 'ANT', 'typ sprintu zapisany, kod przycięty i wielkimi literami');
rollback;

begin;
select pg_temp.login('00000000-0000-0000-0000-00000000000b');
update predictions set p1 = 'NOR' where round_id = 2 and player_id = '10000000-0000-0000-0000-00000000000b';
delete from predictions where round_id = 2 and player_id = '10000000-0000-0000-0000-00000000000b';
update players set role = 'admin' where user_id = auth.uid();
reset role;
select pg_temp.check((select p1 from predictions where round_id = 2 and player_id = '10000000-0000-0000-0000-00000000000b') = 'ANT', 'gracz nie zmieni ani nie usunie typu po zamknięciu');
select pg_temp.check((select role from players where id = '10000000-0000-0000-0000-00000000000b') = 'player', 'gracz nie nada sobie roli admina');
rollback;

begin;
select pg_temp.login('00000000-0000-0000-0000-00000000000b');
select pg_temp.expect_error($$insert into predictions (player_id, round_id, event, p1, p2, p3) values ('10000000-0000-0000-0000-00000000000b', 3, 'gp', 'ANT', 'PIA', 'LEC')$$, 'gracz nie doda typu po zamknięciu');
select pg_temp.expect_error($$insert into predictions (player_id, round_id, event, p1, p2, p3) values ('10000000-0000-0000-0000-00000000000c', 3, 'gp', 'ANT', 'PIA', 'LEC')$$, 'gracz nie doda typu za kogoś innego');
select pg_temp.expect_error($$insert into predictions (player_id, round_id, event, p1, p2, p3) values ('10000000-0000-0000-0000-00000000000b', 1, 'gp', 'ANT', 'ANT', 'LEC') on conflict (player_id, round_id, event) do update set p2 = excluded.p2$$, 'ten sam kierowca dwa razy');
select pg_temp.expect_error($$update predictions set p3 = 'XYZ' where round_id = 1$$, 'nieznany kierowca');
select pg_temp.expect_error($$insert into predictions (player_id, round_id, event, p1) values ('10000000-0000-0000-0000-00000000000b', 2, 'sprint', 'ANT')$$, 'sprint w rundzie bez sprintu');
select pg_temp.expect_error($$update predictions set player_id = '10000000-0000-0000-0000-00000000000c' where round_id = 1$$, 'zmiana gracza w typie');
rollback;

-- ------------------------------------------------------------- admin
begin;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
insert into predictions (player_id, round_id, event, p1, p2, p3) values ('10000000-0000-0000-0000-00000000000e', 2, 'gp', 'RUS', 'ANT', 'VER');
select pg_temp.check((select origin from predictions where round_id = 2 and player_id = '10000000-0000-0000-0000-00000000000e') = 'admin', 'admin wpisuje typ za gracza po zamknięciu, origin = admin');
update predictions set p1 = 'VER', p3 = 'RUS' where round_id = 2 and player_id = '10000000-0000-0000-0000-00000000000c';
select pg_temp.check((select origin from predictions where round_id = 2 and player_id = '10000000-0000-0000-0000-00000000000c') = 'admin', 'admin poprawia typ gracza, origin = admin');
select pg_temp.check((select entered_by from predictions where round_id = 2 and player_id = '10000000-0000-0000-0000-00000000000c') = '00000000-0000-0000-0000-00000000000a', 'entered_by = admin');
select pg_temp.expect_error($$insert into predictions (player_id, round_id, event, p1, p2, p3) values ('10000000-0000-0000-0000-00000000000a', 2, 'gp', 'RUS', 'ANT', 'VER')$$, 'admin nie typuje za siebie po zamknięciu');
rollback;

-- ------------------------------------------------------------- wyniki
begin;
select pg_temp.login('00000000-0000-0000-0000-00000000000b');
select pg_temp.expect_error($$insert into results (round_id, event, p1, p2, p3) values (3, 'gp', 'ANT', 'PIA', 'LEC')$$, 'gracz nie wpisze wyniku');
rollback;

begin;
-- service_role (skrypt pobierający wyniki): source = api
select pg_temp.service();
insert into results (round_id, event, p1, p2, p3) values (3, 'gp', 'ANT', 'PIA', 'LEC');
reset role;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
update results set p3 = 'NOR' where round_id = 3 and event = 'gp';
select pg_temp.check((select source from results where round_id = 3) = 'manual', 'korekta admina oznaczona jako manual');
reset role;
select pg_temp.service();
insert into results (round_id, event, p1, p2, p3, source) values (3, 'gp', 'ANT', 'PIA', 'LEC', 'api')
  on conflict (round_id, event) do update set p1 = excluded.p1, p2 = excluded.p2, p3 = excluded.p3, source = excluded.source;
select pg_temp.check((select p3 || source::text from results where round_id = 3) = 'NORmanual', 'API nie nadpisuje korekty ręcznej');
reset role;
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
delete from results where round_id = 3;
reset role;
select pg_temp.service();
insert into results (round_id, event, p1, p2, p3) values (3, 'gp', 'ANT', 'PIA', 'LEC');
select pg_temp.check((select p3 || source::text from results where round_id = 3) = 'LECapi', 'po usunięciu korekty API znów zapisuje wynik');
rollback;

-- ------------------------------------------------------------- ustawienie zamknięcia
begin;
update seasons set gp_lock = 'race' where year = 2026;
select pg_temp.login('00000000-0000-0000-0000-00000000000b');
update predictions set p1 = 'NOR' where round_id = 2 and player_id = '10000000-0000-0000-0000-00000000000b';
select pg_temp.check((select p1 from predictions where round_id = 2 and player_id = '10000000-0000-0000-0000-00000000000b') = 'NOR', 'gp_lock = race: można typować po kwalifikacjach');
select pg_temp.check((select count(*) from predictions where round_id = 2) = 1, 'gp_lock = race: cudze typy znów ukryte');
select pg_temp.check((select gp_locks_at > now() from rounds_view where round = 2), 'rounds_view pokazuje nowy czas zamknięcia');
rollback;

-- ------------------------------------------------------------- zaproszenia
begin;
insert into invites (code, player_id) values ('ZAPROSZENIE-EWA', '10000000-0000-0000-0000-00000000000e');
insert into invites (code) values ('ZAPROSZENIE-NOWY');
insert into invites (code, expires_at) values ('STARE', now() - interval '1 day');
select pg_temp.login(null);
select pg_temp.check((select player_name from invite_info('ZAPROSZENIE-EWA')) = 'Ewa (bez konta)', 'invite_info dla niezalogowanego');
reset role;
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
select pg_temp.expect_error($$select accept_invite('STARE')$$, 'przeterminowane zaproszenie');
select pg_temp.check(accept_invite('ZAPROSZENIE-EWA') = '10000000-0000-0000-0000-00000000000e', 'zaproszenie łączy konto z istniejącym profilem');
select pg_temp.check(is_member(), 'po przyjęciu zaproszenia użytkownik jest członkiem');
select pg_temp.check((select count(*) from predictions where round_id = 1) = 0, 'nowy członek nie widzi cudzych typów otwartej rundy');
reset role;
select pg_temp.login('00000000-0000-0000-0000-00000000000d');
select pg_temp.expect_error($$select accept_invite('ZAPROSZENIE-EWA')$$, 'zaproszenie jednorazowe');
select pg_temp.expect_error($$select accept_invite('ZAPROSZENIE-NOWY', '  ')$$, 'nowy gracz musi podać imię');
select pg_temp.check(accept_invite('ZAPROSZENIE-NOWY', 'Dawid') is not null, 'nowy gracz z zaproszenia ogólnego');
rollback;

\echo 'Wszystkie testy RLS zaliczone.'
