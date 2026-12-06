import type { ReactNode } from 'react';
import type { RoundStatus } from '../lib/rounds';

export function StatusBadge({ status }: { status: RoundStatus }) {
  const cls = {
    otwarte: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200',
    zamknięte: 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200',
    rozliczone: 'bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
  }[status];
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls}`}>{status}</span>;
}

export function Loading({ label = 'Ładowanie…' }: { label?: string }) {
  return <p className="muted py-8 text-center">{label}</p>;
}

export function ErrorBox({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <p className="rounded-xl bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950/50 dark:text-red-200">
      {error instanceof Error ? error.message : String(error)}
    </p>
  );
}

export function Section({ title, children, right }: { title: ReactNode; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="card space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}
