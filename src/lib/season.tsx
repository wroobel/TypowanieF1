import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useSeasons } from './data';

interface SeasonState {
  year: number | undefined;
  years: number[];
  setYear: (y: number) => void;
}

const SeasonContext = createContext<SeasonState | null>(null);
const KEY = 'typowanie-f1-season';

/** Wybrany sezon (przełącznik w nagłówku); domyślnie najnowszy. */
export function SeasonProvider({ children }: { children: ReactNode }) {
  const seasons = useSeasons();
  const years = (seasons.data ?? []).map((s) => s.year);
  const [year, setYearState] = useState<number | undefined>(() => Number(localStorage.getItem(KEY)) || undefined);

  useEffect(() => {
    if (years.length && (!year || !years.includes(year))) setYearState(years[0]);
  }, [years.join(','), year]); // eslint-disable-line react-hooks/exhaustive-deps

  const setYear = (y: number) => {
    localStorage.setItem(KEY, String(y));
    setYearState(y);
  };
  return <SeasonContext.Provider value={{ year: years.includes(year!) ? year : years[0], years, setYear }}>{children}</SeasonContext.Provider>;
}

export function useSeason() {
  const ctx = useContext(SeasonContext);
  if (!ctx) throw new Error('useSeason poza SeasonProvider');
  return ctx;
}
