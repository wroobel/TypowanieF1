import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ErrorBox, Section } from '../components/ui';
import { supabase } from '../lib/supabase';

/** Zmiana własnego hasła przez zalogowanego gracza. */
export function PasswordPage() {
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (pw !== pw2) return setError('Hasła się różnią.');
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) setError(error.message);
    else {
      setDone(true);
      setPw('');
      setPw2('');
    }
  };

  return (
    <div className="space-y-4">
      <Link to="/" className="muted">
        ← Rundy
      </Link>
      <Section title="Zmiana hasła">
        <form onSubmit={submit} className="space-y-3">
          <div>
            <label className="label" htmlFor="pw">
              Nowe hasło (min. 6 znaków)
            </label>
            <input id="pw" className="input" type="password" autoComplete="new-password" minLength={6} required value={pw} onChange={(e) => setPw(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="pw2">
              Powtórz hasło
            </label>
            <input id="pw2" className="input" type="password" autoComplete="new-password" minLength={6} required value={pw2} onChange={(e) => setPw2(e.target.value)} />
          </div>
          <button className="btn-primary w-full" disabled={busy || pw.length < 6}>
            Zmień hasło
          </button>
          {done && <p className="text-sm text-emerald-600">Hasło zmienione.</p>}
          {error && <ErrorBox error={error} />}
        </form>
      </Section>
    </div>
  );
}
