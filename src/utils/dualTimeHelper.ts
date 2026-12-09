import { MatchItem, TeamFlagId } from '../types/poster';
import {
  TimezoneId,
  formatKickoffInTimezone,
  getTimezonePreset,
} from '../timezone';

const NATIONAL_FLAG_ISO_MAP: Partial<Record<TeamFlagId, string>> = {
  algeria: 'dz',
  togo: 'tg',
  morocco: 'ma',
  niger: 'ne',
  egypt: 'eg',
  tunisia: 'tn',
  senegal: 'sn',
  nigeria: 'ng',
  'ivory-coast': 'ci',
  cameroon: 'cm',
  france: 'fr',
  spain: 'es',
};

function toLatinDigitsLocal(value?: string): string {
  if (!value) return '';
  return value
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Computes GMT (UTC+0) and Makkah (UTC+3) kickoff strings for a match.
 * Uses `match.kickoffIso` when available for exact UTC math; otherwise parses
 * `match.kickoffTime` (HH:MM) as GMT and adds +3 hours for Makkah.
 */
export function computeDualTimezoneTimes(match: MatchItem): {
  gmt: string;
  makkah: string;
} {
  if (match.kickoffIso) {
    const dt = new Date(match.kickoffIso);
    if (!Number.isNaN(dt.getTime())) {
      const utcH = dt.getUTCHours();
      const utcM = dt.getUTCMinutes();
      const makkahH = (utcH + 3) % 24;
      return {
        gmt: `${pad2(utcH)}:${pad2(utcM)}`,
        makkah: `${pad2(makkahH)}:${pad2(utcM)}`,
      };
    }
  }

  const normalized = toLatinDigitsLocal(match.kickoffTime).trim();
  const m = normalized.match(/^(\d{1,2}):(\d{2})/);
  if (m) {
    const h = Number(m[1]) % 24;
    const min = Number(m[2]) % 60;
    const makkahH = (h + 3) % 24;
    return {
      gmt: `${pad2(h)}:${pad2(min)}`,
      makkah: `${pad2(makkahH)}:${pad2(min)}`,
    };
  }

  return {
    gmt: normalized || '--:--',
    makkah: '--:--',
  };
}

/**
 * Computes Morocco (UTC+1) and Makkah (UTC+3) kickoff strings for a match.
 * Uses `match.kickoffIso` when available for exact UTC math; otherwise parses
 * `match.kickoffTime` (HH:MM) as Morocco time and adds +2 hours for Makkah.
 */
export function computeMoroccoMakkahTimes(match: MatchItem): {
  morocco: string;
  makkah: string;
} {
  if (match.kickoffIso) {
    const dt = new Date(match.kickoffIso);
    if (!Number.isNaN(dt.getTime())) {
      const utcH = dt.getUTCHours();
      const utcM = dt.getUTCMinutes();
      const moroccoH = (utcH + 1) % 24;
      const makkahH = (utcH + 3) % 24;
      return {
        morocco: `${pad2(moroccoH)}:${pad2(utcM)}`,
        makkah: `${pad2(makkahH)}:${pad2(utcM)}`,
      };
    }
  }

  const normalized = toLatinDigitsLocal(match.kickoffTime).trim();
  const m = normalized.match(/^(\d{1,2}):(\d{2})/);
  if (m) {
    const h = Number(m[1]) % 24;
    const min = Number(m[2]) % 60;
    const makkahH = (h + 2) % 24;
    return {
      morocco: `${pad2(h)}:${pad2(min)}`,
      makkah: `${pad2(makkahH)}:${pad2(min)}`,
    };
  }

  return {
    morocco: normalized || '--:--',
    makkah: '--:--',
  };
}

/**
 * Computes a primary timezone + Makkah pair for dual-clock poster templates.
 * Preserves the template's default primary clock ('morocco' or 'gmt') unless
 * the user explicitly selected a different timezone (e.g. GMT, Egypt, Algeria, UAE, Europe).
 */
export function computeSelectedAndMakkahTimes(
  match: MatchItem,
  tzId: TimezoneId | undefined,
  defaultPrimary: 'morocco' | 'gmt',
  isFr = false,
  compactLabel = false
): {
  primaryTime: string;
  primaryLabel: string;
  makkahTime: string;
  makkahLabel: string;
} {
  const makkahTime = match.kickoffIso
    ? formatKickoffInTimezone(match.kickoffIso, match.kickoffTime, 'makkah')
    : defaultPrimary === 'morocco'
    ? computeMoroccoMakkahTimes(match).makkah
    : computeDualTimezoneTimes(match).makkah;

  const makkahLabel = compactLabel
    ? isFr
      ? 'La Mecque'
      : 'مكة'
    : isFr
    ? 'La Mecque'
    : 'مكة المكرمة';

  const useDefaultPrimary =
    !tzId ||
    tzId === 'local' ||
    tzId === 'makkah' ||
    tzId === defaultPrimary;

  if (useDefaultPrimary) {
    if (defaultPrimary === 'morocco') {
      const pair = computeMoroccoMakkahTimes(match);
      return {
        primaryTime: pair.morocco,
        primaryLabel: isFr ? 'Heure Maroc' : 'توقيت المغرب',
        makkahTime: pair.makkah,
        makkahLabel,
      };
    }
    const pair = computeDualTimezoneTimes(match);
    return {
      primaryTime: pair.gmt,
      primaryLabel: isFr ? 'GMT' : 'غرينتش',
      makkahTime: pair.makkah,
      makkahLabel,
    };
  }

  const preset = getTimezonePreset(tzId);
  const primaryTime = formatKickoffInTimezone(
    match.kickoffIso,
    match.kickoffTime,
    tzId
  );
  const primaryLabel = compactLabel
    ? isFr
      ? preset.shortFr
      : preset.shortAr
    : isFr
    ? preset.posterLabelFr
    : preset.posterLabelAr;

  return {
    primaryTime,
    primaryLabel,
    makkahTime,
    makkahLabel,
  };
}

/**
 * Resolves a crisp rectangular PNG flag URL (via image proxy) for national teams
 * (extracting ISO code from circular flag URLs or built-in TeamFlagId),
 * while preserving transparent PNG club logos as non-rectangular crests.
 */
export function resolveDualCardTeamVisual(
  flag: TeamFlagId,
  customLogo?: string
): { url?: string; isRectFlag: boolean } {
  const raw = (customLogo || '').trim();
  if (raw) {
    let decoded = raw;
    try {
      const urlParamMatch = raw.match(/[?&]url=([^&]+)/i);
      if (urlParamMatch) {
        decoded = decodeURIComponent(urlParamMatch[1]);
      }
    } catch {
      // keep raw
    }

    // Detect circle-flags SVG/PNG and upgrade to rectangular flagcdn PNG
    const circleMatch = decoded.match(
      /circle[-_]flags\/flags\/([a-z]{2}(?:-[a-z]{2,3})?)\.(?:svg|png)/i
    );
    if (circleMatch) {
      const code = circleMatch[1].toLowerCase();
      const rectUrl = `https://flagcdn.com/w320/${code}.png`;
      return {
        url: `/api/image-proxy?url=${encodeURIComponent(rectUrl)}&format=png`,
        isRectFlag: true,
      };
    }

    if (decoded.includes('flagcdn.com')) {
      return {
        url: raw.startsWith('/api/image-proxy')
          ? raw
          : `/api/image-proxy?url=${encodeURIComponent(decoded)}&format=png`,
        isRectFlag: true,
      };
    }

    // Club logo or custom uploaded emblem (keep transparent PNG without frame)
    return { url: raw, isRectFlag: false };
  }

  const iso = NATIONAL_FLAG_ISO_MAP[flag];
  if (iso) {
    const rectUrl = `https://flagcdn.com/w320/${iso}.png`;
    return {
      url: `/api/image-proxy?url=${encodeURIComponent(rectUrl)}&format=png`,
      isRectFlag: true,
    };
  }

  return { url: undefined, isRectFlag: false };
}

export function buildDualCardHeaderTitle(
  tournamentTitle?: string,
  roundHeading?: string
): string {
  const title = (tournamentTitle || '').trim();
  const round = (roundHeading || '').trim();
  const genericRounds = new Set([
    'مباريات مختارة',
    'جدول المباريات',
    'مباراة رسمية',
    'Matchs choisis',
    'Programme',
    'Match officiel',
  ]);
  if (
    title &&
    round &&
    !genericRounds.has(round) &&
    !title.includes(round)
  ) {
    return `${title} ${round}`;
  }
  return title || round || 'جدول المباريات';
}

/**
 * Strips U17 / "تحت 17" age-group suffixes from team/national-team names
 * strictly for display inside Design Studio posters (live preview + PNG export),
 * leaving Matches Hub data and tournament titles untouched.
 */
export function formatPosterTeamName(name?: string): string {
  const original = (name || '').trim();
  if (!original) return '';

  const cleaned = original
    .replace(
      /\s*\(\s*(?:(?:تحت|أقل\s+من|اقل\s+من|دون)\s*[-]?\s*(?:17|١٧)(?:\s*(?:سنة|عاما|عاماً|عام))?|(?:U|Under|Sub|M)?\s*-?\s*17)\s*\)/gi,
      ''
    )
    .replace(
      /(?:^|[\s\-/]+)(?:تحت|أقل\s+من|اقل\s+من|دون)\s*[-]?\s*(?:17|١٧)(?:\s*(?:سنة|عاما|عاماً|عام))?(?=$|[\s\-/()])/g,
      ' '
    )
    .replace(
      /(?:^|[\s\-/]+)(?:U\s*-?\s*17|Under[\s-]?17|Sub[\s-]?17|M\s*-?\s*17)(?=$|[\s\-/()])/gi,
      ' '
    )
    .replace(/\s+-\s*17(?=$|\s)/g, '')
    .replace(/[\s\-/]+$/g, '')
    .replace(/^[\s\-/]+/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return cleaned || original;
}

