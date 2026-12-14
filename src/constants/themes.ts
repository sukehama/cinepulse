import { UserProfile } from '../types';

export interface ThemePreset {
  name: string;
  from: string;
  via?: string;
  to: string;
  description: string;
  isPro?: boolean;
  bgPrimary?: string;
  bgCard?: string;
  bgElevated?: string;
  accentPrimary?: string;
  accentGlow?: string;
  borderSubtle?: string;
  cardBlur?: string;
}

export const THEME_PRESETS: ThemePreset[] = [
  // 4 Free Presets
  {
    name: 'Obsidian Gold',
    from: '#172554',
    via: '#312e81',
    to: '#000000',
    description: 'Default warm amber play glow and deep obsidian cinematic finish.',
    bgPrimary: '#09090b',
    bgCard: '#121216',
    bgElevated: '#18181c',
    accentPrimary: '#FACC15',
    accentGlow: 'rgba(250, 204, 21, 0.22)',
    borderSubtle: 'rgba(255, 255, 255, 0.1)',
    cardBlur: '16px',
  },
  {
    name: 'Midnight Slate',
    from: '#1e3a8a',
    via: '#1e293b',
    to: '#000000',
    description: 'Cool steel blue mist and architectural slate gradients.',
    bgPrimary: '#090d16',
    bgCard: '#111827',
    bgElevated: '#1f2937',
    accentPrimary: '#38bdf8',
    accentGlow: 'rgba(56, 189, 248, 0.22)',
    borderSubtle: 'rgba(56, 189, 248, 0.18)',
    cardBlur: '16px',
  },
  {
    name: 'Cinema Crimson',
    from: '#7f1d1d',
    via: '#450a0a',
    to: '#000000',
    description: 'Velvet theater curtains and rich celluloid red glow.',
    bgPrimary: '#12090b',
    bgCard: '#1c1214',
    bgElevated: '#28181c',
    accentPrimary: '#fb7185',
    accentGlow: 'rgba(251, 113, 133, 0.22)',
    borderSubtle: 'rgba(251, 113, 133, 0.18)',
    cardBlur: '16px',
  },
  {
    name: 'OLED Pure Black',
    from: '#18181b',
    via: '#09090b',
    to: '#000000',
    description: 'Absolute 0% pixel burn battery saver with amber accents.',
    bgPrimary: '#000000',
    bgCard: '#080808',
    bgElevated: '#121212',
    accentPrimary: '#f59e0b',
    accentGlow: 'rgba(245, 158, 11, 0.25)',
    borderSubtle: 'rgba(255, 255, 255, 0.12)',
    cardBlur: '20px',
  },

  // 4 Pulse+ Premium Presets
  {
    name: 'Cyberpunk Neon',
    from: '#581c87',
    via: '#3b0764',
    to: '#000000',
    description: 'Violet-cyan glass and neon arcade atmosphere.',
    isPro: true,
    bgPrimary: '#0a0612',
    bgCard: '#130c22',
    bgElevated: '#1d1435',
    accentPrimary: '#c084fc',
    accentGlow: 'rgba(192, 132, 252, 0.3)',
    borderSubtle: 'rgba(192, 132, 252, 0.25)',
    cardBlur: '18px',
  },
  {
    name: 'Emerald Matrix',
    from: '#065f46',
    via: '#022c22',
    to: '#000000',
    description: 'Deep neo-noir green glow and high-tech interface.',
    isPro: true,
    bgPrimary: '#04110b',
    bgCard: '#091e14',
    bgElevated: '#0f2d1e',
    accentPrimary: '#34d399',
    accentGlow: 'rgba(52, 211, 153, 0.3)',
    borderSubtle: 'rgba(52, 211, 153, 0.25)',
    cardBlur: '18px',
  },
  {
    name: 'Royal Amethyst',
    from: '#701a75',
    via: '#4a044e',
    to: '#000000',
    description: 'Deep plum velvet and champagne gold luxury tint.',
    isPro: true,
    bgPrimary: '#100814',
    bgCard: '#1a0f22',
    bgElevated: '#281835',
    accentPrimary: '#e879f9',
    accentGlow: 'rgba(232, 121, 249, 0.3)',
    borderSubtle: 'rgba(232, 121, 249, 0.25)',
    cardBlur: '18px',
  },
  {
    name: 'Arctic Frost',
    from: '#0e7490',
    via: '#164e63',
    to: '#000000',
    description: 'Frosted ice blue and crystal silver highlights.',
    isPro: true,
    bgPrimary: '#081018',
    bgCard: '#0f1c28',
    bgElevated: '#182c3c',
    accentPrimary: '#38bdf8',
    accentGlow: 'rgba(56, 189, 248, 0.3)',
    borderSubtle: 'rgba(56, 189, 248, 0.25)',
    cardBlur: '18px',
  },
];

