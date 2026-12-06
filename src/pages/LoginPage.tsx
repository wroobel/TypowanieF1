import { useState } from 'react';
import { ErrorBox } from '../components/ui';
import { appUrl, supabase } from '../lib/supabase';

/**
 * Logowanie magic linkiem. W mailu jest też 6-cyfrowy kod – przydaje się, gdy link
 * otworzy się w innej przeglądarce niż ta, w której prosiliśmy o logowanie (częste na telefonie).
 */
export function LoginPage({ intro }: { intro?: string }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: appUrl(), shouldCreateUser: true },
    });
    setBusy(false);
    if (error) setError(error);
    else setSent(true);
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
    setBusy(false);
    if (error) setError(error);
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-6">
      <div className="text-center">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-f1 text-xl font-black text-white">F1</div>
        <h1 className="text-2xl font-bold">Typowanie F1</h1>
        {intro && <p className="muted mt-2">{intro}</p>}
      </div>

      {!sent ? (
        <form onSubmit={send} className="card space-y-3">
          <label className="label" htmlFor="email">
            Adres e-mail
          </label>
          <input
            id="email"
            className="input"
            type="email"
            autoComplete="email"
            inputMode="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <button className="btn-primary w-full" disabled={busy}>
            {busy ? 'Wysyłam…' : 'Wyślij link do logowania'}
          </button>
          <ErrorBox error={error} />
        </form>
      ) : (
        <form onSubmit={verify} className="card space-y-3">
          <p>
            Wysłaliśmy wiadomość na <b>{email}</b>. Kliknij link w mailu albo wpisz kod z wiadomości.
          </p>
          <label className="label" htmlFor="code">
            Kod z maila
          </label>
          <input
            id="code"
            className="input text-center font-mono text-2xl tracking-widest"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={10}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          />
          <button className="btn-primary w-full" disabled={busy || code.length < 6}>
            Zaloguj kodem
          </button>
          <button type="button" className="btn-secondary w-full" onClick={() => setSent(false)}>
            Zmień adres
          </button>
          <ErrorBox error={error} />
        </form>
      )}
    </div>
  );
}
