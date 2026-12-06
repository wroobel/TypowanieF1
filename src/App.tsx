import { lazy, Suspense, useEffect } from 'react';
import { HashRouter, Navigate, NavLink, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { Loading } from './components/ui';
import { pendingInvite, useAuth } from './lib/auth';
import { useSeason } from './lib/season';
import { supabaseConfigured } from './lib/supabase';
import { InvitePage } from './pages/InvitePage';
import { LoginPage } from './pages/LoginPage';
import { RoundPage } from './pages/RoundPage';
import { RoundsPage } from './pages/RoundsPage';

// Ranking (wykres) i panel admina ładowane osobno – szybszy start na telefonie.
const RankingPage = lazy(() => import('./pages/RankingPage').then((m) => ({ default: m.RankingPage })));
const AdminPage = lazy(() => import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })));

// HashRouter: adresy #/runda/12 działają po odświeżeniu i z linku na GitHub Pages.
export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/zaproszenie/:code" element={<InviteRoute />} />
        <Route path="*" element={<Protected />} />
      </Routes>
    </HashRouter>
  );
}

function InviteRoute() {
  const { code } = useParams();
  const { loading } = useAuth();
  if (loading) return <Loading />;
  return <InvitePage code={code!} />;
}

function Protected() {
  const { session, loading, me, meLoading } = useAuth();
  const navigate = useNavigate();
  const invite = pendingInvite();

  // Po zalogowaniu z linku w mailu wracamy na stronę główną – dokończ przyjmowanie zaproszenia.
  useEffect(() => {
    if (session && !meLoading && !me && invite) navigate(`/zaproszenie/${invite}`, { replace: true });
  }, [session, me, meLoading, invite, navigate]);

  if (!supabaseConfigured) {
    return <p className="card m-4">Brak konfiguracji Supabase (VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY).</p>;
  }
  if (loading || meLoading) return <Loading />;
  if (!session) return <LoginPage />;
  if (!me) return <NoAccess />;
  return <Shell />;
}

function NoAccess() {
  const { session, signOut } = useAuth();
  return (
    <div className="mx-auto max-w-sm space-y-3 p-6">
      <div className="card space-y-2">
        <h1 className="text-xl font-bold">Brak dostępu do ligi</h1>
        <p className="muted">
          Jesteś zalogowany jako {session?.user.email}, ale to konto nie należy jeszcze do ligi. Poproś admina o link z zaproszeniem.
        </p>
        <button className="btn-secondary w-full" onClick={signOut}>
          Wyloguj
        </button>
      </div>
    </div>
  );
}

function Shell() {
  const { me, isAdmin, signOut } = useAuth();
  const { year, years, setYear } = useSeason();
  const nav = 'flex flex-1 flex-col items-center justify-center gap-0.5 py-2 text-xs font-semibold';
  const navCls = ({ isActive }: { isActive: boolean }) => `${nav} ${isActive ? 'text-f1' : 'text-zinc-500'}`;

  return (
    <div className="mx-auto min-h-dvh max-w-2xl pb-24">
      <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-zinc-200 bg-zinc-50/90 px-4 py-3 backdrop-blur dark:border-zinc-800 dark:bg-[#0b0d12]/90">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-f1 text-sm font-black text-white">F1</div>
        <select
          aria-label="Sezon"
          className="rounded-lg bg-transparent text-lg font-bold"
          value={year ?? ''}
          onChange={(e) => setYear(Number(e.target.value))}
        >
          {years.map((y) => (
            <option key={y} value={y}>
              Sezon {y}
            </option>
          ))}
        </select>
        <div className="ml-auto text-right text-sm">
          <div className="font-semibold">{me?.display_name}</div>
          <button className="text-zinc-500 underline" onClick={signOut}>
            wyloguj
          </button>
        </div>
      </header>

      <main className="p-4">
        <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<RoundsPage />} />
          <Route path="/runda/:id" element={<RoundPage year={year} />} />
          <Route path="/ranking" element={<RankingPage />} />
          {isAdmin && <Route path="/admin" element={<AdminPage />} />}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </Suspense>
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-10 border-t border-zinc-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/95">
        <div className="mx-auto flex max-w-2xl">
          <NavLink to="/" end className={navCls}>
            <span className="text-xl">🏁</span>Rundy
          </NavLink>
          <NavLink to="/ranking" className={navCls}>
            <span className="text-xl">🏆</span>Ranking
          </NavLink>
          {isAdmin && (
            <NavLink to="/admin" className={navCls}>
              <span className="text-xl">⚙️</span>Admin
            </NavLink>
          )}
        </div>
      </nav>
    </div>
  );
}
