/**
 * CADENCE "Dusk / Ember" theme.
 * Warm near-black ground, peach-to-ember action colour, and phase gradients that
 * tint the screen by the user's current circadian phase (see phaseGradientFor).
 */

export type ThemeMode = 'dark' | 'light';

export interface SurfaceTint {
  bg: string;
  text: string;
}

export type GradientStops = readonly [string, string];

/** Energy phases collapsed to the four colour moods the UI shows. */
export type PhaseMood = 'peak' | 'boost' | 'slump' | 'rest';

export interface CadenceTheme {
  mode: ThemeMode;
  background: string;
  primarySurface: string;
  secondarySurface: string;
  accent: string;
  onAccent: string;
  /** Peach -> ember. Used for the add button, focus ring and selected rings; never behind body text. */
  accentGradient: GradientStops;
  phaseGradients: Record<PhaseMood, GradientStops>;
  text: string;
  secondaryText: string;
  error: string;
  border: string;
  cardGlassBg: string;
  cardGlassBorder: string;
  dotColor: string;
  tints: {
    accentTint: SurfaceTint;
    peachTint: SurfaceTint;
    lavenderTint: SurfaceTint;
    tealTint: SurfaceTint;
  };
  /** Solid pastel tags (inspiration-style chips) with dark text in both themes. */
  pastel: {
    peach: SurfaceTint;
    sky: SurfaceTint;
  };
  indicators: {
    peak: string;
    meal: string;
    slump: string;
    caffeineCutoff: string;
    badgeRed: string;
  };
}

export const MoonlightTheme: CadenceTheme = {
  mode: 'dark',
  background: '#120F0E',
  primarySurface: '#1C1715',
  secondarySurface: '#27201D',
  accent: '#F2A07B',
  onAccent: '#1A0F0A',
  accentGradient: ['#F6B596', '#E8622C'],
  phaseGradients: {
    peak: ['#E8622C', '#7A2410'],
    boost: ['#F2A07B', '#8A3A1C'],
    slump: ['#D9962B', '#6B3F0E'],
    rest: ['#2A4BD7', '#0E1A55'],
  },
  text: '#F7F1EC',
  secondaryText: '#B3A69E',
  error: '#FF9B8A',
  border: '#332A26',
  cardGlassBg: 'rgba(255, 240, 230, 0.08)',
  cardGlassBorder: 'rgba(255, 240, 230, 0.14)',
  dotColor: 'rgba(255, 240, 230, 0.05)',
  tints: {
    accentTint: { bg: '#3A2419', text: '#F6B999' },
    peachTint: { bg: '#3D2418', text: '#F6B999' },
    lavenderTint: { bg: '#2A2540', text: '#CFC4F2' },
    tealTint: { bg: '#1B2B3A', text: '#A9CDEB' },
  },
  pastel: {
    peach: { bg: '#F4AE8C', text: '#2A1209' },
    sky: { bg: '#CFE2EE', text: '#12303F' },
  },
  indicators: {
    peak: '#F2A07B',
    meal: '#7FD99A',
    slump: '#F2C15C',
    caffeineCutoff: '#FF7A6B',
    badgeRed: '#FF5A4A',
  },
};

export const DaylightTheme: CadenceTheme = {
  mode: 'light',
  background: '#F7F2EE',
  primarySurface: '#FFFFFF',
  secondarySurface: '#EFE7E1',
  accent: '#A84A24',
  onAccent: '#FFFFFF',
  accentGradient: ['#E0784A', '#A84A24'],
  phaseGradients: {
    peak: ['#F6A07A', '#F7F2EE'],
    boost: ['#F8C2A6', '#F7F2EE'],
    slump: ['#F2CF8A', '#F7F2EE'],
    rest: ['#A9BBF5', '#F7F2EE'],
  },
  text: '#1A1310',
  secondaryText: '#5E504A',
  error: '#B3261E',
  border: '#E2D6CE',
  cardGlassBg: 'rgba(255, 255, 255, 0.72)',
  cardGlassBorder: 'rgba(60, 30, 15, 0.10)',
  dotColor: 'rgba(60, 30, 15, 0.05)',
  tints: {
    accentTint: { bg: '#F8E2D6', text: '#6E2E12' },
    peachTint: { bg: '#F8E2D6', text: '#6E2E12' },
    lavenderTint: { bg: '#E9E4F7', text: '#3D3168' },
    tealTint: { bg: '#DDEBF5', text: '#1C4560' },
  },
  pastel: {
    peach: { bg: '#F4AE8C', text: '#2A1209' },
    sky: { bg: '#CFE2EE', text: '#12303F' },
  },
  indicators: {
    peak: '#A84A24',
    meal: '#2F7D4A',
    slump: '#9A6400',
    caffeineCutoff: '#C0281C',
    badgeRed: '#D3261A',
  },
};

/** Maps the engine's phase keys to a colour mood. */
export function phaseMoodFor(phaseKey: string): PhaseMood {
  switch (phaseKey) {
    case 'peak':
      return 'peak';
    case 'second_wind':
    case 'cortisol':
    case 'steady':
      return 'boost';
    case 'slump':
      return 'slump';
    default:
      return 'rest';
  }
}

export type CadenceActivity =
  | 'deep_work'
  | 'creative_work'
  | 'learning'
  | 'exercise'
  | 'recovery'
  | 'meals'
  | 'administration'
  | 'personal';

export interface ActivityColorSpec {
  light: string;
  dark: string;
  label: string;
  description: string;
}

export const ACTIVITY_COLORS: Record<CadenceActivity, ActivityColorSpec> = {
  deep_work: {
    light: '#367E87',
    dark: '#64B5BE',
    label: 'Deep work',
    description: 'Concentration and uninterrupted work',
  },
  creative_work: {
    light: '#7E609B',
    dark: '#B592D6',
    label: 'Creative work',
    description: 'Design, writing and creative tasks',
  },
  learning: {
    light: '#66759B',
    dark: '#9CAAD6',
    label: 'Learning',
    description: 'Reading, studying and research',
  },
  exercise: {
    light: '#AC5B47',
    dark: '#E5856B',
    label: 'Exercise',
    description: 'Gym, sports and physical activity',
  },
  recovery: {
    light: '#557D48',
    dark: '#8FC476',
    label: 'Recovery',
    description: 'Rest, walks and breaks',
  },
  meals: {
    light: '#A67B37',
    dark: '#E2B857',
    label: 'Meals',
    description: 'Breakfast, lunch and dinner',
  },
  administration: {
    light: '#6E6C85',
    dark: '#ACA7C9',
    label: 'Administration',
    description: 'Emails, meetings and routine work',
  },
  personal: {
    light: '#9E5A75',
    dark: '#D885A3',
    label: 'Personal',
    description: 'Personal commitments and hobbies',
  },
};

