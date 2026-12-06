import { useState } from 'react';
import { ErrorBox } from '../components/ui';
import { loginEmail } from '../lib/login';
import { supabase } from '../lib/supabase';

const LAST_NAME_KEY = 'typowanie-f1-last-name';

/** Logowanie imieniem i hasłem (konta zakłada admin – patrz README). */
export function LoginPage() {
  const [name, setName] = useState(() => localStorage.getItem(LAST_NAME_KEY) ?? '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: loginEmail(name), password });
    setBusy(false);
    if (error) {
      setError(error.message === 'Invalid login credentials' ? 'Nieprawidłowe imię lub hasło.' : error.message);
    } else {
      localStorage.setItem(LAST_NAME_KEY, name.trim());
    }
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-6">
      <div className="text-center">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-f1 text-xl font-black text-white">F1</div>
        <h1 className="text-2xl font-bold">Typowanie F1</h1>
      </div>
      <form onSubmit={submit} className="card space-y-3">
        <div>
          <label className="label" htmlFor="name">
            Imię
          </label>
          <input
            id="name"
            className="input"
            autoComplete="username"
            autoCapitalize="words"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor="password">
            Hasło
          </label>
          <input
            id="password"
            className="input"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <button className="btn-primary w-full" disabled={busy || !name.trim() || !password}>
          {busy ? 'Loguję…' : 'Zaloguj'}
        </button>
        {error && <ErrorBox error={error} />}
      </form>
    </div>
  );
}
