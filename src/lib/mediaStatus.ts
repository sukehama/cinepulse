export interface UnreleasedCheckable {
  releaseDate?: string;
  firstAirDate?: string;
  releaseYear?: number;
  voteCount?: number;
  status?: string;
}

const UNRELEASED_STATUSES = new Set([
  'planned',
  'in production',
  'post production',
  'rumored',
]);

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isUnreleased(item?: UnreleasedCheckable | null): boolean {
  if (!item) return false;
  const status = (item.status || '').trim().toLowerCase();
  if (UNRELEASED_STATUSES.has(status)) return true;

  const rawDate = (item.releaseDate || item.firstAirDate || '').trim();
  const normalizedDate = /^\d{4}-\d{2}-\d{2}/.test(rawDate)
    ? rawDate.substring(0, 10)
    : '';
  const todayIso = getTodayIsoDate();
  const currentYear = new Date().getFullYear();

  if (normalizedDate) {
    if (normalizedDate > todayIso) return true;
    const parsed = new Date(`${normalizedDate}T12:00:00`);
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);
    if (!Number.isNaN(parsed.getTime()) && parsed > endOfToday) return true;
    if (normalizedDate === todayIso && (item.voteCount ?? 0) === 0) return true;
    return false;
  }

  if (typeof item.releaseYear === 'number' && item.releaseYear > currentYear) {
    return true;
  }

  return false;
}

export function formatReleaseStatus(item?: UnreleasedCheckable | null): string {
  if (!item) return 'TBA';
  const rawDate = (item.releaseDate || item.firstAirDate || '').trim();
  if (rawDate) {
    try {
      const normalized = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
        ? `${rawDate}T12:00:00`
        : rawDate;
      const d = new Date(normalized);
      if (!Number.isNaN(d.getTime())) {
        const formatted = d.toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        });
        return `Releasing ${formatted}`;
      }
    } catch {
      // fall through
    }
  }
  if (typeof item.releaseYear === 'number' && item.releaseYear > 0) {
    return `Releasing ${item.releaseYear}`;
  }
  return 'TBA';
}
