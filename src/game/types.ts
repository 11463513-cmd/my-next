export type ArenaId = 'vice' | 'champions' | 'favela' | 'cyber' | 'glacier' | 'underground';
export type DifficultyId = 'rookie' | 'pro' | 'worldclass' | 'gta';
export type CameraMode = 'third' | 'first';
export type ActionName = 'punch' | 'kick' | 'slam' | 'jump' | 'block' | 'finisher';

export interface TeamDef {
  id: string;
  name: string;
  short: string;
  emblem: string;
  jersey: string;
  jerseyAlt: string;
  shorts: string;
  socks: string;
  accent: string;
  power: number;
  speed: number;
  toughness: number;
}

export interface ArenaDef {
  id: ArenaId;
  name: string;
  tagline: string;
  /** CSS background used on the setup card */
  uiGradient: string;
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  fog: string;
  fogDensity: number;
  sunColor: string;
  sunIntensity: number;
  sunPos: [number, number, number];
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  turfA: string;
  turfB: string;
  turfRoughness: number;
  turfTint: string;
  neon: [string, string];
  crowd: string[];
  ads: string[];
  boardColor: string;
  concrete: string;
  spotColor: string;
  spotIntensity: number;
  stars: boolean;
  extras: {
    cage?: boolean;
    rain?: boolean;
    crystals?: boolean;
    palms?: boolean;
    shacks?: boolean;
    holo?: boolean;
    pillars?: boolean;
    ring?: boolean;
    dust?: boolean;
  };
  weather: string;
  difficultyTint?: string;
}

export interface DifficultyDef {
  id: DifficultyId;
  name: string;
  desc: string;
  aiRate: number;
  aiSpeed: number;
  enemyDmg: number;
  aiAggro: number;
  aiBlock: number;
}

export interface MatchConfig {
  arena: ArenaId;
  teamA: string;
  teamB: string;
  difficulty: DifficultyId;
}

export interface RadarDot {
  x: number;
  z: number;
  team: 0 | 1;
  player: boolean;
  ko: boolean;
}

export interface HudSnapshot {
  radar: RadarDot[];
  phase: 'kickoff' | 'brawl' | 'over';
  aliveA: number;
  aliveB: number;
  combo: number;
  comboT: number;
  bestCombo: number;
  finisher: number;
  hp: number;
  maxHp: number;
  controlled: number;
  controlLabel: string;
  camera: CameraMode;
  banner: string | null;
  bannerKey: number;
  winner: 'A' | 'B' | null;
  kos: number;
  time: number;
  kickoffT: number;
  muted: boolean;
  cd: { punch: number; kick: number; slam: number; jump: number };
  sprint: boolean;
  onPost: boolean;
  grabbed: boolean;
  blocking: boolean;
  message: string | null;
  messageKey: number;
  error: string | null;
}

export interface InputState {
  moveX: number; // -1..1 (right positive)
  moveY: number; // -1..1 (forward positive)
  sprint: boolean;
  block: boolean;
}
