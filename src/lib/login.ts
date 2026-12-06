/**
 * Logowanie imieniem i hasłem. Supabase wymaga adresu e-mail, więc każde konto ma
 * techniczny adres wyliczany z imienia (nikt go nie wpisuje i nie dostaje na niego poczty).
 * Ta sama funkcja jest używana przez skrypt zakładający konta (scripts/create-users.ts).
 */
export const LOGIN_DOMAIN = 'typowanie-f1.example';

export function loginSlug(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '');
}

export const loginEmail = (name: string) => `${loginSlug(name)}@${LOGIN_DOMAIN}`;