export const DEFAULT_THEME_GRADIENT: UserProfile['themeGradient'] = {
  name: 'Obsidian Gold',
  from: '#172554',
  via: '#312e81',
  to: '#000000',
  bgPrimary: '#09090b',
  bgCard: '#121216',
  bgElevated: '#18181c',
  accentPrimary: '#FACC15',
  accentGlow: 'rgba(250, 204, 21, 0.22)',
  borderSubtle: 'rgba(255, 255, 255, 0.1)',
  cardBlur: '16px',
};

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  } else if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  }
  return `rgba(250, 204, 21, ${alpha})`;
}

export function buildCssGradient(gradient?: UserProfile['themeGradient']): string {
  const from = gradient?.from || DEFAULT_THEME_GRADIENT.from;
  const via = gradient?.via || from;
  const to = gradient?.to || gradient?.bgPrimary || '#000000';
  const canvas = gradient?.bgPrimary || '#09090b';
  return `radial-gradient(ellipse 95% 58% at 50% -10%, ${from}cc 0%, ${via}66 44%, transparent 78%), linear-gradient(180deg, ${from}42 0%, ${to} 64%, ${canvas} 100%)`;
}

export function serializeThemeGradient(gradient: UserProfile['themeGradient']): string {
  if (gradient.name === 'Custom Studio' || !THEME_PRESETS.some((p) => p.name === gradient.name)) {
    const from = gradient.from || '#172554';
    const via = gradient.via || from;
    const to = gradient.to || '#000000';
    const bg = gradient.bgPrimary || '#09090b';
    const card = gradient.bgCard || '#121216';
    const elev = gradient.bgElevated || '#18181c';
    const acc = gradient.accentPrimary || '#FACC15';
    const blur = (gradient.cardBlur || '16px').replace(/[^0-9]/g, '') || '16';
    const compact = `CS|${from}|${via}|${to}|${bg}|${card}|${elev}|${acc}|${blur}`;
    return compact.slice(0, 100);
  }
  return gradient.name;
}

export function parseThemeGradient(stored?: string | null): UserProfile['themeGradient'] {
  if (!stored) return DEFAULT_THEME_GRADIENT;
  if (stored.startsWith('CS|')) {
    const parts = stored.split('|');
    const accent = parts[7] || '#FACC15';
    const bgCard = parts[5] || '#121216';
    const bgElevated = parts[6] || '#18181c';
    const blurNum = parts[8] || '16';
    return {
      name: 'Custom Studio',
      from: parts[1] || '#172554',
      via: parts[2] || '#312e81',
      to: parts[3] || '#000000',
      bgPrimary: parts[4] || '#09090b',
      bgCard,
      bgElevated,
      accentPrimary: accent,
      accentGlow: hexToRgba(accent, 0.28),
      borderSubtle: hexToRgba(accent, 0.22),
      cardBlur: `${blurNum}px`,
    };
  }
  if (stored.startsWith('Custom Studio|')) {
    const parts = stored.split('|');
    const accent = parts[5] || '#FACC15';
    return {
      name: 'Custom Studio',
      from: parts[1] || '#172554',
      via: parts[2] || '#312e81',
      to: parts[3] || '#000000',
      bgPrimary: parts[4] || '#09090b',
      bgCard: parts[4] || '#121216',
      bgElevated: '#18181c',
      accentPrimary: accent,
      accentGlow: hexToRgba(accent, 0.26),
      borderSubtle: hexToRgba(accent, 0.2),
      cardBlur: '16px',
    };
  }
  const found = THEME_PRESETS.find((p) => p.name === stored);
  if (found) {
    return {
      name: found.name,
      from: found.from,
      via: found.via,
      to: found.to,
      bgPrimary: found.bgPrimary,
      bgCard: found.bgCard,
      bgElevated: found.bgElevated,
      accentPrimary: found.accentPrimary,
      accentGlow: found.accentGlow,
      borderSubtle: found.borderSubtle,
      cardBlur: found.cardBlur,
    };
  }
  return DEFAULT_THEME_GRADIENT;
}
