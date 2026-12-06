import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ErrorBox, Loading } from '../components/ui';
import { clearInvite, rememberInvite, useAuth } from '../lib/auth';
import { supabase } from '../lib/supabase';
import { LoginPage } from './LoginPage';

/** Dołączenie do ligi przez link z zaproszeniem: #/zaproszenie/<kod> */
export function InvitePage({ code }: { code: string }) {
  const { session, me } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => rememberInvite(code), [code]);

  const info = useQuery({
    queryKey: ['invite', code],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('invite_info', { p_code: code });
      if (error) throw error;
      return (data as { valid: boolean; player_name: string | null }[])[0] ?? null;
    },
  });

  useEffect(() => {
    if (me) {
      clearInvite();
      navigate('/', { replace: true });
    }
  }, [me, navigate]);

  if (info.isLoading) return <Loading />;
  if (!info.data?.valid) {
    clearInvite();
    return (
      <div className="mx-auto max-w-sm p-6">
        <div className="card space-y-2">
          <h1 className="text-xl font-bold">Zaproszenie nieważne</h1>
          <p className="muted">Link wygasł albo został już użyty. Poproś admina o nowy.</p>
        </div>
      </div>
    );
  }

  const greeting = info.data.player_name ? `Zaproszenie dla: ${info.data.player_name}.` : 'Zaproszenie do ligi.';
  if (!session) return <LoginPage intro={`${greeting} Zaloguj się, żeby dołączyć.`} />;

  const accept = async () => {
    setBusy(true);
    setError(null);
    const { error } = await supabase.rpc('accept_invite', { p_code: code, p_display_name: name || null });
    setBusy(false);
    if (error) setError(error);
    else {
      clearInvite();
      await qc.invalidateQueries();
      navigate('/', { replace: true });
    }
  };

  return (
    <div className="mx-auto max-w-sm space-y-4 p-6">
      <div className="card space-y-3">
        <h1 className="text-xl font-bold">Dołącz do ligi</h1>
        <p>{greeting}</p>
        {!info.data.player_name && (
          <div>
            <label className="label" htmlFor="name">
              Twoje imię (widoczne w rankingu)
            </label>
            <input id="name" className="input" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
        )}
        <button className="btn-primary w-full" disabled={busy || (!info.data.player_name && !name.trim())} onClick={accept}>
          Dołączam
        </button>
        <ErrorBox error={error} />
      </div>
    </div>
  );
}
