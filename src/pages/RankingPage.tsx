import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ErrorBox, Loading, Section } from '../components/ui';
import { useAuth } from '../lib/auth';
import { useSeasonData } from '../lib/data';
import { seasonStandings } from '../lib/rounds';
import { useSeason } from '../lib/season';

// Paleta rozróżnialna w jasnym i ciemnym motywie
const COLORS = ['#e10600', '#2563eb', '#16a34a', '#d97706', '#9333ea', '#0891b2', '#db2777', '#65a30d'];

export function RankingPage() {
  const { year } = useSeason();
  const { me } = useAuth();
  const q = useSeasonData(year);
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return null;
  const { rounds, results, predictions, players, season } = q.data;

  const standings = seasonStandings(rounds, results, predictions, players.map((p) => p.id), season.scoring);
  const name = new Map(players.map((p) => [p.id, p.display_name]));
  const sorted = [...standings].sort((a, b) => b.total - a.total || b.tens - a.tens || b.gpWinnersHit - a.gpWinnersHit);
  const settled = standings[0]?.cumulative.length ?? 0;

  // Wykres: wiersz na rundę, kolumna na gracza
  const roundName = new Map(rounds.map((r) => [r.round, r.name.replace(' Grand Prix', '')]));
  const chart = (standings[0]?.cumulative ?? []).map((c, i) => {
    const row: Record<string, number | string> = { round: c.round, label: roundName.get(c.round) ?? String(c.round) };
    for (const s of standings) row[s.playerId] = s.cumulative[i].total;
    return row;
  });

  return (
    <div className="space-y-4">
      <Section title={`Ranking ${year}`} right={<span className="muted">rozliczone rundy: {settled}</span>}>
        <table className="w-full text-left">
          <thead className="muted">
            <tr>
              <th className="py-1 font-medium">#</th>
              <th className="py-1 font-medium">Gracz</th>
              <th className="py-1 text-right font-medium">Pkt</th>
              <th className="py-1 text-right font-medium" title="Trafieni zwycięzcy GP (sprint)">
                Zwyc.
              </th>
              <th className="py-1 text-right font-medium" title="Podium w dokładnej kolejności">
                „10”
              </th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((s, i) => (
              <tr key={s.playerId} className={`border-t border-zinc-200 dark:border-zinc-800 ${s.playerId === me?.id ? 'font-semibold' : ''}`}>
                <td className="py-2">{i + 1}</td>
                <td className="py-2">{name.get(s.playerId)}</td>
                <td className="py-2 text-right text-lg font-bold">{s.total}</td>
                <td className="py-2 text-right">
                  {s.gpWinnersHit}
                  {s.sprintWinnersHit ? <span className="muted"> ({s.sprintWinnersHit})</span> : null}
                </td>
                <td className="py-2 text-right">{s.tens}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted">„Zwyc.” – trafieni zwycięzcy GP (w nawiasie sprintów); „10” – podium w dokładnej kolejności.</p>
      </Section>

      {chart.length > 0 && (
        <Section title="Punkty skumulowane">
          <div className="h-72 w-full">
            <ResponsiveContainer>
              <LineChart data={chart} margin={{ left: -20, right: 8, top: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="currentColor" strokeOpacity={0.15} />
                <XAxis dataKey="round" tick={{ fontSize: 12, fill: 'currentColor' }} />
                <YAxis tick={{ fontSize: 12, fill: 'currentColor' }} allowDecimals={false} />
                <Tooltip
                  labelFormatter={(_, p) => (p?.[0]?.payload as { label?: string })?.label ?? ''}
                  contentStyle={{ borderRadius: 12, color: '#111' }}
                />
                <Legend />
                {sorted.map((s, i) => (
                  <Line
                    key={s.playerId}
                    type="monotone"
                    dataKey={s.playerId}
                    name={name.get(s.playerId)}
                    stroke={COLORS[i % COLORS.length]}
                    strokeWidth={2.5}
                    dot={false}
                    isAnimationActive={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Section>
      )}
    </div>
  );
}
