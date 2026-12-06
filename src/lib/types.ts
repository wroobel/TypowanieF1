import type { ScoringConfig } from '../scoring';

export type EventKind = 'gp' | 'sprint';

export interface Season {
  year: number;
  scoring: ScoringConfig;
  gp_lock: 'qualifying' | 'race';
  sprint_lock: 'sprint_qualifying' | 'sprint';
}

export interface Team {
  season: number;
  constructor_id: string;
  name: string;
  color: string;
}

export interface Driver {
  season: number;
  code: string;
  driver_id: string | null;
  given_name: string;
  family_name: string;
  constructor_id: string | null;
  active: boolean;
}

export interface Round {
  id: number;
  season: number;
  round: number;
  name: string;
  country: string | null;
  locality: string | null;
  race_start: string;
  quali_start: string | null;
  sprint_start: string | null;
  sprint_quali_start: string | null;
  has_sprint: boolean;
  gp_locks_at: string;
  sprint_locks_at: string | null;
}

export interface Result {
  round_id: number;
  event: EventKind;
  p1: string;
  p2: string | null;
  p3: string | null;
  source: 'api' | 'manual';
  updated_at: string;
}

export interface Player {
  id: string;
  display_name: string;
  user_id: string | null;
  role: 'admin' | 'player';
}

export interface Prediction {
  id: number;
  player_id: string;
  round_id: number;
  event: EventKind;
  p1: string;
  p2: string | null;
  p3: string | null;
  origin: 'player' | 'admin' | 'import';
  updated_at: string;
}

export interface Invite {
  code: string;
  player_id: string | null;
  created_at: string;
  expires_at: string;
  used_at: string | null;
}
