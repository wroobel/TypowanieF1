/**
 * Zakłada konta graczy (logowanie imieniem i hasłem) i łączy je z profilami w tabeli players.
 *
 *   PLAYERS_PASSWORD=... npm run create-users -- "Ala,Bartek,Paweł:admin"
 *
 * - „:admin” przy imieniu nadaje rolę admina,
 * - gracz o tym imieniu (np. z importu arkusza) jest używany ponownie, inaczej powstaje nowy,
 * - istniejące konto: hasło NIE jest zmieniane, chyba że podasz --reset-password,
 * - hasło tylko ze zmiennej środowiskowej (GitHub Secret lub .env), nigdy w repozytorium.
 */
import { loginEmail } from '../src/lib/login';
import { adminClient, must, mustMaybe } from './lib/supabase-admin';

export function parsePlayers(spec: string): { name: string; admin: boolean }[] {
  return spec
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const [name, flag] = s.split(':').map((x) => x.trim());
      return { name, admin: flag?.toLowerCase() === 'admin' };
    });
}

async function main() {
  const spec = process.argv.slice(2).find((a) => !a.startsWith('--'));
  const resetPassword = process.argv.includes('--reset-password');
  const password = process.env.PLAYERS_PASSWORD;
  if (!spec) throw new Error('Podaj graczy, np. "Ala,Bartek,Paweł:admin"');
  if (!password || password.length < 6) throw new Error('Ustaw PLAYERS_PASSWORD (min. 6 znaków).');

  const db = adminClient();
  const { data: list, error } = await db.auth.admin.listUsers({ perPage: 1000 });
  if (error) throw new Error(`lista kont: ${error.message}`);
  const byEmail = new Map(list.users.map((u) => [u.email?.toLowerCase(), u]));

  for (const { name, admin } of parsePlayers(spec)) {
    const email = loginEmail(name);
    let user = byEmail.get(email);
    if (!user) {
      const res = await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { display_name: name } });
      if (res.error) throw new Error(`konto ${name}: ${res.error.message}`);
      user = res.data.user;
      console.log(`${name}: utworzono konto`);
    } else if (resetPassword) {
      const res = await db.auth.admin.updateUserById(user.id, { password });
      if (res.error) throw new Error(`hasło ${name}: ${res.error.message}`);
      console.log(`${name}: konto istnieje, ustawiono nowe hasło`);
    } else {
      console.log(`${name}: konto istnieje (hasło bez zmian)`);
    }

    const player = mustMaybe(await db.from('players').select('id, user_id').eq('display_name', name).maybeSingle(), `gracz ${name}`);
    const role = admin ? 'admin' : 'player';
    if (player) {
      if (player.user_id && player.user_id !== user.id) throw new Error(`Profil ${name} jest połączony z innym kontem.`);
      must(await db.from('players').update({ user_id: user.id, role }).eq('id', player.id), `aktualizacja gracza ${name}`);
    } else {
      must(await db.from('players').insert({ display_name: name, user_id: user.id, role }), `tworzenie gracza ${name}`);
    }
    console.log(`${name}: profil gracza połączony (${admin ? 'admin' : 'gracz'})`);
  }
  console.log('Gotowe. Logowanie: imię + hasło.');
}

if (process.argv[1]?.endsWith('create-users.ts')) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
