import { UserProfile } from '../types';

export interface ThemePreset {
  name: string;
  from: string;
  via?: string;
  to: string;
  description: string;
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    name: 'Obsidian Ember',
    from: '#172554',
    via: '#312e81',
    to: '#000000',
    description: 'Deep midnight indigo glow fading into pure cinema black.',
  },
  {
    name: 'Midnight Velvet',
    from: '#581c87',
    via: '#3b0764',
    to: '#000000',
    description: 'Prestige arthouse plum and deep violet theater wash.',
  },
  {
    name: 'Emerald Noir',
    from: '#065f46',
    via: '#064e3b',
    to: '#000000',
    description: 'Atmospheric neo-noir and dark Matrix emerald.',
  },
  {
    name: 'Solar Crimson',
    from: '#991b1b',
    via: '#7f1d1d',
    to: '#000000',
    description: '70mm celluloid film burn and rich crimson glow.',
  },
  {
    name: 'Cyber Horizon',
    from: '#155e75',
    via: '#0e7490',
    to: '#000000',
    description: 'Blade Runner atmospheric teal and cool midnight mist.',
  },
  {
    name: 'Solar Gold',
    from: '#92400e',
    via: '#78350f',
    to: '#000000',
    description: 'Golden hour projector amber and warm theater glow.',
  },
];

export const DEFAULT_THEME_GRADIENT: UserProfile['themeGradient'] = {
  name: 'Obsidian Ember',
  from: '#172554',
  via: '#312e81',
  to: '#000000',
};

export function buildCssGradient(gradient?: UserProfile['themeGradient']): string {
  const from = gradient?.from || DEFAULT_THEME_GRADIENT.from;
  const via = gradient?.via || from;
  const to = gradient?.to || '#000000';
  return `radial-gradient(ellipse 95% 55% at 50% -10%, ${from}aa 0%, ${via}48 45%, transparent 78%), linear-gradient(180deg, ${from}38 0%, ${to} 68%, #000000 100%)`;
}

export function serializeThemeGradient(gradient: UserProfile['themeGradient']): string {
  if (gradient.name === 'Custom Palette' || !THEME_PRESETS.some((p) => p.name === gradient.name)) {
    return `Custom Palette|${gradient.from}|${gradient.via || gradient.from}|${gradient.to}`;
  }
  return gradient.name;
}

export function parseThemeGradient(stored?: string | null): UserProfile['themeGradient'] {
  if (!stored) return DEFAULT_THEME_GRADIENT;
  if (stored.startsWith('Custom Palette|')) {
    const [, from = '#1e293b', via = '#0f172a', to = '#000000'] = stored.split('|');
    return { name: 'Custom Palette', from, via, to };
  }
  const found = THEME_PRESETS.find((p) => p.name === stored);
  if (found) {
    return { name: found.name, from: found.from, via: found.via, to: found.to };
  }
  return DEFAULT_THEME_GRADIENT;
}
