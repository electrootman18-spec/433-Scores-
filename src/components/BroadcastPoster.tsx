import React, { useEffect, useRef, useState } from 'react';
import { Mic } from 'lucide-react';
import {
  LKOOORA_ONE_BADGE_CROP,
  LKOOORA_ONE_BADGE_URL,
  STADIUM_BACKDROP_URL,
  STUDIO_TEXTURE_URL,
} from '../data/defaults';
import { ExtractedPortraits } from '../utils/portraitExtractor';
import {
  BackgroundColorPresetId,
  GoalApiStandingRow,
  ImageToneAdjustment,
  MatchItem,
  PosterConfig,
  resolveCornerBrandBadge,
  TemplateBackgroundConfig,
  ThemeTemplateId,
} from '../types/poster';
import { isCircularFlagUrl, TeamFlagSvg } from './TeamFlag';
import {
  BroadcastChannelLogo,
  BroadcastOverlayBadge,
  PerPlayerBroadcastBadge,
} from './BroadcastChannelLogo';
import {
  isChannelBadgeEnabled,
  isCommentatorBadgeEnabled,
  resolveBroadcastChannelBrand,
  shouldShowBroadcastOverlay,
} from '../utils/broadcastChannelBrand';
import {
  formatShortMatchDate,
  resolveFocusTeam,
  resolveMatchOutcome,
  TeamResultOutcome,
} from '../utils/teamResultsUtils';
import {
  buildDualCardHeaderTitle,
  computeSelectedAndMakkahTimes,
  formatPosterTeamName,
  resolveDualCardTeamVisual,
} from '../utils/dualTimeHelper';
import {
  computeKnockoutBracketLayout,
  GOLDEN_TROPHY_DATA_URI,
  resolveKnockoutBracket,
  resolveKnockoutSlotVisual,
} from '../data/knockoutBracketDefaults';
import { getTimezonePreset } from '../timezone';
import {
  deriveJerseyTrimColor,
  extractLineupKickoffTime,
  formatOfficialLineupBannerText,
  getBluePitchMetrics,
  getDefaultLineupHeadline,
  getLineupFontDef,
  getPlayerRatingBadgeStyle,
  getSlotCoords,
  getTopLineupRating,
  getUclNavyPitchMetrics,
  inferLineupFlagId,
  isLineupOfficial,
  LINEUP_PITCH_THEMES,
  mapSlotCoordsToBluePitchUV,
  mapSlotCoordsToUclNavyUV,
  projectBluePitchPoint,
  projectUclNavyPitchPoint,
  resolveExpectedLineup,
} from '../data/lineupFormations';
import { resolveFulltimeResultConfig } from '../data/fulltimeResultDefaults';
import {
  formatVenueArabic,
  isNotStartedStatusLabel,
} from '../utils/arabicVenueNames';

interface BroadcastPosterProps {
  config: PosterConfig;
  portraits: ExtractedPortraits;
  className?: string;
}

export function toLatinDigits(value?: string): string {
  if (!value) return '';
  return value
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

export function ensureProxiedUrl(rawUrl?: string): string | undefined {
  if (!rawUrl) return undefined;
  if (rawUrl.startsWith('https://') || rawUrl.startsWith('http://')) {
    return `/api/image-proxy?url=${encodeURIComponent(rawUrl)}&format=png&v=logo2`;
  }
  if (rawUrl.startsWith('/api/image-proxy?') && !/[?&]v=logo\d+/i.test(rawUrl)) {
    return `${rawUrl}&v=logo2`;
  }
  return rawUrl;
}

export function getStandingZoneHex(
  zoneType?: GoalApiStandingRow['zoneType']
): string {
  switch (zoneType) {
    case 'champions':
    case 'promotion':
      return '#10B981';
    case 'europa':
      return '#FACC15';
    case 'conference':
      return '#38BDF8';
    case 'playoff':
      return '#F59E0B';
    case 'relegation':
      return '#F43F5E';
    default:
      return 'transparent';
  }
}

export function getStandingsRankBounds(config: PosterConfig): {
  start: number;
  end: number;
} {
  if (config.standingsRange === 'top10') {
    return { start: 1, end: 10 };
  }
  if (config.standingsRange === 'bottom10') {
    return { start: 11, end: 20 };
  }
  if (config.standingsRange === 'custom') {
    const start = Math.max(1, Math.min(20, Math.round(config.standingsStartRank ?? 1)));
    const end = Math.max(
      start,
      Math.min(20, Math.round(config.standingsEndRank ?? 20))
    );
    return { start, end };
  }
  return { start: 1, end: 20 };
}

export function getStandingsRenderData(config: PosterConfig): {
  rows: GoalApiStandingRow[];
  groupRows: GoalApiStandingRow[];
  activeGroupName: string;
  groupNames: string[];
  zoneLegend: Array<{ label: string; color: string }>;
  totalGroupRows: number;
} {
  const allRows = config.standings || [];
  const groupNames = Array.from(
    new Set(allRows.map((r) => (r.groupName || '').trim()).filter(Boolean))
  );

  const activeGroupName =
    groupNames.length > 0
      ? config.standingsGroup && groupNames.includes(config.standingsGroup)
        ? config.standingsGroup
        : groupNames[0]
      : '';

  const groupFiltered = activeGroupName
    ? allRows.filter((r) => (r.groupName || '').trim() === activeGroupName)
    : allRows;

  const { start, end } = getStandingsRankBounds(config);
  let rows: GoalApiStandingRow[];
  if (config.standingsRange === 'bottom10' && groupFiltered.length <= 10) {
    rows = groupFiltered.slice(0, 20);
  } else {
    rows = groupFiltered.slice(Math.max(0, start - 1), end);
    if (rows.length === 0 && groupFiltered.length > 0) {
      rows = groupFiltered.slice(0, Math.min(20, end));
    }
  }

  const seenZones = new Map<string, { label: string; color: string }>();
  for (const r of rows) {
    if (r.zoneLabelAr && r.zoneType && r.zoneType !== 'neutral') {
      if (!seenZones.has(r.zoneLabelAr)) {
        seenZones.set(r.zoneLabelAr, {
          label: r.zoneLabelAr,
          color: getStandingZoneHex(r.zoneType),
        });
      }
    }
  }

  return {
    rows,
    groupRows: groupFiltered,
    activeGroupName,
    groupNames,
    zoneLegend: Array.from(seenZones.values()),
    totalGroupRows: groupFiltered.length,
  };
}

export const STANDINGS_OVERLAY_QUALIFY_GREEN = 'rgba(0, 188, 94, 0.54)';
export const STANDINGS_OVERLAY_EUROPA_YELLOW = 'rgba(245, 197, 24, 0.58)';
export const STANDINGS_OVERLAY_CONFERENCE_BLUE = 'rgba(2, 132, 199, 0.54)';
export const STANDINGS_OVERLAY_ELIMINATE_RED = 'rgba(220, 38, 38, 0.54)';
export const STANDINGS_OVERLAY_NEUTRAL_BLACK = 'rgba(0, 0, 0, 0.78)';

export interface StandingsOverlayRankStyle {
  bg: string;
  text: string;
}

/**
 * Resolves the rank-square fill and contrasting text color for the yellow/black broadcast standings overlay:
 * - Green (#00BC5E / white): Champions League, direct qualification, promotion
 * - Yellow (#F5C518 / black): Europa League, CAF Confederation Cup, qualification playoffs (e.g. UCL 9-24, best 3rd)
 * - Blue (#0284C7 / white): UEFA Conference League
 * - Red (#DC2626 / white): Relegation zone, relegation playoff, eliminated group/league-phase teams
 * - Black (#000000 / white): Safe mid-table neutral teams
 */
export function getStandingsOverlayRankStyle(
  row: GoalApiStandingRow,
  context: {
    groupRows: GoalApiStandingRow[];
    activeGroupName?: string;
    tournamentTitle?: string;
  }
): StandingsOverlayRankStyle {
  const { groupRows, activeGroupName, tournamentTitle } = context;
  const totalRows = groupRows.length || row.rank;
  const label = (row.zoneLabelAr || '').toLowerCase();

  // 1. Explicit relegation or elimination zone/label -> Red
  const isRelegationOrElimLabel =
    /(هبوط|نزول|إقصاء|اقصاء|مقصي|مقصى|خروج|البقاء|relegat|elimin|élimin|descente|maintien|play-?out)/i.test(
      label
    );

  if (row.zoneType === 'relegation' || isRelegationOrElimLabel) {
    return { bg: STANDINGS_OVERLAY_ELIMINATE_RED, text: '#FFFFFF' };
  }

  // 2. Champions League / direct qualification / promotion -> Green
  if (row.zoneType === 'champions' || row.zoneType === 'promotion') {
    return { bg: STANDINGS_OVERLAY_QUALIFY_GREEN, text: '#FFFFFF' };
  }

  // 3. Europa League / CAF Confederation Cup -> Yellow (black text for crisp readability)
  if (row.zoneType === 'europa') {
    return { bg: STANDINGS_OVERLAY_EUROPA_YELLOW, text: '#000000' };
  }

  // 4. UEFA Conference League -> Blue
  if (row.zoneType === 'conference') {
    return { bg: STANDINGS_OVERLAY_CONFERENCE_BLUE, text: '#FFFFFF' };
  }

  // 5. Playoff zone -> Champions qualifiers = Green, Europa/knockout/best-3rd playoffs = Yellow, Relegation playoffs = Red
  if (row.zoneType === 'playoff') {
    if (/(أبطال|ابطال|champions)/i.test(label) && !/ملحق دور/i.test(label)) {
      return { bg: STANDINGS_OVERLAY_QUALIFY_GREEN, text: '#FFFFFF' };
    }
    const isQualifyPlayoffLabel =
      /(تأهل|تاهل|صعود|دور الـ|الثوالث|europa|conference|promot|qualif|knockout|16)/i.test(
        label
      );
    if (isQualifyPlayoffLabel) {
      return { bg: STANDINGS_OVERLAY_EUROPA_YELLOW, text: '#000000' };
    }
    if (totalRows >= 10 && row.rank >= totalRows - 4) {
      return { bg: STANDINGS_OVERLAY_ELIMINATE_RED, text: '#FFFFFF' };
    }
    return { bg: STANDINGS_OVERLAY_EUROPA_YELLOW, text: '#000000' };
  }

  // 6. Neutral rows: handle eliminated teams in group stages / UEFA 36-team league phase,
  //    or leagues where API omitted zone metadata
  const hasAnyZone = groupRows.some((r) => r.zoneType && r.zoneType !== 'neutral');
  const hasRelegationZone = groupRows.some(
    (r) =>
      r.zoneType === 'relegation' ||
      /(هبوط|نزول|إقصاء|اقصاء|البقاء|relegat|elimin|élimin)/i.test(r.zoneLabelAr || '')
  );
  const titleHay = (tournamentTitle || '').toLowerCase();
  const isGroupStage = Boolean(activeGroupName) || (totalRows >= 3 && totalRows <= 8);
  const isUefaLeaguePhase =
    totalRows >= 28 &&
    (/(champions|europa|conference|uefa|أبطال\s*أوروبا|الدوري\s*الأوروبي|دوري\s*المؤتمر)/i.test(
      titleHay
    ) ||
      groupRows.some((r) => /دور الـ16|ملحق دور/i.test(r.zoneLabelAr || '')));

  // 6a. Group stages (e.g. World Cup, AFCON, CAF CL): non-qualifying teams are eliminated -> Red
  if (isGroupStage) {
    if (!hasAnyZone) {
      const qualSlots = totalRows >= 4 ? 2 : 1;
      return row.rank <= qualSlots
        ? { bg: STANDINGS_OVERLAY_QUALIFY_GREEN, text: '#FFFFFF' }
        : { bg: STANDINGS_OVERLAY_ELIMINATE_RED, text: '#FFFFFF' };
    }
    return { bg: STANDINGS_OVERLAY_ELIMINATE_RED, text: '#FFFFFF' };
  }

  // 6b. UEFA 36-team League Phase: 1-8 Green, 9-24 Yellow, 25-36 Red (eliminated)
  if (isUefaLeaguePhase) {
    if (row.rank > 24) {
      return { bg: STANDINGS_OVERLAY_ELIMINATE_RED, text: '#FFFFFF' };
    }
    if (!hasAnyZone) {
      return row.rank <= 8
        ? { bg: STANDINGS_OVERLAY_QUALIFY_GREEN, text: '#FFFFFF' }
        : { bg: STANDINGS_OVERLAY_EUROPA_YELLOW, text: '#000000' };
    }
  }

  // 6c. Domestic leagues when standings source omitted zone tags
  if (!hasAnyZone && totalRows >= 10) {
    const uclCount = totalRows >= 16 ? 4 : 2;
    const relCount = totalRows >= 16 ? 3 : 2;
    if (row.rank <= uclCount) return { bg: STANDINGS_OVERLAY_QUALIFY_GREEN, text: '#FFFFFF' };
    if (row.rank === uclCount + 1) return { bg: STANDINGS_OVERLAY_EUROPA_YELLOW, text: '#000000' };
    if (totalRows >= 16 && row.rank === uclCount + 2) {
      return { bg: STANDINGS_OVERLAY_CONFERENCE_BLUE, text: '#FFFFFF' };
    }
    if (row.rank > totalRows - relCount) {
      return { bg: STANDINGS_OVERLAY_ELIMINATE_RED, text: '#FFFFFF' };
    }
    return { bg: STANDINGS_OVERLAY_NEUTRAL_BLACK, text: '#FFFFFF' };
  }

  // 6d. Domestic league where API tagged qualification spots but omitted relegation spots
  if (
    hasAnyZone &&
    !hasRelegationZone &&
    totalRows >= 12 &&
    totalRows <= 24 &&
    !/(cup|كأس|أبطال|champions|europa|conference)/i.test(titleHay)
  ) {
    const relCount = totalRows >= 16 ? 3 : 2;
    if (row.rank > totalRows - relCount) {
      return { bg: STANDINGS_OVERLAY_ELIMINATE_RED, text: '#FFFFFF' };
    }
  }

  // 7. Safe mid-table team -> Black
  return { bg: STANDINGS_OVERLAY_NEUTRAL_BLACK, text: '#FFFFFF' };
}

export interface ResolvedStandingsMatchBar {
  homeTeamName: string;
  homeLogo?: string;
  homeScore: string;
  awayTeamName: string;
  awayLogo?: string;
  awayScore: string;
}

export function resolveStandingsMatchBar(
  config: PosterConfig
): ResolvedStandingsMatchBar | null {
  if (config.standingsMatchBar) {
    if (!config.standingsMatchBar.enabled) return null;
    return {
      homeTeamName: config.standingsMatchBar.homeTeamName || '',
      homeLogo: config.standingsMatchBar.homeLogo,
      homeScore: config.standingsMatchBar.homeScore ?? '0',
      awayTeamName: config.standingsMatchBar.awayTeamName || '',
      awayLogo: config.standingsMatchBar.awayLogo,
      awayScore: config.standingsMatchBar.awayScore ?? '0',
    };
  }
  const m = config.matches[0];
  if (
    m &&
    typeof m.homeScore === 'number' &&
    typeof m.awayScore === 'number'
  ) {
    return {
      homeTeamName: m.homeTeam,
      homeLogo: m.homeCustomLogo,
      homeScore: String(m.homeScore),
      awayTeamName: m.awayTeam,
      awayLogo: m.awayCustomLogo,
      awayScore: String(m.awayScore),
    };
  }
  return null;
}

export interface ThemePalette {
  bgBase: string;
  bgGradient: string;
  cardBg: string;
  cardBorder: string;
  divider: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentTextOnFill: string;
  rimGlow: string;
  flagRing: string;
  channelBg: string;
  channelText: string;
  isLight: boolean;
  backdropImage?: string;
  backdropOpacity: number;
}

export function getThemePalette(
  template: ThemeTemplateId,
  accentOverride?: string
): ThemePalette {
  switch (template) {
    case 'serie-a-fixtures': {
      const accent = accentOverride || '#38BDF8';
      return {
        bgBase: '#04264C',
        bgGradient:
          'repeating-linear-gradient(90deg, rgba(255,255,255,0.024) 0px, rgba(255,255,255,0.024) 18px, transparent 18px, transparent 36px), radial-gradient(circle at 50% 18%, rgba(56, 189, 248, 0.24) 0%, transparent 55%), linear-gradient(180deg, #073D75 0%, #042954 58%, #021A38 100%)',
        cardBg: 'rgba(255, 255, 255, 0.95)',
        cardBorder: 'rgba(56, 189, 248, 0.35)',
        divider: 'rgba(255, 255, 255, 0.16)',
        textPrimary: '#FFFFFF',
        textSecondary: '#E0F2FE',
        textMuted: '#93C5FD',
        accent,
        accentTextOnFill: '#031B36',
        rimGlow: 'radial-gradient(circle at 50% 50%, rgba(56, 189, 248, 0.25), transparent 70%)',
        flagRing: 'rgba(15, 23, 42, 0.14)',
        channelBg: '#0284C7',
        channelText: '#FFFFFF',
        isLight: false,
        backdropImage: STADIUM_BACKDROP_URL,
        backdropOpacity: 0.16,
      };
    }
    case 'weekend-schedule-gold': {
      const accent = accentOverride || '#FACC15';
      return {
        bgBase: '#050507',
        bgGradient:
          'linear-gradient(155deg, transparent 36%, rgba(185, 28, 28, 0.34) 36%, rgba(185, 28, 28, 0.34) 47%, transparent 47%), radial-gradient(circle at 50% 25%, rgba(185, 28, 28, 0.16) 0%, transparent 60%), linear-gradient(180deg, #09090C 0%, #050507 100%)',
        cardBg: '#FFFFFF',
        cardBorder: 'rgba(255, 255, 255, 0.18)',
        divider: 'rgba(255, 255, 255, 0.12)',
        textPrimary: '#FFFFFF',
        textSecondary: '#E4E4E7',
        textMuted: '#A1A1AA',
        accent,
        accentTextOnFill: '#090A0D',
        rimGlow: 'radial-gradient(circle at 50% 50%, rgba(250, 204, 21, 0.25), transparent 70%)',
        flagRing: 'rgba(15, 23, 42, 0.12)',
        channelBg: '#FACC15',
        channelText: '#090A0D',
        isLight: false,
        backdropImage: STUDIO_TEXTURE_URL,
        backdropOpacity: 0.14,
      };
    }
    case 'matchday-hero': {
      const accent = accentOverride || '#FACC15';
      return {
        bgBase: '#041236',
        bgGradient:
          'linear-gradient(180deg, #08205E 0%, #051646 48%, #030E30 100%)',
        cardBg: '#071C52',
        cardBorder: 'rgba(20, 224, 208, 0.42)',
        divider: 'rgba(255, 255, 255, 0.35)',
        textPrimary: '#FFFFFF',
        textSecondary: '#F1F5F9',
        textMuted: '#CBD5E1',
        accent,
        accentTextOnFill: '#090A0D',
        rimGlow: 'radial-gradient(circle at 50% 50%, rgba(20, 224, 208, 0.22), transparent 70%)',
        flagRing: '#14E0D0',
        channelBg: '#14E0D0',
        channelText: '#04102F',
        isLight: false,
        backdropImage: undefined,
        backdropOpacity: 0,
      };
    }
    case 'league-standings':
    case 'league-top-scorers': {
      const accent = accentOverride || '#FACC15';
      return {
        bgBase: '#041226',
        bgGradient:
          'radial-gradient(circle at 50% 10%, rgba(250, 204, 21, 0.14) 0%, transparent 46%), radial-gradient(circle at 82% 85%, rgba(56, 189, 248, 0.16) 0%, transparent 55%), linear-gradient(180deg, #071D3E 0%, #041226 56%, #020A17 100%)',
        cardBg: 'rgba(255, 255, 255, 0.065)',
        cardBorder: 'rgba(255, 255, 255, 0.12)',
        divider: 'rgba(255, 255, 255, 0.12)',
        textPrimary: '#FFFFFF',
        textSecondary: '#E2E8F0',
        textMuted: '#94A3B8',
        accent,
        accentTextOnFill: '#041226',
        rimGlow:
          'radial-gradient(circle at 50% 50%, rgba(250, 204, 21, 0.22), transparent 70%)',
        flagRing: 'rgba(255, 255, 255, 0.22)',
        channelBg: '#0284C7',
        channelText: '#FFFFFF',
        isLight: false,
        backdropImage: STADIUM_BACKDROP_URL,
        backdropOpacity: 0.16,
      };
    }
    case 'standings-yellow-overlay': {
      const accent = accentOverride || '#F4EB3B';
      return {
        bgBase: '#FFFFFF',
        bgGradient: '#FFFFFF',
        cardBg: '#000000',
        cardBorder: '#9E9E9E',
        divider: '#9E9E9E',
        textPrimary: '#FFFFFF',
        textSecondary: '#E5E7EB',
        textMuted: '#9CA3AF',
        accent,
        accentTextOnFill: '#000000',
        rimGlow: 'transparent',
        flagRing: 'rgba(255, 255, 255, 0.2)',
        channelBg: '#F4EB3B',
        channelText: '#000000',
        isLight: true,
        backdropImage: undefined,
        backdropOpacity: 0,
      };
    }
    case 'standings-orange-pills': {
      const accent = accentOverride || '#F45B00';
      return {
        bgBase: '#EE4F00',
        bgGradient:
          'linear-gradient(180deg, #FA6504 0%, #EE4F00 52%, #DC3E00 100%)',
        cardBg: '#FFFFFF',
        cardBorder: 'rgba(255, 255, 255, 0.96)',
        divider: 'rgba(244, 91, 0, 0.25)',
        textPrimary: '#09090B',
        textSecondary: '#18181B',
        textMuted: '#52525B',
        accent,
        accentTextOnFill: '#FFFFFF',
        rimGlow: 'transparent',
        flagRing: 'rgba(0, 0, 0, 0.1)',
        channelBg: '#F45B00',
        channelText: '#FFFFFF',
        isLight: false,
        backdropImage: undefined,
        backdropOpacity: 0,
      };
    }
    case 'top-scorers-gold-cards': {
      const accent = accentOverride || '#F4BE2C';
      return {
        bgBase: '#040404',
        bgGradient:
          'radial-gradient(ellipse 56% 40% at 3% 2%, rgba(224, 179, 68, 0.38) 0%, rgba(180, 134, 34, 0.14) 36%, transparent 72%), linear-gradient(180deg, #070706 0%, #040404 55%, #020202 100%)',
        cardBg: 'linear-gradient(90deg, #0A0A0A 0%, #171614 55%, #0D0C0A 100%)',
        cardBorder: '#D4B46A',
        divider: 'rgba(212, 180, 106, 0.28)',
        textPrimary: '#FFFFFF',
        textSecondary: '#F4E5B5',
        textMuted: '#C8A855',
        accent,
        accentTextOnFill: '#111111',
        rimGlow:
          'radial-gradient(circle at 12% 10%, rgba(244, 190, 44, 0.32), transparent 60%)',
        flagRing: 'rgba(212, 180, 106, 0.55)',
        channelBg: '#F4BE2C',
        channelText: '#111111',
        isLight: false,
        backdropImage: undefined,
        backdropOpacity: 0,
      };
    }
    case 'team-results-pro': {
      const accent = accentOverride || '#00D61D';
      return {
        bgBase: '#000000',
        bgGradient: 'linear-gradient(180deg, #000000 0%, #000000 100%)',
        cardBg: '#FFFFFF',
        cardBorder: 'rgba(255, 255, 255, 0.92)',
        divider: 'rgba(255, 255, 255, 0.14)',
        textPrimary: '#FFFFFF',
        textSecondary: '#E4E4E7',
        textMuted: '#A1A1AA',
        accent,
        accentTextOnFill: '#FFFFFF',
        rimGlow: 'none',
        flagRing: 'rgba(255, 255, 255, 0.25)',
        channelBg: '#0F8C15',
        channelText: '#FFFFFF',
        isLight: false,
        backdropImage: undefined,
        backdropOpacity: 0,
      };
    }
    case 'scores-gold-strip': {
      const accent = accentOverride || '#FFB800';
      return {
        bgBase: 'transparent',
        bgGradient: 'transparent',
        cardBg: 'rgba(251, 253, 252, 0.94)',
        cardBorder: 'rgba(15, 23, 42, 0.06)',
        divider: 'rgba(15, 23, 42, 0.08)',
        textPrimary: '#081B5B',
        textSecondary: '#1E293B',
        textMuted: '#64748B',
        accent,
        accentTextOnFill: '#081B5B',
        rimGlow: 'none',
        flagRing: 'rgba(15, 23, 42, 0.1)',
        channelBg: '#FFB800',
        channelText: '#081B5B',
        isLight: true,
        backdropImage: undefined,
        backdropOpacity: 0,
      };
    }
    case 'neon-matchday-frame': {
      const accent = accentOverride || '#B5FF00';
      return {
        bgBase: '#000000',
        bgGradient: '#000000',
        cardBg: '#000000',
        cardBorder: accent,
        divider: 'rgba(255, 255, 255, 0.16)',
        textPrimary: '#FFFFFF',
        textSecondary: '#F4F4F5',
        textMuted: '#D4D4D8',
        accent,
        accentTextOnFill: '#000000',
        rimGlow: 'none',
        flagRing: accent,
        channelBg: '#F5C400',
        channelText: '#000000',
        isLight: false,
        backdropImage: undefined,
        backdropOpacity: 0,
      };
    }
    case 'gold-vs-matchcard': {
      const accent = accentOverride || '#F5B800';
      return {
        bgBase: '#000000',
        bgGradient: '#000000',
        cardBg: '#030833',
        cardBorder: '#1A3CF2',
        divider: 'rgba(255, 255, 255, 0.16)',
        textPrimary: '#FFFFFF',
        textSecondary: '#F4F4F5',
        textMuted: '#D4D4D8',
        accent,
        accentTextOnFill: '#000000',
        rimGlow: 'none',
        flagRing: accent,
        channelBg: '#ED0000',
        channelText: '#FFFFFF',
        isLight: false,
        backdropImage: undefined,
        backdropOpacity: 0,
      };
    }
    case 'cyan-split-matchday': {
      const accent = accentOverride || '#00F0FF';
      return {
        bgBase: '#020614',
        bgGradient:
          'radial-gradient(ellipse 68% 58% at 74% 30%, rgba(20, 56, 138, 0.62) 0%, transparent 66%), radial-gradient(ellipse 68% 58% at 74% 78%, rgba(18, 52, 132, 0.58) 0%, transparent 66%), linear-gradient(108deg, #010208 0%, #03091B 34%, #0B1E52 68%, #07143A 100%)',
        cardBg: '#FFFFFF',
        cardBorder: 'rgba(110, 224, 255, 0.65)',
        divider: accent,
        textPrimary: '#FFFFFF',
        textSecondary: '#F4F4F5',
        textMuted: '#CBD5E1',
        accent,
        accentTextOnFill: '#04101A',
        rimGlow: 'none',
        flagRing: 'rgba(110, 224, 255, 0.65)',
        channelBg: '#5A0A5B',
        channelText: '#FFFFFF',
        isLight: false,
        backdropImage: undefined,
        backdropOpacity: 0,
      };
    }
    case 'knockout-bracket': {
      const accent = accentOverride || '#EAB308';
      return {
        bgBase: '#164385',
        bgGradient:
          'radial-gradient(circle at 50% 24%, rgba(44, 108, 196, 0.42) 0%, transparent 56%), linear-gradient(180deg, #164080 0%, #1B4E96 48%, #133A73 100%)',
        cardBg: 'rgba(11, 34, 72, 0.34)',
        cardBorder: '#FFFFFF',
        divider: 'rgba(255, 255, 255, 0.65)',
        textPrimary: '#FFFFFF',
        textSecondary: '#E2E8F0',
        textMuted: '#CBD5E1',
        accent,
        accentTextOnFill: '#090A0D',
        rimGlow: 'none',
        flagRing: '#FFFFFF',
        channelBg: '#0E2D5E',
        channelText: '#FFFFFF',
        isLight: false,
        backdropImage: undefined,
        backdropOpacity: 0,
      };
    }
    case 'purple-gold-matchday': {
      const accent = accentOverride || '#FACC15';
      return {
        bgBase: '#12021F',
        bgGradient:
          'radial-gradient(circle at 86% 18%, rgba(56, 12, 86, 0.55) 0%, transparent 42%), radial-gradient(circle at 12% 88%, rgba(16, 62, 45, 0.42) 0%, transparent 38%), linear-gradient(180deg, #10011C 0%, #1F0433 52%, #0B0114 100%)',
        cardBg: 'transparent',
        cardBorder: 'rgba(255, 255, 255, 0.9)',
        divider: '#FFFFFF',
        textPrimary: '#FFFFFF',
        textSecondary: '#F4F4F5',
        textMuted: '#D4D4D8',
        accent,
        accentTextOnFill: '#090A0D',
        rimGlow: 'none',
        flagRing: '#FFFFFF',
        channelBg: '#109E38',
        channelText: '#FFFFFF',
        isLight: false,
        backdropImage: undefined,
        backdropOpacity: 0,
      };
    }
    case 'emerald-dual-time': {
      const accent = accentOverride || '#F4C40F';
      return {
        bgBase: '#000000',
        bgGradient: 'linear-gradient(180deg, #000000 0%, #000000 100%)',
        cardBg: '#01281B',
        cardBorder: '#00A86B',
        divider: 'rgba(0, 168, 107, 0.35)',
        textPrimary: '#FFFFFF',
        textSecondary: '#E4E4E7',
        textMuted: '#A1A1AA',
        accent,
        accentTextOnFill: '#000000',
        rimGlow: 'none',
        flagRing: 'rgba(255, 255, 255, 0.85)',
        channelBg: '#00A86B',
        channelText: '#FFFFFF',
        isLight: false,
        backdropImage: undefined,
        backdropOpacity: 0,
      };
    }
    case 'expected-lineup': {
      const accent = accentOverride || '#FACC15';
      return {
        bgBase: '#051A10',
        bgGradient: 'linear-gradient(180deg, #051A10 0%, #072416 55%, #03110B 100%)',
        cardBg: '#0D562A',
        cardBorder: 'rgba(255, 255, 255, 0.3)',
        divider: 'rgba(255, 255, 255, 0.16)',
        textPrimary: '#FFFFFF',
        textSecondary: '#E2E8F0',
        textMuted: '#94A3B8',
        accent,
        accentTextOnFill: '#090A0D',
        rimGlow: 'none',
        flagRing: 'rgba(255, 255, 255, 0.7)',
        channelBg: '#16A34A',
        channelText: '#FFFFFF',
        isLight: false,
        backdropImage: STADIUM_BACKDROP_URL,
        backdropOpacity: 0.18,
      };
    }
    case 'official-lineup-blue': {
      const accent = accentOverride || '#FCE008';
      return {
        bgBase: '#020B24',
        bgGradient: 'linear-gradient(180deg, #020C28 0%, #041748 48%, #01081C 100%)',
        cardBg: '#003599',
        cardBorder: '#FFFFFF',
        divider: 'rgba(255, 255, 255, 0.2)',
        textPrimary: '#FFFFFF',
        textSecondary: '#E2E8F0',
        textMuted: '#93C5FD',
        accent,
        accentTextOnFill: '#08080A',
        rimGlow: 'none',
        flagRing: '#FFFFFF',
        channelBg: '#0044B8',
        channelText: '#FFFFFF',
        isLight: false,
        backdropImage: STADIUM_BACKDROP_URL,
        backdropOpacity: 0.36,
      };
    }
    case 'lineup-ucl-navy': {
      const accent = accentOverride || '#E8C568';
      return {
        bgBase: '#06154A',
        bgGradient:
          'linear-gradient(180deg, #06144A 0%, #0D2578 24%, #0B2064 58%, #06133D 100%)',
        cardBg: '#0B1531',
        cardBorder: '#FFFFFF',
        divider: 'rgba(255, 255, 255, 0.35)',
        textPrimary: '#FFFFFF',
        textSecondary: '#F1D27A',
        textMuted: '#93C5FD',
        accent,
        accentTextOnFill: '#080D1F',
        rimGlow: 'none',
        flagRing: '#FFFFFF',
        channelBg: '#0D2578',
        channelText: '#F1D27A',
        isLight: false,
        backdropImage: STADIUM_BACKDROP_URL,
        backdropOpacity: 0.46,
      };
    }
    case 'fulltime-result-frame': {
      const accent = accentOverride || '#DCF41A';
      return {
        bgBase: '#050608',
        bgGradient: 'linear-gradient(180deg, #0D1014 0%, #07080B 55%, #020304 100%)',
        cardBg: 'rgba(5, 6, 8, 0.72)',
        cardBorder: '#FFFFFF',
        divider: 'rgba(255, 255, 255, 0.18)',
        textPrimary: '#FFFFFF',
        textSecondary: '#E2E8F0',
        textMuted: '#94A3B8',
        accent,
        accentTextOnFill: '#08080A',
        rimGlow: 'none',
        flagRing: '#FFFFFF',
        channelBg: '#DCF41A',
        channelText: '#08080A',
        isLight: false,
        backdropImage: undefined,
        backdropOpacity: 0,
      };
    }
    case 'afcon-emerald':
    default: {
      const accent = accentOverride || '#F5C400';
      return {
        bgBase: '#000000',
        bgGradient: '#000000',
        cardBg: '#000000',
        cardBorder: '#FFFFFF',
        divider: '#FFFFFF',
        textPrimary: '#FFFFFF',
        textSecondary: '#F4F4F5',
        textMuted: '#D4D4D8',
        accent,
        accentTextOnFill: '#000000',
        rimGlow: 'none',
        flagRing: '#FFFFFF',
        channelBg: '#5B2D90',
        channelText: '#FFFFFF',
        isLight: false,
        backdropImage: undefined,
        backdropOpacity: 0,
      };
    }
  }
}

export const DEFAULT_TONE_ADJUSTMENT: ImageToneAdjustment = {
  brightness: 100,
  contrast: 100,
};

export function getTemplateToneAdjustment(
  config: PosterConfig,
  templateId: ThemeTemplateId = config.template
): ImageToneAdjustment {
  const raw = config.templateAdjustments?.[templateId];
  return {
    brightness: typeof raw?.brightness === 'number' ? raw.brightness : 100,
    contrast: typeof raw?.contrast === 'number' ? raw.contrast : 100,
  };
}

export interface BackgroundColorPresetDef {
  id: Exclude<BackgroundColorPresetId, 'default' | 'custom'>;
  labelAr: string;
  swatch: string;
  bgTop: string;
  bgMid: string;
  bgBottom: string;
  glow: string;
  isLight: boolean;
}

export const BACKGROUND_COLOR_PRESETS: BackgroundColorPresetDef[] = [
  {
    id: 'obsidian',
    labelAr: 'فحمي',
    swatch: '#0D0F16',
    bgTop: '#141722',
    bgMid: '#090A0E',
    bgBottom: '#050608',
    glow: 'rgba(255, 255, 255, 0.08)',
    isLight: false,
  },
  {
    id: 'royal-blue',
    labelAr: 'أزرق ملكي',
    swatch: '#042954',
    bgTop: '#073D75',
    bgMid: '#042954',
    bgBottom: '#021A38',
    glow: 'rgba(56, 189, 248, 0.24)',
    isLight: false,
  },
  {
    id: 'emerald-night',
    labelAr: 'زمردي',
    swatch: '#062418',
    bgTop: '#0A3323',
    bgMid: '#061B13',
    bgBottom: '#030E0A',
    glow: 'rgba(16, 185, 129, 0.22)',
    isLight: false,
  },
  {
    id: 'crimson-arena',
    labelAr: 'عنابي',
    swatch: '#2E0912',
    bgTop: '#420E1B',
    bgMid: '#21070E',
    bgBottom: '#100307',
    glow: 'rgba(239, 68, 68, 0.22)',
    isLight: false,
  },
  {
    id: 'amber-dusk',
    labelAr: 'برونزي',
    swatch: '#261A08',
    bgTop: '#36250B',
    bgMid: '#1B1206',
    bgBottom: '#0D0903',
    glow: 'rgba(234, 179, 8, 0.22)',
    isLight: false,
  },
  {
    id: 'ivory-paper',
    labelAr: 'ورقي فاتح',
    swatch: '#F4EFE6',
    bgTop: '#F6F2EA',
    bgMid: '#EFE9DD',
    bgBottom: '#E6DEC9',
    glow: 'rgba(185, 28, 28, 0.06)',
    isLight: true,
  },
];

export const DEFAULT_TEMPLATE_BACKGROUND: TemplateBackgroundConfig = {
  colorPreset: 'default',
  backdropType: 'default',
};

export function getTemplateBackgroundConfig(
  config: PosterConfig,
  templateId: ThemeTemplateId = config.template
): TemplateBackgroundConfig {
  const raw = config.templateBackgrounds?.[templateId];
  return {
    colorPreset: raw?.colorPreset || 'default',
    customColor: raw?.customColor,
    barColor: raw?.barColor,
    backdropType: raw?.backdropType || 'default',
    customBackdropUrl: raw?.customBackdropUrl,
    backdropOpacity: raw?.backdropOpacity,
  };
}

export function getTemplateLogoScalePercent(
  config: PosterConfig,
  templateId: ThemeTemplateId = config.template
): number {
  const raw = config.templateLogoScales?.[templateId];
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 100;
  return Math.max(60, Math.min(150, Math.round(raw)));
}

export function getTemplateLogoScale(
  config: PosterConfig,
  templateId: ThemeTemplateId = config.template
): number {
  return getTemplateLogoScalePercent(config, templateId) / 100;
}

function parseHexColor(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function adjustHexBrightness(hex: string, delta: number): string {
  const rgb = parseHexColor(hex);
  if (!rgb) return hex;
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const r = clamp(rgb.r + delta);
  const g = clamp(rgb.g + delta);
  const b = clamp(rgb.b + delta);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function isHexLight(hex: string): boolean {
  const rgb = parseHexColor(hex);
  if (!rgb) return false;
  const lum = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  return lum > 0.58;
}

export interface ResolvedPosterVisuals {
  palette: ThemePalette;
  isDefaultColor: boolean;
  isTransparent: boolean;
  bgStops: [string, string, string];
  glowColor: string;
  isCustomBackdrop: boolean;
  shouldShowBackdrop: boolean;
  heroBarBg: string;
  heroBarIsLight: boolean;
  heroBarText: string;
  heroBarBorder: string;
  heroBarTitleColor: string;
}

const TransparentCheckerboardSvg: React.FC<{
  width: number;
  height: number;
  isLight?: boolean;
}> = ({ width, height, isLight }) => (
  <svg
    width={width}
    height={height}
    viewBox={`0 0 ${width} ${height}`}
    className="absolute inset-0 pointer-events-none"
    aria-hidden="true"
  >
    <defs>
      <pattern
        id={isLight ? 'png-checker-light' : 'png-checker-dark'}
        width="24"
        height="24"
        patternUnits="userSpaceOnUse"
      >
        <rect
          width="24"
          height="24"
          fill={isLight ? '#D4D4D8' : '#11141C'}
        />
        <rect
          x="0"
          y="0"
          width="12"
          height="12"
          fill={isLight ? '#E4E4E7' : '#1B202C'}
        />
        <rect
          x="12"
          y="12"
          width="12"
          height="12"
          fill={isLight ? '#E4E4E7' : '#1B202C'}
        />
      </pattern>
    </defs>
    <rect
      width={width}
      height={height}
      fill={`url(#${isLight ? 'png-checker-light' : 'png-checker-dark'})`}
    />
  </svg>
);

export function resolvePosterVisuals(config: PosterConfig): ResolvedPosterVisuals {
  const basePalette = getThemePalette(config.template, config.accentColorOverride);
  const bgCfg = getTemplateBackgroundConfig(config);

  let palette: ThemePalette = { ...basePalette };
  let isDefaultColor = true;
  let isTransparent = false;
  let bgStops: [string, string, string] =
    config.template === 'serie-a-fixtures'
      ? ['#073D75', '#042954', '#021A38']
      : config.template === 'league-standings' || config.template === 'league-top-scorers'
      ? ['#071D3E', '#041226', '#020A17']
      : config.template === 'standings-yellow-overlay' ||
        config.template === 'scores-gold-strip'
      ? ['#FFFFFF', '#FFFFFF', '#FFFFFF']
      : config.template === 'standings-orange-pills'
      ? ['#FA6504', '#EE4F00', '#DC3E00']
      : config.template === 'top-scorers-gold-cards'
      ? ['#070706', '#040404', '#020202']
      : config.template === 'team-results-pro' ||
        config.template === 'emerald-dual-time' ||
        config.template === 'neon-matchday-frame' ||
        config.template === 'gold-vs-matchcard'
      ? ['#000000', '#000000', '#000000']
      : config.template === 'purple-gold-matchday'
      ? ['#10011C', '#1F0433', '#0B0114']
      : config.template === 'cyan-split-matchday'
      ? ['#020512', '#0B1D4E', '#040C24']
      : config.template === 'weekend-schedule-gold'
      ? ['#09090C', '#060608', '#040406']
      : config.template === 'matchday-hero'
      ? ['#08205E', '#051646', '#030E30']
      : config.template === 'knockout-bracket'
      ? ['#164080', '#1B4E96', '#133A73']
      : config.template === 'official-lineup-blue'
      ? ['#020C28', '#041748', '#01081C']
      : config.template === 'lineup-ucl-navy'
      ? ['#06144A', '#0D2578', '#06133D']
      : config.template === 'fulltime-result-frame'
      ? ['#0D1014', '#07080B', '#020304']
      : config.template === 'expected-lineup'
      ? (() => {
          const lu = resolveExpectedLineup(config);
          const pt = LINEUP_PITCH_THEMES[lu.pitchTheme] || LINEUP_PITCH_THEMES['emerald-classic'];
          return [pt.outerBgTop, pt.outerBgMid, pt.outerBgBottom] as [string, string, string];
        })()
      : ['#000000', '#000000', '#000000'];
  let glowColor = palette.isLight
    ? 'rgba(185, 28, 28, 0.06)'
    : `${palette.accent}26`;

  if (
    bgCfg.colorPreset === 'transparent' ||
    (config.template === 'scores-gold-strip' && bgCfg.colorPreset === 'default')
  ) {
    isDefaultColor = bgCfg.colorPreset === 'default';
    isTransparent = true;
    palette = {
      ...palette,
      bgBase: 'transparent',
      bgGradient: 'transparent',
      ...(config.template === 'league-standings' ||
      config.template === 'league-top-scorers' ||
      config.template === 'team-results-pro'
        ? {
            cardBg: 'rgba(10, 18, 36, 0.86)',
            cardBorder: 'rgba(255, 255, 255, 0.16)',
          }
        : config.template === 'top-scorers-gold-cards'
        ? {
            cardBg: 'rgba(14, 13, 11, 0.92)',
            cardBorder: '#D4B46A',
          }
        : {}),
    };
  } else if (bgCfg.colorPreset === 'custom' && bgCfg.customColor) {
    isDefaultColor = false;
    const baseHex = bgCfg.customColor;
    const customLight = isHexLight(baseHex);
    const bgTop = adjustHexBrightness(baseHex, customLight ? 8 : 16);
    const bgMid = baseHex;
    const bgBottom = adjustHexBrightness(baseHex, customLight ? -16 : -14);
    bgStops = [bgTop, bgMid, bgBottom];
    glowColor = customLight ? 'rgba(20, 18, 16, 0.06)' : `${palette.accent}28`;
    palette = {
      ...palette,
      bgBase: bgMid,
      bgGradient: `radial-gradient(circle at 50% 20%, ${glowColor} 0%, transparent 55%), linear-gradient(180deg, ${bgTop} 0%, ${bgMid} 58%, ${bgBottom} 100%)`,
      isLight: customLight,
      ...(customLight !== basePalette.isLight
        ? customLight
          ? {
              cardBg: 'rgba(255, 255, 255, 0.80)',
              cardBorder: 'rgba(28, 25, 23, 0.14)',
              divider: 'rgba(28, 25, 23, 0.14)',
              textPrimary: '#141210',
              textSecondary: '#44403C',
              textMuted: '#78716C',
              flagRing: 'rgba(28, 25, 23, 0.18)',
              channelBg: '#1C1917',
              channelText: '#FFFFFF',
            }
          : {
              cardBg: 'rgba(15, 20, 30, 0.72)',
              cardBorder: 'rgba(255, 255, 255, 0.16)',
              divider: 'rgba(255, 255, 255, 0.12)',
              textPrimary: '#FAFAFA',
              textSecondary: '#D4D4D8',
              textMuted: '#A1A1AA',
              flagRing: 'rgba(255, 255, 255, 0.24)',
              channelBg: '#0284C7',
              channelText: '#FFFFFF',
            }
        : {}),
    };
  } else if (bgCfg.colorPreset !== 'default') {
    const preset = BACKGROUND_COLOR_PRESETS.find((p) => p.id === bgCfg.colorPreset);
    if (preset) {
      isDefaultColor = false;
      bgStops = [preset.bgTop, preset.bgMid, preset.bgBottom];
      glowColor = preset.glow;
      palette = {
        ...palette,
        bgBase: preset.bgMid,
        bgGradient:
          config.template === 'serie-a-fixtures'
            ? `repeating-linear-gradient(90deg, rgba(255,255,255,0.024) 0px, rgba(255,255,255,0.024) 18px, transparent 18px, transparent 36px), radial-gradient(circle at 50% 18%, ${preset.glow} 0%, transparent 55%), linear-gradient(180deg, ${preset.bgTop} 0%, ${preset.bgMid} 58%, ${preset.bgBottom} 100%)`
            : `radial-gradient(circle at 50% 20%, ${preset.glow} 0%, transparent 55%), linear-gradient(180deg, ${preset.bgTop} 0%, ${preset.bgMid} 58%, ${preset.bgBottom} 100%)`,
        isLight: preset.isLight,
        ...(preset.isLight !== basePalette.isLight
          ? preset.isLight
            ? {
                cardBg: 'rgba(255, 255, 255, 0.80)',
                cardBorder: 'rgba(28, 25, 23, 0.14)',
                divider: 'rgba(28, 25, 23, 0.14)',
                textPrimary: '#141210',
                textSecondary: '#44403C',
                textMuted: '#78716C',
                flagRing: 'rgba(28, 25, 23, 0.18)',
                channelBg: '#1C1917',
                channelText: '#FFFFFF',
              }
            : {
                cardBg: 'rgba(15, 20, 30, 0.72)',
                cardBorder: 'rgba(255, 255, 255, 0.16)',
                divider: 'rgba(255, 255, 255, 0.12)',
                textPrimary: '#FAFAFA',
                textSecondary: '#D4D4D8',
                textMuted: '#A1A1AA',
                flagRing: 'rgba(255, 255, 255, 0.24)',
                channelBg: '#0284C7',
                channelText: '#FFFFFF',
              }
          : {}),
      };
    }
  }

  let backdropImage = basePalette.backdropImage;
  let backdropOpacity = basePalette.backdropOpacity;
  let isCustomBackdrop = false;

  if (bgCfg.backdropType === 'none') {
    backdropImage = undefined;
    backdropOpacity = 0;
  } else if (bgCfg.backdropType === 'stadium') {
    backdropImage = STADIUM_BACKDROP_URL;
    backdropOpacity =
      typeof bgCfg.backdropOpacity === 'number'
        ? bgCfg.backdropOpacity
        : basePalette.backdropOpacity || 0.26;
  } else if (bgCfg.backdropType === 'studio') {
    backdropImage = STUDIO_TEXTURE_URL;
    backdropOpacity =
      typeof bgCfg.backdropOpacity === 'number'
        ? bgCfg.backdropOpacity
        : basePalette.backdropOpacity || 0.30;
  } else if (bgCfg.backdropType === 'custom' && bgCfg.customBackdropUrl) {
    backdropImage = bgCfg.customBackdropUrl;
    backdropOpacity =
      typeof bgCfg.backdropOpacity === 'number' ? bgCfg.backdropOpacity : 0.48;
    isCustomBackdrop = true;
  } else if (typeof bgCfg.backdropOpacity === 'number') {
    backdropOpacity = bgCfg.backdropOpacity;
  }

  palette.backdropImage = backdropImage;
  palette.backdropOpacity = backdropOpacity;

  const shouldShowBackdrop = Boolean(
    !isTransparent &&
      backdropImage &&
      bgCfg.backdropType !== 'none' &&
      (bgCfg.backdropType !== 'default' || config.showStadiumBackdrop)
  );

  const explicitBarHex = bgCfg.barColor?.trim();
  const heroBarBg = explicitBarHex
    ? explicitBarHex
    : isTransparent
    ? palette.isLight
      ? 'rgba(255, 255, 255, 0.92)'
      : 'rgba(7, 28, 82, 0.92)'
    : palette.isLight
    ? 'rgba(255, 255, 255, 0.95)'
    : isDefaultColor
    ? '#071C52'
    : adjustHexBrightness(bgStops[2], -6);
  const heroBarIsLight = explicitBarHex
    ? isHexLight(explicitBarHex)
    : palette.isLight;
  const heroBarText = heroBarIsLight ? '#0F172A' : '#FFFFFF';
  const heroBarBorder = heroBarIsLight
    ? 'rgba(15, 23, 42, 0.18)'
    : 'rgba(255, 255, 255, 0.28)';
  const heroBarTitleColor = heroBarIsLight
    ? config.accentColorOverride && !isHexLight(config.accentColorOverride)
      ? config.accentColorOverride
      : '#0B2460'
    : palette.accent;

  return {
    palette,
    isDefaultColor,
    isTransparent,
    bgStops,
    glowColor,
    isCustomBackdrop,
    shouldShowBackdrop,
    heroBarBg,
    heroBarIsLight,
    heroBarText,
    heroBarBorder,
    heroBarTitleColor,
  };
}

export function getOptional433BadgeMetrics(config: PosterConfig): {
  left: number;
  top: number;
  size: number;
} {
  const isStory = config.aspect === '9:16';
  const isSquare = config.aspect === '1:1';
  const isFramed =
    config.template === 'gold-vs-matchcard' ||
    config.template === 'neon-matchday-frame';
  const size = isSquare ? 34 : isStory ? 38 : 36;
  const left = isFramed ? 26 : 14;
  const top = isFramed ? (isStory ? 28 : 24) : isStory ? 24 : 10;
  return { left, top, size };
}

export function resolveSplitContentLeft(
  align: PosterConfig['contentAlign'],
  logicalW: number,
  blockW: number,
  edgePad = 0
): number {
  if (align === 'center') return Math.round((logicalW - blockW) / 2);
  if (align === 'right') return Math.max(0, logicalW - blockW - edgePad);
  return edgePad;
}

export function resolveCenteredBlockShiftX(
  align: PosterConfig['contentAlign'],
  maxShift: number
): number {
  if (align === 'left') return -maxShift;
  if (align === 'right') return maxShift;
  return 0;
}

export function getInnerAlignTransform(
  align: PosterConfig['contentAlign'],
  logicalW: number,
  logicalH: number,
  scaleFactor = 0.85,
  edgePad = 12
): { scale: number; tx: number; ty: number } {
  if (align !== 'left' && align !== 'right') {
    return { scale: 1, tx: 0, ty: 0 };
  }
  const scaledW = logicalW * scaleFactor;
  const scaledH = logicalH * scaleFactor;
  const tx =
    align === 'left'
      ? edgePad
      : Math.max(0, logicalW - scaledW - edgePad);
  const ty = Math.round((logicalH - scaledH) / 2);
  return { scale: scaleFactor, tx, ty };
}

interface BroadcastPosterCoreProps extends BroadcastPosterProps {
  containerRef: React.RefObject<HTMLDivElement | null>;
  scale: number;
}

const BroadcastPosterCore: React.FC<BroadcastPosterCoreProps> = ({
  config,
  portraits,
  className = '',
  containerRef,
  scale,
}) => {
  const logicalW = 540;
  const logicalH =
    config.aspect === '9:16' ? 960 : config.aspect === '1:1' ? 540 : 675;
  const cssAspectRatio =
    config.aspect === '9:16'
      ? '9 / 16'
      : config.aspect === '1:1'
      ? '1 / 1'
      : '4 / 5';

  const {
    palette,
    isDefaultColor,
    isTransparent,
    isCustomBackdrop,
    shouldShowBackdrop,
    heroBarBg,
    heroBarText,
    heroBarBorder,
    heroBarTitleColor,
  } = resolvePosterVisuals(config);
  const tone = getTemplateToneAdjustment(config);
  const logoScale = getTemplateLogoScale(config);
  const toneFilter =
    tone.brightness !== 100 || tone.contrast !== 100
      ? `brightness(${tone.brightness}%) contrast(${tone.contrast}%)`
      : undefined;
  const isStory = config.aspect === '9:16';
  const isSquare = config.aspect === '1:1';

  const getPortraitUrl = (match: MatchItem) => {
    if (match.portraitSource === 'custom' && match.customPortraitUrl) {
      return match.customPortraitUrl;
    }
    return match.awayPlayerUrl || match.homePlayerUrl || '';
  };

  if (config.template === 'knockout-bracket') {
    const bracket = resolveKnockoutBracket(config.knockoutBracket, config.lang || 'ar');
    const layout = computeKnockoutBracketLayout(
      logicalW,
      logicalH,
      bracket.mode,
      bracket.showThirdPlace
    );
    const isFr = config.lang === 'fr';
    const textMain = palette.isLight ? '#0B1733' : '#FFFFFF';
    const lineStroke = palette.isLight
      ? 'rgba(11, 23, 51, 0.55)'
      : 'rgba(255, 255, 255, 0.68)';
    const boxBorder = palette.isLight ? '#0B1733' : '#FFFFFF';
    const emptyFill = palette.isLight
      ? 'rgba(11, 23, 51, 0.08)'
      : 'rgba(10, 32, 70, 0.36)';
    const trophySrc = bracket.customTrophyUrl
      ? ensureProxiedUrl(bracket.customTrophyUrl)
      : GOLDEN_TROPHY_DATA_URI;
    const cornerLogo = config.leagueLogo ? ensureProxiedUrl(config.leagueLogo) : '';
    const cornerBrand = (config.brandName || config.socialHandle || '').trim();
    const cornerLogoSize = Math.round(38 * logoScale);

    return (
      <div
        ref={containerRef}
        dir="ltr"
        className={`relative w-full overflow-hidden select-none ${className}`}
        style={{
          aspectRatio: cssAspectRatio,
          backgroundColor: isTransparent ? 'transparent' : palette.bgBase,
        }}
      >
        <div
          style={{
            width: logicalW,
            height: logicalH,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            position: 'relative',
            backgroundColor: isTransparent ? 'transparent' : palette.bgBase,
            backgroundImage: isTransparent ? 'none' : palette.bgGradient,
            filter: toneFilter,
          }}
        >
          {/* Optional Custom Backdrop */}
          {!isTransparent && shouldShowBackdrop && palette.backdropImage && (
            <img
              src={palette.backdropImage}
              alt=""
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover pointer-events-none"
              style={{ opacity: palette.backdropOpacity }}
            />
          )}

          {/* Subtle Aerial Stadium & Football Pitch Lines (matching reference backdrop) */}
          {!isTransparent && isDefaultColor && (
            <svg
              className="absolute inset-0 w-full h-full pointer-events-none"
              viewBox={`0 0 ${logicalW} ${logicalH}`}
              preserveAspectRatio="none"
            >
              {/* Faint Upper Stadium Seating Tiers */}
              {Array.from({ length: 10 }).map((_, idx) => {
                const y = 16 + idx * 14;
                return (
                  <line
                    key={`tier-${idx}`}
                    x1={0}
                    y1={y}
                    x2={logicalW}
                    y2={y}
                    stroke="#FFFFFF"
                    strokeOpacity={0.035}
                    strokeWidth={1}
                  />
                );
              })}
              {/* Faint Stadium Touchline / Halfway Pitch Geometry */}
              <rect
                x={28}
                y={logicalH * 0.44}
                width={logicalW - 56}
                height={logicalH * 0.52}
                fill="none"
                stroke="#FFFFFF"
                strokeOpacity={0.05}
                strokeWidth={1.4}
              />
              <line
                x1={28}
                y1={layout.centerPitchY}
                x2={logicalW - 28}
                y2={layout.centerPitchY}
                stroke="#FFFFFF"
                strokeOpacity={0.055}
                strokeWidth={1.4}
              />
              <circle
                cx={logicalW / 2}
                cy={layout.centerPitchY}
                r={layout.centerPitchR}
                fill="none"
                stroke="#FFFFFF"
                strokeOpacity={0.055}
                strokeWidth={1.6}
              />
              <circle
                cx={logicalW / 2}
                cy={layout.centerPitchY}
                r={3.5}
                fill="#FFFFFF"
                fillOpacity={0.07}
              />
            </svg>
          )}

          {/* Aligned Bracket Foreground Layer */}
          {(() => {
            const kbAlign = getInnerAlignTransform(
              config.contentAlign,
              logicalW,
              logicalH,
              0.85,
              10
            );
            return (
              <div
                className="absolute inset-0"
                style={
                  kbAlign.scale !== 1
                    ? {
                        transform: `translate(${kbAlign.tx}px, ${kbAlign.ty}px) scale(${kbAlign.scale})`,
                        transformOrigin: 'top left',
                      }
                    : undefined
                }
              >
          {/* Optional Top-Left Competition Logo & Top-Right Brand */}
          {cornerLogo && (
            <div
              className="absolute z-20 flex items-center justify-center"
              style={{
                top: 18,
                left: 22,
                width: cornerLogoSize,
                height: cornerLogoSize,
              }}
            >
              <img
                src={cornerLogo}
                alt=""
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain drop-shadow-[0_2px_8px_rgba(0,0,0,0.45)]"
              />
            </div>
          )}
          {cornerBrand && (
            <div
              className="absolute z-20"
              style={{ top: 22, right: 22, maxWidth: 160 }}
            >
              <span
                className="font-display font-black tracking-wide truncate block text-right"
                style={{
                  fontSize: 13,
                  color: textMain,
                  opacity: 0.9,
                }}
              >
                {cornerBrand}
              </span>
            </div>
          )}

          {/* Knockout Bracket Connector Lines */}
          <svg
            className="absolute inset-0 w-full h-full pointer-events-none z-10"
            viewBox={`0 0 ${logicalW} ${logicalH}`}
          >
            {layout.lines.map((ln, idx) => (
              <line
                key={`ln-${idx}`}
                x1={ln.x1}
                y1={ln.y1}
                x2={ln.x2}
                y2={ln.y2}
                stroke={lineStroke}
                strokeWidth={1.25}
                strokeLinecap="square"
              />
            ))}
          </svg>

          {/* Center Golden Championship Trophy */}
          {bracket.showTrophy && (
            <div
              className="absolute z-20 flex items-center justify-center pointer-events-none"
              style={{
                left: layout.trophyRect.x,
                top: layout.trophyRect.y,
                width: layout.trophyRect.w,
                height: layout.trophyRect.h,
              }}
            >
              <img
                src={trophySrc}
                alt=""
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            </div>
          )}

          {/* Center FINAL Heading */}
          {bracket.finalTitle.trim() && (
            <div
              className="absolute z-20 -translate-x-1/2 -translate-y-1/2 text-center pointer-events-none"
              style={{
                left: layout.finalLabelPos.x,
                top: layout.finalLabelPos.y,
                width: 170,
              }}
            >
              <span
                dir={/[\u0600-\u06FF]/.test(bracket.finalTitle) ? 'rtl' : 'ltr'}
                className="font-display font-black tracking-wider uppercase block leading-none"
                style={{
                  fontSize: layout.finalLabelPos.fontSize,
                  color: textMain,
                  textShadow: palette.isLight
                    ? 'none'
                    : '0 2px 10px rgba(4, 16, 40, 0.55)',
                }}
              >
                {bracket.finalTitle.trim()}
              </span>
            </div>
          )}

          {/* Center THIRD PLACE PLAY-OFF Heading */}
          {bracket.showThirdPlace && bracket.thirdPlaceTitle.trim() && (
            <div
              className="absolute z-20 -translate-x-1/2 -translate-y-1/2 text-center pointer-events-none"
              style={{
                left: layout.thirdPlaceLabelPos.x,
                top: layout.thirdPlaceLabelPos.y,
                width: 168,
              }}
            >
              <span
                dir={
                  /[\u0600-\u06FF]/.test(bracket.thirdPlaceTitle) ? 'rtl' : 'ltr'
                }
                className="font-display font-extrabold tracking-wide uppercase block leading-none"
                style={{
                  fontSize: layout.thirdPlaceLabelPos.fontSize,
                  color: textMain,
                  opacity: 0.94,
                }}
              >
                {bracket.thirdPlaceTitle.trim()}
              </span>
            </div>
          )}

          {/* All Knockout Boxes (R32, R16, QF, SF, FINAL, THIRD PLACE) */}
          {layout.boxes.map((box) => {
            const slot = bracket[box.round][box.index];
            const vis = resolveKnockoutSlotVisual(slot);
            const isFinalBox = box.round === 'final';
            const borderW = isFinalBox ? 2 : 1.4;
            const crestScaleFrac = Math.max(0.62, Math.min(1.42, 0.96 * logoScale));
            const allowCrestOverflow = !vis.isRectFlag && crestScaleFrac > 0.92;
            return (
              <div
                key={`${box.round}-${box.index}`}
                className={`absolute flex items-center justify-center ${
                  allowCrestOverflow ? 'overflow-visible z-30' : 'overflow-hidden z-20'
                }`}
                style={{
                  left: box.x,
                  top: box.y,
                  width: box.w,
                  height: box.h,
                  borderRadius: isFinalBox ? 3 : 2,
                  border: `${borderW}px solid ${boxBorder}`,
                  backgroundColor: vis.url
                    ? vis.isRectFlag
                      ? '#0B2248'
                      : 'rgba(9, 28, 62, 0.82)'
                    : emptyFill,
                  boxShadow: isFinalBox
                    ? '0 4px 14px rgba(4, 15, 38, 0.45)'
                    : '0 2px 6px rgba(4, 15, 38, 0.3)',
                }}
              >
                {vis.url ? (
                  vis.isRectFlag ? (
                    <img
                      src={vis.url}
                      alt={slot?.name || ''}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <img
                      src={vis.url}
                      alt={slot?.name || ''}
                      referrerPolicy="no-referrer"
                      className="object-contain pointer-events-none"
                      style={{
                        width: Math.round(box.w * crestScaleFrac),
                        height: Math.round(box.h * crestScaleFrac),
                        maxWidth: 'none',
                        maxHeight: 'none',
                        filter: 'drop-shadow(0 1px 3px rgba(4, 14, 34, 0.55))',
                      }}
                    />
                  )
                ) : slot?.name ? (
                  <span
                    dir={isFr ? 'ltr' : 'rtl'}
                    className="font-display font-bold truncate px-0.5 text-center leading-none"
                    style={{
                      fontSize: Math.max(7, Math.round(box.h * 0.4)),
                      color: textMain,
                    }}
                  >
                    {slot.name}
                  </span>
                ) : null}
              </div>
            );
          })}
              </div>
            );
          })()}
        </div>
      </div>
    );
  }

  if (config.template === 'cyan-split-matchday') {
    const visibleFixtures = config.matches.slice(0, 3);
    const n = Math.max(1, visibleFixtures.length);
    const cyanBarColor = config.accentColorOverride || '#00F0FF';
    const timeGoldColor = '#F7C600';
    const limeBadgeBg = '#E2FA1C';
    const isFr = config.lang === 'fr';
    const rawBrand = (config.brandName || config.socialHandle || '').trim();
    const activeCornerBadge = resolveCornerBrandBadge(config);
    const show433 = activeCornerBadge === '433';
    const showLkoooraOne = activeCornerBadge === 'lkooora-one';
    const hasCornerBadge = activeCornerBadge !== 'none';
    const effectiveBarBrand =
      rawBrand ||
      (showLkoooraOne ? 'LKOOORA-ONE' : show433 ? '433-SCORES' : '');
    const headerTitle = (
      config.tournamentTitle ||
      config.kickerTitle ||
      visibleFixtures[0]?.leagueName ||
      (isFr ? 'MATCHS DU JOUR' : 'مباريات اليوم')
    ).trim();
    const topLeagueLogo = config.leagueLogo || visibleFixtures[0]?.leagueLogo || '';
    const hasTopRightBadge = Boolean(topLeagueLogo || rawBrand);

    const dividerH = effectiveBarBrand ? (n >= 3 ? 6.5 : 7.5) : 4;
    const topHeaderY = isStory ? 26 : 10;
    const topHeaderH = isSquare && n >= 3 ? 26 : 30;
    const headerReserved = topHeaderY + topHeaderH + (n >= 3 ? 3 : 5);
    const totalDividerH = Math.max(0, n - 1) * dividerH;
    const contentAvailH = logicalH - headerReserved - totalDividerH;
    const bandH = contentAvailH / n;

    const stageW = Math.round(logicalW * 0.59);
    const flagSize = Math.round(
      Math.min(92, Math.max(54, bandH * (isSquare ? 0.305 : 0.282))) * logoScale
    );
    const vsSize = Math.round(flagSize * 0.4);
    const teamColW = Math.round(
      Math.min(132, Math.max(86, flagSize + (isSquare ? 18 : 26)))
    );
    const roundFontSize = Math.round(Math.max(12, Math.min(17, bandH * 0.055)));
    const baseTeamFontSize = Math.round(
      Math.max(11.5, Math.min(16, bandH * 0.052))
    );
    const timeFontSize = Math.round(Math.max(22, Math.min(34, bandH * 0.105)));
    const datePillW = Math.round(stageW * 0.81);
    const datePillH = Math.round(Math.max(24, Math.min(34, bandH * 0.106)));
    const dateFontSize = Math.round(Math.max(11.5, Math.min(15, bandH * 0.048)));
    const venueFontSize = Math.round(Math.max(9.5, Math.min(12.5, bandH * 0.039)));
    const topBadgeSize = isSquare ? 32 : 35;

    const renderTeamCrestCircle = (
      customLogo: string | undefined,
      flag: typeof visibleFixtures[number]['homeFlag']
    ) => {
      const proxied = customLogo ? ensureProxiedUrl(customLogo) : '';
      const isCircularFlag = Boolean(customLogo && isCircularFlagUrl(customLogo));
      return (
        <div
          className="rounded-full shrink-0 flex items-center justify-center overflow-hidden"
          style={{
            width: flagSize,
            height: flagSize,
            backgroundColor: '#FFFFFF',
            border: '2px solid rgba(110, 224, 255, 0.72)',
            boxShadow: '0 6px 18px rgba(0, 0, 0, 0.55)',
            padding: proxied && !isCircularFlag ? Math.round(flagSize * 0.085) : 0,
          }}
        >
          {proxied && !isCircularFlag ? (
            <img
              src={proxied}
              alt=""
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          ) : (
            <TeamFlagSvg
              flag={flag}
              customUrl={proxied || undefined}
              className="w-full h-full"
            />
          )}
        </div>
      );
    };

    const getDynamicTeamFont = (name: string) => {
      const len = name.trim().length;
      if (len > 18) return Math.max(10.5, baseTeamFontSize - 3.5);
      if (len > 13) return Math.max(11.5, baseTeamFontSize - 2);
      return baseTeamFontSize;
    };

    return (
      <div
        ref={containerRef}
        dir="ltr"
        className={`relative w-full overflow-hidden select-none ${className}`}
        style={{
          aspectRatio: cssAspectRatio,
          backgroundColor: palette.bgBase,
        }}
      >
        <div
          style={{
            width: logicalW,
            height: logicalH,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            background: palette.bgGradient,
            filter: toneFilter,
          }}
          className="relative overflow-hidden"
        >
          {isTransparent && (
            <TransparentCheckerboardSvg
              width={logicalW}
              height={logicalH}
              isLight={palette.isLight}
            />
          )}

          {/* Subtle Diagonal Broadcast Stripe Texture */}
          {!isTransparent && (
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(-40deg, rgba(130, 185, 255, 0.055) 0px, rgba(130, 185, 255, 0.055) 1.5px, transparent 1.5px, transparent 5.5px)',
              }}
            />
          )}

          {shouldShowBackdrop && palette.backdropImage && (
            <img
              src={palette.backdropImage}
              alt=""
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover pointer-events-none"
              style={{ opacity: palette.backdropOpacity }}
            />
          )}

          {/* Top Plum-Purple Tournament Ribbon + Corner Badge */}
          <header
            className="absolute left-0 right-0 z-30 flex items-center justify-center pointer-events-none"
            style={{ top: topHeaderY, height: topHeaderH }}
          >
            <div
              className="flex items-center justify-center px-5"
              style={{
                position: 'absolute',
                left: hasCornerBadge ? 58 : 34,
                right: hasTopRightBadge ? 62 : 34,
                height: topHeaderH,
                borderRadius: 4,
                background:
                  'linear-gradient(90deg, rgba(28, 4, 38, 0.06) 0%, rgba(74, 10, 80, 0.9) 28%, rgba(96, 14, 102, 0.96) 86%, rgba(84, 12, 92, 0.88) 100%)',
                boxShadow: '0 4px 16px rgba(0, 0, 0, 0.4)',
              }}
            >
              <h1
                dir="rtl"
                className="font-display font-black leading-none text-white truncate text-center w-full"
                style={{
                  fontSize:
                    headerTitle.length > 36
                      ? 14
                      : headerTitle.length > 26
                      ? 15.5
                      : 17.5,
                  textShadow: '0 2px 6px rgba(0,0,0,0.45)',
                }}
              >
                {headerTitle}
              </h1>
            </div>

            {topLeagueLogo ? (
              <div
                className="absolute flex items-center justify-center rounded-full overflow-hidden"
                style={{
                  right: 14,
                  top: (topHeaderH - topBadgeSize) / 2,
                  width: topBadgeSize,
                  height: topBadgeSize,
                  backgroundColor: 'rgba(255,255,255,0.95)',
                  border: `1.5px solid ${cyanBarColor}`,
                  boxShadow: '0 3px 12px rgba(0,0,0,0.55)',
                  padding: 3,
                }}
              >
                <img
                  src={ensureProxiedUrl(topLeagueLogo)}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              </div>
            ) : rawBrand ? (
              <div
                className="absolute flex items-center justify-center rounded-full"
                style={{
                  right: 14,
                  top: (topHeaderH - topBadgeSize) / 2,
                  width: topBadgeSize,
                  height: topBadgeSize,
                  backgroundColor: limeBadgeBg,
                  boxShadow: '0 3px 12px rgba(0,0,0,0.55)',
                }}
              >
                <span
                  className="font-display font-black italic text-center leading-tight px-1 truncate max-w-full"
                  style={{
                    fontSize: rawBrand.length > 6 ? 7.5 : 9.5,
                    color: '#07090C',
                  }}
                >
                  {rawBrand.slice(0, 10).toUpperCase()}
                </span>
              </div>
            ) : null}
          </header>

          {/* Stacked Split Match Sections */}
          {visibleFixtures.map((match, matchIdx) => {
            const isFirst = matchIdx === 0;
            const isLast = matchIdx === visibleFixtures.length - 1;
            const panelTopY = isFirst
              ? 0
              : headerReserved + matchIdx * bandH + (matchIdx - 1) * dividerH + dividerH;
            const contentTopY = isFirst ? headerReserved : panelTopY;
            const panelBottomY = isLast
              ? logicalH
              : headerReserved + (matchIdx + 1) * bandH + matchIdx * dividerH;
            const panelTotalH = panelBottomY - panelTopY;
            const contentH = panelBottomY - contentTopY;

            const portraitUrl =
              match.awayPlayerUrl ||
              match.homePlayerUrl ||
              (match.portraitSource === 'custom' && match.customPortraitUrl
                ? match.customPortraitUrl
                : '');
            const hasPortrait = Boolean(portraitUrl);
            const playerW = Math.round(
              Math.min(logicalW * 0.48, Math.max(165, bandH * 0.92))
            );
            const playerH = Math.round(
              Math.min(panelTotalH * 1.02, bandH * 1.08)
            );
            const pTransform = match.homePlayerTransform;
            const pScale =
              (config.purplePlayerScale ?? 1) * (pTransform?.scale ?? 1);
            const pTx = pTransform?.x ?? 0;
            const pTy = pTransform?.y ?? 0;
            const pFlipX = Boolean(pTransform?.flipX);

            const hasScore =
              typeof match.homeScore === 'number' &&
              typeof match.awayScore === 'number';
            const roundLabel = toLatinDigits(
              (
                match.roundLabel ||
                (isFirst ? config.roundHeading : '') ||
                (isFr ? `Journée ${matchIdx + 1}` : `الجولة ${matchIdx + 1}`)
              ).trim()
            );
            const dateLabel = toLatinDigits(
              (
                match.matchDate ||
                config.dateHeading ||
                (isFr ? "Aujourd'hui" : 'اليوم')
              ).trim()
            );
            const venueLabel = toLatinDigits(
              formatVenueArabic(match.venue, config.lang).trim()
            );
            const centerTimeText = hasScore
              ? toLatinDigits(`${match.awayScore} - ${match.homeScore}`)
              : toLatinDigits((match.kickoffTime || '16:00').trim());

            return (
              <React.Fragment key={match.id}>
                <section
                  className="absolute left-0 right-0 overflow-hidden"
                  style={{
                    top: panelTopY,
                    height: panelTotalH,
                    zIndex: 10 + matchIdx,
                  }}
                >
                  {/* Player Cutout (kept empty when no player image is set; moves left when content is aligned right) */}
                  {hasPortrait && portraitUrl && (
                    <div
                      className={`absolute bottom-0 pointer-events-none overflow-hidden ${
                        config.contentAlign === 'right' ? 'left-0' : 'right-0'
                      }`}
                      style={{
                        width: Math.round(logicalW * 0.56),
                        height: panelTotalH,
                        zIndex: 5,
                      }}
                    >
                      <img
                        src={portraitUrl}
                        alt=""
                        referrerPolicy="no-referrer"
                        className={`absolute bottom-0 pointer-events-none object-contain object-bottom drop-shadow-[0_10px_22px_rgba(0,0,0,0.7)] ${
                          config.contentAlign === 'right' ? 'left-0' : 'right-0'
                        }`}
                        style={{
                          width: playerW,
                          height: playerH,
                          transformOrigin: 'bottom center',
                          transform: `translate(${pTx}px, ${-pTy}px) scale(${pFlipX ? -pScale : pScale}, ${pScale})`,
                        }}
                      />
                    </div>
                  )}

                  {/* Per-Player TV Channel Logo + Commentator Badge underneath each player (optional) */}
                  {(() => {
                    const rowBroadcaster = isChannelBadgeEnabled(config)
                      ? (match.broadcaster || '').trim()
                      : '';
                    const rowCommentator = isCommentatorBadgeEnabled(config)
                      ? (match.commentatorName || '').trim()
                      : '';
                    if (!rowBroadcaster && !rowCommentator) return null;
                    const badgeMaxW = Math.min(184, Math.max(132, playerW - 14));
                    const rawCenterX =
                      config.contentAlign === 'right'
                        ? playerW / 2
                        : logicalW - playerW / 2;
                    const badgeCenterX = Math.max(
                      badgeMaxW / 2 + 8,
                      Math.min(logicalW - badgeMaxW / 2 - 8, rawCenterX)
                    );
                    const badgeBottom =
                      isLast && effectiveBarBrand
                        ? 20
                        : isLast
                        ? isStory
                          ? 12
                          : 7
                        : 6;
                    return (
                      <PerPlayerBroadcastBadge
                        broadcaster={rowBroadcaster}
                        channelNumber={rowBroadcaster ? match.channelNumber : ''}
                        commentatorName={rowCommentator}
                        centerX={badgeCenterX}
                        bottom={badgeBottom}
                        maxWidth={badgeMaxW}
                        compact={n >= 3 || isSquare}
                        zIndex={25}
                      />
                    );
                  })()}

                  {/* Matchup Column (Left by default, or Center / Right when selected) */}
                  <div
                    className="absolute z-20 flex flex-col items-center justify-center"
                    style={{
                      left: resolveSplitContentLeft(config.contentAlign, logicalW, stageW, 0),
                      top: contentTopY - panelTopY,
                      width: stageW,
                      height: contentH - (isLast && effectiveBarBrand ? 16 : 0),
                      paddingLeft:
                        config.contentAlign === 'center'
                          ? 7
                          : config.contentAlign === 'right'
                          ? 4
                          : 10,
                      paddingRight:
                        config.contentAlign === 'center'
                          ? 7
                          : config.contentAlign === 'right'
                          ? 10
                          : 4,
                      gap: n >= 3 ? 3 : isSquare ? 5 : 7,
                    }}
                  >
                    {/* Round Heading */}
                    {roundLabel && (
                      <div
                        dir="rtl"
                        className="font-display font-black leading-none text-white text-center truncate max-w-full"
                        style={{
                          fontSize: roundFontSize,
                          textShadow: '0 2px 8px rgba(0,0,0,0.55)',
                        }}
                      >
                        {roundLabel}
                      </div>
                    )}

                    {/* Two White-Circled Crests + Center Watermark Medallion */}
                    <div
                      className="flex items-center justify-center w-full"
                      style={{ gap: isSquare ? 8 : 11 }}
                    >
                      {/* Left Crest = Away Team (matches Arabic RTL reading order) */}
                      {config.showFlags &&
                        renderTeamCrestCircle(
                          match.awayCustomLogo,
                          match.awayFlag
                        )}

                      {/* Center Dark Translucent Watermark / VS Circle */}
                      <div
                        className="rounded-full shrink-0 flex flex-col items-center justify-center relative overflow-hidden"
                        style={{
                          width: vsSize,
                          height: vsSize,
                          backgroundColor:
                            show433 && !rawBrand
                              ? 'rgba(54, 86, 56, 0.72)'
                              : showLkoooraOne && !rawBrand
                              ? 'rgba(8, 12, 18, 0.84)'
                              : 'rgba(18, 46, 52, 0.72)',
                          border: '1px solid rgba(0, 240, 255, 0.18)',
                        }}
                      >
                        {showLkoooraOne && !rawBrand ? (
                          <img
                            src={LKOOORA_ONE_BADGE_URL}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="absolute max-w-none pointer-events-none opacity-75"
                            style={{
                              width: `${LKOOORA_ONE_BADGE_CROP.widthPct}%`,
                              height: `${LKOOORA_ONE_BADGE_CROP.heightPct}%`,
                              left: `${LKOOORA_ONE_BADGE_CROP.leftPct}%`,
                              top: `${LKOOORA_ONE_BADGE_CROP.topPct}%`,
                            }}
                          />
                        ) : show433 && !rawBrand ? (
                          <>
                            <span
                              className="font-display font-black italic leading-none tracking-tighter"
                              style={{
                                fontSize: Math.max(8, Math.round(vsSize * 0.31)),
                                color: 'rgba(8, 14, 16, 0.88)',
                              }}
                            >
                              433
                            </span>
                            <span
                              className="font-display font-black uppercase leading-none"
                              style={{
                                fontSize: Math.max(4, Math.round(vsSize * 0.13)),
                                color: 'rgba(8, 14, 16, 0.82)',
                              }}
                            >
                              SCORES
                            </span>
                          </>
                        ) : (
                          <span
                            className="font-display font-black italic text-center leading-none truncate px-1"
                            style={{
                              fontSize: rawBrand
                                ? Math.max(6.5, Math.round(vsSize * 0.22))
                                : Math.max(9, Math.round(vsSize * 0.34)),
                              color: rawBrand
                                ? 'rgba(14, 18, 22, 0.75)'
                                : 'rgba(195, 244, 255, 0.65)',
                            }}
                          >
                            {rawBrand ? rawBrand.slice(0, 6).toUpperCase() : 'VS'}
                          </span>
                        )}
                      </div>

                      {/* Right Crest = Home Team */}
                      {config.showFlags &&
                        renderTeamCrestCircle(
                          match.homeCustomLogo,
                          match.homeFlag
                        )}
                    </div>

                    {/* Team Names Directly Under Each Circle */}
                    <div
                      className="flex items-start justify-center w-full"
                      style={{ gap: isSquare ? 14 : 20 }}
                    >
                      <span
                        dir="rtl"
                        className="font-display font-black leading-tight text-white text-center truncate"
                        style={{
                          width: teamColW,
                          fontSize: getDynamicTeamFont(match.awayTeam),
                          textShadow: '0 2px 8px rgba(0,0,0,0.65)',
                        }}
                      >
                        {match.awayTeam}
                      </span>
                      <span
                        dir="rtl"
                        className="font-display font-black leading-tight text-white text-center truncate"
                        style={{
                          width: teamColW,
                          fontSize: getDynamicTeamFont(match.homeTeam),
                          textShadow: '0 2px 8px rgba(0,0,0,0.65)',
                        }}
                      >
                        {match.homeTeam}
                      </span>
                    </div>

                    {/* Golden-Yellow Kickoff Time or Score */}
                    <div
                      dir="ltr"
                      className="font-display font-black font-mono-tabular leading-none text-center"
                      style={{
                        fontSize: timeFontSize,
                        color: timeGoldColor,
                        letterSpacing: '0.02em',
                        textShadow: '0 3px 12px rgba(0,0,0,0.7)',
                        marginTop: 1,
                      }}
                    >
                      {centerTimeText}
                    </div>

                    {/* Deep Plum-Purple Gradient Date Banner */}
                    {dateLabel && (
                      <div
                        className="flex items-center justify-center px-3"
                        style={{
                          width: datePillW,
                          height: datePillH,
                          borderRadius: 3,
                          background:
                            'linear-gradient(90deg, rgba(32, 4, 42, 0.32) 0%, rgba(88, 10, 88, 0.94) 50%, rgba(32, 4, 42, 0.32) 100%)',
                          borderTop: '1px solid rgba(200, 60, 210, 0.18)',
                          borderBottom: '1px solid rgba(200, 60, 210, 0.18)',
                        }}
                      >
                        <span
                          dir="rtl"
                          className="font-display font-extrabold leading-none text-white truncate text-center"
                          style={{ fontSize: dateFontSize }}
                        >
                          {dateLabel}
                        </span>
                      </div>
                    )}

                    {/* Stadium Icon + Venue Name Below Date (when available) */}
                    {venueLabel && (() => {
                      const effectiveVenueFontSize =
                        venueLabel.length > 28
                          ? Math.max(9, venueFontSize - 1.5)
                          : venueFontSize;
                      const venueIconSize = Math.round(
                        effectiveVenueFontSize * 1.45
                      );
                      return (
                        <div
                          dir={isFr ? 'ltr' : 'rtl'}
                          className="inline-flex items-center justify-center gap-1.5 max-w-full"
                          style={{
                            maxWidth: datePillW + 18,
                            marginTop: n >= 3 ? -1 : -2,
                          }}
                        >
                          <svg
                            width={venueIconSize}
                            height={venueIconSize}
                            viewBox="0 0 28 28"
                            fill="none"
                            className="shrink-0 drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]"
                          >
                            {/* Floodlight masts */}
                            <line x1="6" y1="6" x2="7.5" y2="10.5" stroke="#94A3B8" strokeWidth="1.2" strokeLinecap="round" />
                            <line x1="22" y1="6" x2="20.5" y2="10.5" stroke="#94A3B8" strokeWidth="1.2" strokeLinecap="round" />
                            <circle cx="6" cy="5.5" r="1.4" fill="#F8FAFC" />
                            <circle cx="22" cy="5.5" r="1.4" fill="#F8FAFC" />
                            <circle cx="14" cy="4.2" r="1.1" fill="#F8FAFC" />
                            {/* Stadium outer shell */}
                            <ellipse cx="14" cy="17.5" rx="11.5" ry="6.2" fill="#475569" />
                            <path d="M2.5 13.5 C2.5 18 25.5 18 25.5 13.5 L25.5 17.5 C25.5 21.5 2.5 21.5 2.5 17.5 Z" fill="#CBD5E1" />
                            {/* Upper bowl rim */}
                            <ellipse cx="14" cy="13.5" rx="11.5" ry="5.5" fill="#94A3B8" stroke="#E2E8F0" strokeWidth="1" />
                            {/* Inner dark stands */}
                            <ellipse cx="14" cy="14" rx="9" ry="3.8" fill="#1E293B" />
                            {/* Emerald green football pitch */}
                            <ellipse cx="14" cy="14.6" rx="7" ry="2.7" fill="#16A34A" />
                            <line x1="14" y1="12" x2="14" y2="17.2" stroke="#86EFAC" strokeWidth="0.7" />
                            <circle cx="14" cy="14.6" r="1.1" stroke="#86EFAC" strokeWidth="0.65" fill="none" />
                          </svg>
                          <span
                            className="font-display font-bold leading-tight truncate"
                            style={{
                              fontSize: effectiveVenueFontSize,
                              color: 'rgba(218, 240, 255, 0.94)',
                              textShadow: '0 2px 6px rgba(0,0,0,0.7)',
                            }}
                          >
                            {venueLabel}
                          </span>
                        </div>
                      );
                    })()}
                  </div>
                </section>

                {/* Slim Glowing Cyan Horizontal Divider Bar Between Halves */}
                {!isLast && (
                  <div
                    className="absolute left-0 right-0 flex items-center justify-center"
                    style={{
                      top: panelBottomY,
                      height: dividerH,
                      backgroundColor: cyanBarColor,
                      boxShadow: `0 0 10px ${cyanBarColor}70`,
                      zIndex: 35,
                    }}
                  >
                    {effectiveBarBrand && (
                      <span
                        className="font-display font-black italic uppercase tracking-wider leading-none truncate px-4"
                        style={{
                          fontSize: Math.max(5.5, dividerH - 1.5),
                          color: '#04101A',
                        }}
                      >
                        {effectiveBarBrand}
                      </span>
                    )}
                  </div>
                )}
              </React.Fragment>
            );
          })}

          {/* Bottom Centered Italic Brand Footer (when brandName/socialHandle or optional 433 is enabled) */}
          {effectiveBarBrand && (
            <div
              className="absolute left-0 right-0 flex items-center justify-center pointer-events-none"
              style={{ bottom: isStory ? 12 : 6, zIndex: 40 }}
            >
              <span
                className="font-display font-black italic uppercase tracking-wider leading-none text-white"
                style={{
                  fontSize: 11,
                  textShadow: '0 2px 8px rgba(0,0,0,0.85)',
                }}
              >
                {effectiveBarBrand}
              </span>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (config.template === 'gold-vs-matchcard') {
    const heroMatch = config.matches[0];
    const goldAccent = config.accentColorOverride || '#F5B800';
    const crimsonBg = '#530206';
    const cardNavyBg = '#030833';
    const cardBlueBorder = '#1A3CF2';
    const redTimeBg = '#ED0000';
    const limeBrandBg = '#DDF916';
    const textMain = palette.isLight ? '#090A0D' : '#FFFFFF';
    const frameInset = isStory ? 18 : isSquare ? 15 : 16;
    const isFr = config.lang === 'fr';
    const hasScore =
      heroMatch &&
      typeof heroMatch.homeScore === 'number' &&
      typeof heroMatch.awayScore === 'number';

    const rawTourney = (
      config.tournamentTitle ||
      heroMatch?.leagueName ||
      (isFr ? 'BOTOLA PRO INWI' : 'البطولة الوطنية الاحترافية إنوي')
    ).trim();
    const rawRound = (
      heroMatch?.roundLabel ||
      config.roundHeading ||
      ''
    ).trim();

    let formattedDate = toLatinDigits((config.dateHeading || '').trim());
    if (!formattedDate && heroMatch?.kickoffIso) {
      const dt = new Date(heroMatch.kickoffIso);
      if (!Number.isNaN(dt.getTime())) {
        try {
          formattedDate = toLatinDigits(
            new Intl.DateTimeFormat(isFr ? 'fr-FR' : 'ar-MA', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            }).format(dt)
          );
        } catch {
          formattedDate = '';
        }
      }
    }

    const homeDisplayName = heroMatch
      ? formatPosterTeamName(heroMatch.homeTeam) || heroMatch.homeTeam
      : isFr
      ? 'Équipe Dom.'
      : 'الفريق المستضيف';
    const awayDisplayName = heroMatch
      ? formatPosterTeamName(heroMatch.awayTeam) || heroMatch.awayTeam
      : isFr
      ? 'Équipe Ext.'
      : 'الفريق الضيف';

    const mainTimeOrScore = heroMatch
      ? hasScore
        ? `${heroMatch.homeScore} - ${heroMatch.awayScore}`
        : toLatinDigits(heroMatch.kickoffTime || '18:00')
      : '18:00';

    const venueLabel = formatVenueArabic(heroMatch?.venue, config.lang) || '';
    const brandLabel = (config.brandName || config.socialHandle || '').trim();
    const brandParts = brandLabel
      ? brandLabel.split(/[-_\s]+/).filter(Boolean)
      : [];
    const leagueLogoUrl = config.leagueLogo || heroMatch?.leagueLogo || '';

    const headerCenterY = isStory ? 126 : isSquare ? 61 : 76;
    const roundCenterY = isStory ? 212 : isSquare ? 114 : 144;
    const cardsCenterY = isStory ? 424 : isSquare ? 248 : 304;
    const dateCenterY = isStory ? 590 : isSquare ? 358 : 432;
    const pillCenterY = isStory ? 676 : isSquare ? 414 : 500;
    const venueCenterY = isStory ? 758 : isSquare ? 468 : 566;
    const footerCenterY = isStory ? 868 : isSquare ? 504 : 622;

    const cardSize = isStory ? 168 : isSquare ? 156 : 162;
    const leftCardX = isStory ? 52 : isSquare ? 56 : 54;
    const rightCardX = logicalW - leftCardX - cardSize;
    const vsSize = isStory ? 84 : isSquare ? 78 : 82;

    const whiteBarW = logicalW - (frameInset + 48) * 2;
    const whiteBarH = isStory ? 62 : isSquare ? 56 : 58;
    const redBoxW = isStory ? 116 : 108;
    const redBoxH = isStory ? 70 : isSquare ? 62 : 66;
    const sideTextW = (whiteBarW - redBoxW) / 2;

    const fitTeamFont = (name: string) => {
      const len = name.length;
      if (len >= 20) return 13.5;
      if (len >= 16) return 15;
      if (len >= 13) return 17;
      return isStory ? 20 : 18.5;
    };

    const leagueBadgeSize = Math.min(54, Math.max(32, Math.round(44 * logoScale)));

    const renderNavyCardLogo = (
      customLogo: string | undefined,
      flag: MatchItem['homeFlag']
    ) => {
      const innerClubPx = Math.min(
        cardSize - 10,
        Math.max(76, Math.round(cardSize * 0.85 * logoScale))
      );
      const innerFlagPx = Math.min(
        cardSize - 18,
        Math.max(70, Math.round(cardSize * 0.76 * logoScale))
      );

      if (customLogo && !isCircularFlagUrl(customLogo)) {
        return (
          <img
            src={ensureProxiedUrl(customLogo)}
            alt=""
            referrerPolicy="no-referrer"
            className="object-contain pointer-events-none"
            style={{
              width: innerClubPx,
              height: innerClubPx,
              filter: 'drop-shadow(0 4px 10px rgba(0, 0, 0, 0.45))',
            }}
          />
        );
      }
      return (
        <div
          className="rounded-full overflow-hidden shrink-0"
          style={{
            width: innerFlagPx,
            height: innerFlagPx,
            boxShadow: '0 4px 12px rgba(0, 0, 0, 0.5)',
          }}
        >
          <TeamFlagSvg
            flag={flag}
            customUrl={ensureProxiedUrl(customLogo)}
            className="w-full h-full"
          />
        </div>
      );
    };

    return (
      <div
        ref={containerRef}
        dir="ltr"
        className={`relative w-full overflow-hidden select-none ${className}`}
        style={{
          aspectRatio: cssAspectRatio,
          backgroundColor: palette.bgBase,
        }}
      >
        <div
          style={{
            width: logicalW,
            height: logicalH,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            background: palette.bgGradient,
            filter: toneFilter,
          }}
          className="relative overflow-hidden"
        >
          {isTransparent && (
            <TransparentCheckerboardSvg
              width={logicalW}
              height={logicalH}
              isLight={palette.isLight}
            />
          )}

          {shouldShowBackdrop && palette.backdropImage && (
            <img
              src={palette.backdropImage}
              alt=""
              referrerPolicy="no-referrer"
              className={`absolute inset-0 w-full h-full object-cover pointer-events-none ${
                isCustomBackdrop ? '' : 'scale-110'
              }`}
              style={{
                opacity: palette.backdropOpacity,
                mixBlendMode: isCustomBackdrop
                  ? 'normal'
                  : palette.isLight
                  ? 'multiply'
                  : 'screen',
              }}
            />
          )}

          {/* Subtle Watermark */}
          {config.showWatermark && config.brandName.trim() && (
            <div
              className="absolute inset-0 pointer-events-none flex items-center justify-center overflow-hidden"
              style={{ opacity: palette.isLight ? 0.03 : 0.025 }}
            >
              <div
                className="font-numeric font-extrabold tracking-widest uppercase -rotate-12 whitespace-nowrap"
                style={{ fontSize: 120, color: textMain }}
              >
                {config.brandName}
              </div>
            </div>
          )}

          {/* Crisp Golden-Yellow Outer Rounded Frame */}
          <div
            className="absolute pointer-events-none z-20"
            style={{
              top: frameInset,
              left: frameInset,
              right: frameInset,
              bottom: frameInset,
              borderRadius: 10,
              border: `2.2px solid ${goldAccent}`,
            }}
          />

          {/* Inner Aligned Content Layer (full-bleed frame stays fixed) */}
          {(() => {
            const gAlign = getInnerAlignTransform(
              config.contentAlign,
              logicalW,
              logicalH,
              0.85,
              frameInset + 4
            );
            return (
              <div
                className="absolute inset-0 z-10"
                style={
                  gAlign.scale !== 1
                    ? {
                        transform: `translate(${gAlign.tx}px, ${gAlign.ty}px) scale(${gAlign.scale})`,
                        transformOrigin: 'top left',
                      }
                    : undefined
                }
              >

          {/* Top Header Row: Left Lime Brand Circle + Center Crimson Banner + Right League Logo */}
          <div
            className="absolute z-10 flex items-center justify-between"
            style={{
              left: frameInset + 20,
              right: frameInset + 20,
              top: headerCenterY - 24,
              height: 48,
            }}
          >
            {/* Left Brand Circle Badge */}
            <div className="w-[46px] h-[46px] flex items-center justify-center shrink-0">
              {brandLabel && (
                <div
                  className="w-[44px] h-[44px] rounded-full flex flex-col items-center justify-center px-1 overflow-hidden shadow-md"
                  style={{ backgroundColor: limeBrandBg }}
                >
                  {brandParts.length >= 2 ? (
                    <>
                      <span
                        className="font-numeric font-black italic leading-none text-black tracking-tight"
                        style={{
                          fontSize: brandParts[0].length <= 4 ? 14 : 11,
                        }}
                      >
                        {brandParts[0]}
                      </span>
                      <span
                        className="font-display font-black uppercase leading-none text-black tracking-tight mt-0.5 truncate max-w-full"
                        style={{ fontSize: 7.5 }}
                      >
                        {brandParts.slice(1).join(' ')}
                      </span>
                    </>
                  ) : (
                    <span
                      className="font-display font-black leading-none text-black text-center truncate max-w-full"
                      style={{
                        fontSize: brandLabel.length <= 4 ? 13 : 9.5,
                      }}
                    >
                      {brandLabel}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Center Deep Crimson Tournament Pill */}
            <div
              dir={/[\u0600-\u06FF]/.test(rawTourney) ? 'rtl' : 'ltr'}
              className="flex items-center justify-center px-4 shrink min-w-0 max-w-[336px]"
              style={{
                backgroundColor: crimsonBg,
                borderRadius: 10,
                minHeight: 40,
                paddingTop: 5,
                paddingBottom: 6,
              }}
            >
              <span
                className="font-display font-black text-white text-center truncate leading-tight"
                style={{
                  fontSize:
                    rawTourney.length > 30
                      ? 16
                      : rawTourney.length > 24
                      ? 18
                      : isStory
                      ? 22
                      : 20,
                }}
              >
                {rawTourney}
              </span>
            </div>

            {/* Right Competition / League Logo */}
            <div className="w-[46px] h-[46px] flex items-center justify-center shrink-0">
              {leagueLogoUrl && (
                <img
                  src={ensureProxiedUrl(leagueLogoUrl)}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="object-contain"
                  style={{
                    width: leagueBadgeSize,
                    height: leagueBadgeSize,
                  }}
                />
              )}
            </div>
          </div>

          {/* Round Subtitle */}
          {rawRound && (
            <div
              dir={/[\u0600-\u06FF]/.test(rawRound) ? 'rtl' : 'ltr'}
              className="absolute left-0 right-0 z-10 flex items-center justify-center px-8"
              style={{ top: roundCenterY - 18, height: 36 }}
            >
              <span
                className="font-display font-extrabold text-center truncate leading-none"
                style={{
                  fontSize: isStory ? 28 : isSquare ? 24 : 26,
                  color: textMain,
                }}
              >
                {rawRound}
              </span>
            </div>
          )}

          {/* Center Matchup Cards (Away on Left, Home on Right to match RTL bottom bar) + Golden Circular Lightning VS */}
          {heroMatch && (
            <>
              {/* Left Midnight Navy Crest Card (Away Team) */}
              <div
                className="absolute z-10 flex items-center justify-center overflow-hidden"
                style={{
                  left: leftCardX,
                  top: cardsCenterY - cardSize / 2,
                  width: cardSize,
                  height: cardSize,
                  borderRadius: 15,
                  backgroundColor: cardNavyBg,
                  border: `1.6px solid ${cardBlueBorder}`,
                }}
              >
                {renderNavyCardLogo(heroMatch.awayCustomLogo, heroMatch.awayFlag)}
              </div>

              {/* Center Golden Circular Lightning VS Emblem */}
              <div
                className="absolute z-10 flex items-center justify-center pointer-events-none"
                style={{
                  left: logicalW / 2 - vsSize / 2,
                  top: cardsCenterY - vsSize / 2,
                  width: vsSize,
                  height: vsSize,
                }}
              >
                <svg
                  viewBox="0 0 100 100"
                  width={vsSize}
                  height={vsSize}
                  className="overflow-visible"
                >
                  {/* Upper-Left & Lower-Right Circular Ring Arcs split cleanly by the diagonal bolt */}
                  <path
                    d="M 19.6 74.2 A 39 39 0 0 1 74.2 19.6"
                    fill="none"
                    stroke={goldAccent}
                    strokeWidth="4.2"
                    strokeLinecap="round"
                  />
                  <path
                    d="M 80.4 25.8 A 39 39 0 0 1 25.8 80.4"
                    fill="none"
                    stroke={goldAccent}
                    strokeWidth="4.2"
                    strokeLinecap="round"
                  />
                  {/* Diagonal Lightning Bolt slashing from Top-Right to Bottom-Left */}
                  <polygon
                    points="85,12 43,53 53,53 16,90 59,46 49,46"
                    fill={goldAccent}
                  />
                  {/* Bold Golden Geometric V (Upper-Left) */}
                  <text
                    x="37"
                    y="47"
                    textAnchor="middle"
                    fill={goldAccent}
                    fontFamily="'Barlow Condensed', 'Cairo', sans-serif"
                    fontWeight="900"
                    fontStyle="italic"
                    fontSize="36"
                  >
                    V
                  </text>
                  {/* Bold Golden Geometric S (Lower-Right) */}
                  <text
                    x="63"
                    y="76"
                    textAnchor="middle"
                    fill={goldAccent}
                    fontFamily="'Barlow Condensed', 'Cairo', sans-serif"
                    fontWeight="900"
                    fontStyle="italic"
                    fontSize="36"
                  >
                    S
                  </text>
                </svg>
              </div>

              {/* Right Midnight Navy Crest Card (Home Team) */}
              <div
                className="absolute z-10 flex items-center justify-center overflow-hidden"
                style={{
                  left: rightCardX,
                  top: cardsCenterY - cardSize / 2,
                  width: cardSize,
                  height: cardSize,
                  borderRadius: 15,
                  backgroundColor: cardNavyBg,
                  border: `1.6px solid ${cardBlueBorder}`,
                }}
              >
                {renderNavyCardLogo(heroMatch.homeCustomLogo, heroMatch.homeFlag)}
              </div>
            </>
          )}

          {/* Match Date Line */}
          {formattedDate && (
            <div
              dir={/[\u0600-\u06FF]/.test(formattedDate) ? 'rtl' : 'ltr'}
              className="absolute left-0 right-0 z-10 flex items-center justify-center px-8"
              style={{ top: dateCenterY - 16, height: 32 }}
            >
              <span
                className="font-display font-extrabold text-center truncate leading-none"
                style={{
                  fontSize: isStory ? 24 : isSquare ? 21 : 22,
                  color: textMain,
                }}
              >
                {formattedDate}
              </span>
            </div>
          )}

          {/* White Team-Names Capsule with Overlapping Red Center Kickoff/Score Box */}
          <div
            className="absolute z-10 flex items-center justify-center"
            style={{
              left: (logicalW - whiteBarW) / 2,
              top: pillCenterY - redBoxH / 2,
              width: whiteBarW,
              height: redBoxH,
            }}
          >
            {/* White Full-Width Capsule */}
            <div
              className="absolute inset-x-0 flex items-center justify-between bg-white"
              style={{
                top: (redBoxH - whiteBarH) / 2,
                height: whiteBarH,
                borderRadius: 15,
              }}
            >
              {/* Left Side: Away Team Name */}
              <div
                dir={/[\u0600-\u06FF]/.test(awayDisplayName) ? 'rtl' : 'ltr'}
                className="flex items-center justify-center px-2.5 overflow-hidden"
                style={{ width: sideTextW }}
              >
                <span
                  className="font-display font-black text-black text-center truncate leading-tight"
                  style={{ fontSize: fitTeamFont(awayDisplayName) }}
                >
                  {awayDisplayName}
                </span>
              </div>

              {/* Spacer under Red Center Box */}
              <div style={{ width: redBoxW }} className="shrink-0" />

              {/* Right Side: Home Team Name */}
              <div
                dir={/[\u0600-\u06FF]/.test(homeDisplayName) ? 'rtl' : 'ltr'}
                className="flex items-center justify-center px-2.5 overflow-hidden"
                style={{ width: sideTextW }}
              >
                <span
                  className="font-display font-black text-black text-center truncate leading-tight"
                  style={{ fontSize: fitTeamFont(homeDisplayName) }}
                >
                  {homeDisplayName}
                </span>
              </div>
            </div>

            {/* Center Red Kickoff / Score Box */}
            <div
              className="relative z-10 flex items-center justify-center shadow-[0_4px_14px_rgba(0,0,0,0.4)]"
              style={{
                width: redBoxW,
                height: redBoxH,
                borderRadius: 13,
                backgroundColor: redTimeBg,
              }}
            >
              <span
                dir="ltr"
                className="font-numeric font-black text-white tabular-nums leading-none tracking-tight"
                style={{
                  fontSize: hasScore
                    ? isStory
                      ? 32
                      : 29
                    : isStory
                    ? 37
                    : 34,
                }}
              >
                {mainTimeOrScore}
              </span>
            </div>
          </div>

          {/* Stadium / Venue Line */}
          {venueLabel && (
            <div
              dir={/[\u0600-\u06FF]/.test(venueLabel) ? 'rtl' : 'ltr'}
              className="absolute left-0 right-0 z-10 flex items-center justify-center px-8"
              style={{ top: venueCenterY - 14, height: 28 }}
            >
              <span
                className="font-display font-bold text-center truncate leading-none"
                style={{
                  fontSize: isStory ? 21 : isSquare ? 18 : 19,
                  color: textMain,
                }}
              >
                {venueLabel}
              </span>
            </div>
          )}

          {/* Footer Italic Brand Wordmark */}
          {brandLabel && (
            <div
              dir="ltr"
              className="absolute left-0 right-0 z-10 flex items-center justify-center px-8"
              style={{ top: footerCenterY - 14, height: 28 }}
            >
              <span
                className="font-numeric font-black italic tracking-wide text-center truncate leading-none"
                style={{
                  fontSize: isStory ? 22 : isSquare ? 19 : 20,
                  color: textMain,
                }}
              >
                {brandLabel}
              </span>
            </div>
          )}
              </div>
            );
          })()}
        </div>
      </div>
    );
  }

  if (config.template === 'neon-matchday-frame') {
    const heroMatch = config.matches[0];
    const neonAccent = config.accentColorOverride || '#B5FF00';
    const goldYellow = '#F5C400';
    const textMain = palette.isLight ? '#090A0D' : '#FFFFFF';
    const frameInset = 21;
    const hasScore =
      heroMatch &&
      typeof heroMatch.homeScore === 'number' &&
      typeof heroMatch.awayScore === 'number';

    const rawTourney = (
      config.tournamentTitle ||
      heroMatch?.leagueName ||
      (config.lang === 'fr' ? 'LIGA' : 'الدوري الإسباني')
    ).trim();
    const rawRound = (heroMatch?.roundLabel || config.roundHeading || '').trim();
    const headerBannerText =
      rawRound && !rawTourney.includes(rawRound)
        ? `${rawTourney} - ${rawRound}`
        : rawTourney;

    const rawKicker = (config.kickerTitle || '').trim();
    const dayHeading =
      !rawKicker ||
      rawKicker === 'مباريات اليوم' ||
      rawKicker === 'مباراة اليوم' ||
      rawKicker === 'Match du jour' ||
      rawKicker === 'Matchs du jour'
        ? config.lang === 'fr'
          ? 'AUJOURD’HUI'
          : 'اليوم'
        : rawKicker;

    const mainTimeOrScore = heroMatch
      ? hasScore
        ? `${heroMatch.homeScore} - ${heroMatch.awayScore}`
        : toLatinDigits(heroMatch.kickoffTime || '15:15')
      : '15:15';

    const activeTzPreset =
      config.timezoneId && config.timezoneId !== 'local'
        ? getTimezonePreset(config.timezoneId)
        : null;
    const defaultNeonTzLabel = activeTzPreset
      ? config.lang === 'fr'
        ? activeTzPreset.posterLabelFr
        : activeTzPreset.posterLabelAr
      : config.lang === 'fr'
      ? 'GMT'
      : 'غرينتش';
    const subTimeLabel = heroMatch
      ? hasScore
        ? (!isNotStartedStatusLabel(heroMatch.statusLabelAr)
            ? heroMatch.statusLabelAr
            : '') || (config.lang === 'fr' ? 'SCORE FINAL' : 'نهاية المباراة')
        : config.timezoneNote?.trim() || defaultNeonTzLabel
      : defaultNeonTzLabel;

    const venueLabel =
      formatVenueArabic(heroMatch?.venue, config.lang) ||
      (config.lang === 'fr' ? 'Stade du match' : 'اسم ملعب المباراة');

    const channelLabel = heroMatch
      ? [
          heroMatch.broadcaster?.trim() || 'beIN SPORTS',
          heroMatch.channelNumber?.trim() || '',
        ]
          .filter(Boolean)
          .join(' ')
      : 'beIN SPORTS 1';

    const brandLabel = (config.socialHandle || config.brandName || '').trim();
    const leagueLogoUrl = config.leagueLogo || heroMatch?.leagueLogo || '';

    const crestSize = Math.min(
      168,
      Math.max(82, Math.round((isSquare ? 132 : isStory ? 144 : 138) * logoScale))
    );
    const leagueSize = Math.min(
      116,
      Math.max(54, Math.round((isSquare ? 82 : isStory ? 94 : 88) * logoScale))
    );

    const renderTeamCrest = (
      customLogo: string | undefined,
      flag: MatchItem['homeFlag']
    ) => {
      if (customLogo && !isCircularFlagUrl(customLogo)) {
        return (
          <div
            className="flex items-center justify-center shrink-0"
            style={{ width: crestSize, height: crestSize }}
          >
            <img
              src={ensureProxiedUrl(customLogo)}
              alt=""
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain drop-shadow-[0_6px_14px_rgba(0,0,0,0.45)]"
            />
          </div>
        );
      }
      return (
        <div
          className="rounded-full overflow-hidden shrink-0"
          style={{
            width: Math.round(crestSize * 0.88),
            height: Math.round(crestSize * 0.88),
            boxShadow: '0 6px 16px rgba(0,0,0,0.45)',
          }}
        >
          <TeamFlagSvg
            flag={flag}
            customUrl={ensureProxiedUrl(customLogo)}
            className="w-full h-full"
          />
        </div>
      );
    };

    return (
      <div
        ref={containerRef}
        dir="ltr"
        className={`relative w-full overflow-hidden select-none ${className}`}
        style={{
          aspectRatio: cssAspectRatio,
          backgroundColor: palette.bgBase,
        }}
      >
        <div
          style={{
            width: logicalW,
            height: logicalH,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            background: palette.bgGradient,
            filter: toneFilter,
          }}
          className="relative overflow-hidden"
        >
          {isTransparent && (
            <TransparentCheckerboardSvg
              width={logicalW}
              height={logicalH}
              isLight={palette.isLight}
            />
          )}

          {shouldShowBackdrop && palette.backdropImage && (
            <img
              src={palette.backdropImage}
              alt=""
              referrerPolicy="no-referrer"
              className={`absolute inset-0 w-full h-full object-cover pointer-events-none ${
                isCustomBackdrop ? '' : 'scale-110'
              }`}
              style={{
                opacity: palette.backdropOpacity,
                mixBlendMode: isCustomBackdrop
                  ? 'normal'
                  : palette.isLight
                  ? 'multiply'
                  : 'screen',
              }}
            />
          )}

          {/* Subtle Watermark */}
          {config.showWatermark && config.brandName.trim() && (
            <div
              className="absolute inset-0 pointer-events-none flex items-center justify-center overflow-hidden"
              style={{ opacity: palette.isLight ? 0.03 : 0.025 }}
            >
              <div
                className="font-numeric font-extrabold tracking-widest uppercase -rotate-12 whitespace-nowrap"
                style={{ fontSize: 120, color: textMain }}
              >
                {config.brandName}
              </div>
            </div>
          )}

          {/* Glowing Neon Lime-Green Outer Rounded Border Frame */}
          <div
            className="absolute pointer-events-none z-20"
            style={{
              top: frameInset,
              left: frameInset,
              right: frameInset,
              bottom: frameInset,
              borderRadius: 10,
              border: `2.4px solid ${neonAccent}`,
              boxShadow: `0 0 13px ${neonAccent}B8, inset 0 0 6px ${neonAccent}44`,
            }}
          />

          {/* Main Inner Layout Inside the Neon Frame */}
          {(() => {
            const nAlign = getInnerAlignTransform(
              config.contentAlign,
              logicalW,
              logicalH,
              0.85,
              frameInset + 4
            );
            return (
              <div
                className="relative z-10 w-full h-full flex flex-col justify-between"
                style={{
                  paddingTop: frameInset + (isStory ? 64 : isSquare ? 22 : 38),
                  paddingBottom: frameInset + (isStory ? 30 : isSquare ? 14 : 22),
                  paddingLeft: frameInset + 14,
                  paddingRight: frameInset + 14,
                  ...(nAlign.scale !== 1
                    ? {
                        transform: `translate(${nAlign.tx}px, ${nAlign.ty}px) scale(${nAlign.scale})`,
                        transformOrigin: 'top left',
                      }
                    : {}),
                }}
              >
            {/* Top Header Section: Gold Yellow Banner + White "اليوم" */}
            <div className="flex flex-col items-center shrink-0">
              <div
                dir="rtl"
                className="inline-flex items-center justify-center rounded-[5px] max-w-[94%]"
                style={{
                  backgroundColor: goldYellow,
                  padding: isStory ? '8px 22px' : '6px 18px',
                }}
              >
                <h1
                  className="font-display font-black text-center leading-tight truncate"
                  style={{
                    color: '#000000',
                    fontSize: isStory ? 28 : isSquare ? 25 : 27,
                  }}
                >
                  {headerBannerText}
                </h1>
              </div>

              <div
                dir="rtl"
                className="font-display font-bold text-center leading-tight"
                style={{
                  marginTop: isStory ? 34 : isSquare ? 18 : 26,
                  fontSize: isStory ? 34 : isSquare ? 27 : 30,
                  color: textMain,
                }}
              >
                {dayHeading}
              </div>
            </div>

            {/* Center Matchup & Kickoff Time Stage */}
            {heroMatch && (
              <div className="flex-1 flex flex-col items-center justify-center w-full">
                {/* 3-Column Crest Row: Left Team · Center League Logo · Right Team */}
                <div
                  dir="ltr"
                  className="w-full grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-1"
                >
                  {/* Left Team (Home) */}
                  <div className="flex flex-col items-center justify-center min-w-0">
                    {renderTeamCrest(
                      heroMatch.homeCustomLogo,
                      heroMatch.homeFlag
                    )}
                    <span
                      dir="rtl"
                      className="font-display font-bold text-center truncate max-w-full leading-tight"
                      style={{
                        marginTop: isStory ? 18 : 13,
                        fontSize: isStory ? 24 : isSquare ? 20 : 22,
                        color: textMain,
                      }}
                    >
                      {formatPosterTeamName(heroMatch.homeTeam)}
                    </span>
                  </div>

                  {/* Center Competition Logo */}
                  <div
                    className="flex items-center justify-center shrink-0"
                    style={{
                      width: leagueSize,
                      height: leagueSize,
                      marginBottom: isStory ? 44 : 36,
                    }}
                  >
                    {leagueLogoUrl ? (
                      <img
                        src={ensureProxiedUrl(leagueLogoUrl)}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain drop-shadow-[0_4px_12px_rgba(0,0,0,0.45)]"
                      />
                    ) : (
                      <span
                        className="font-numeric font-black tracking-wider uppercase text-center leading-none"
                        style={{
                          fontSize: isStory ? 28 : 24,
                          color: goldYellow,
                        }}
                      >
                        {config.leagueBadgeText.trim() || 'VS'}
                      </span>
                    )}
                  </div>

                  {/* Right Team (Away) */}
                  <div className="flex flex-col items-center justify-center min-w-0">
                    {renderTeamCrest(
                      heroMatch.awayCustomLogo,
                      heroMatch.awayFlag
                    )}
                    <span
                      dir="rtl"
                      className="font-display font-bold text-center truncate max-w-full leading-tight"
                      style={{
                        marginTop: isStory ? 18 : 13,
                        fontSize: isStory ? 24 : isSquare ? 20 : 22,
                        color: textMain,
                      }}
                    >
                      {formatPosterTeamName(heroMatch.awayTeam)}
                    </span>
                  </div>
                </div>

                {/* Golden Kickoff Time / Score + White Timezone */}
                <div
                  className="flex flex-col items-center justify-center"
                  style={{
                    marginTop: isStory ? 34 : isSquare ? 6 : 20,
                  }}
                >
                  <div
                    dir="ltr"
                    className="font-display font-black tabular-nums leading-none tracking-wide"
                    style={{
                      fontSize: isStory ? 52 : isSquare ? 40 : 44,
                      color: goldYellow,
                    }}
                  >
                    {mainTimeOrScore}
                  </div>
                  <div
                    dir="rtl"
                    className="font-display font-bold leading-tight text-center"
                    style={{
                      marginTop: isStory ? 10 : 6,
                      fontSize: isStory ? 26 : isSquare ? 21 : 23,
                      color: textMain,
                    }}
                  >
                    {subTimeLabel}
                  </div>
                </div>
              </div>
            )}

            {/* Bottom 3-Column Broadcast Footer Inside the Frame */}
            <footer
              dir="ltr"
              className="w-full grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 shrink-0 px-1.5"
            >
              {/* Left: Sporty Italic Brand Handle */}
              <div className="min-w-0 flex items-center justify-start">
                {brandLabel && (
                  <span
                    className="font-numeric italic font-black tracking-tight truncate leading-none"
                    style={{
                      fontSize: isStory ? 18 : 16,
                      color: textMain,
                    }}
                  >
                    {brandLabel}
                  </span>
                )}
              </div>

              {/* Center: Stadium Icon + Bold Arabic Stadium Name */}
              <div
                dir="rtl"
                className="inline-flex items-center justify-center gap-1.5 min-w-0"
              >
                <svg
                  width={isStory ? 24 : 21}
                  height={isStory ? 24 : 21}
                  viewBox="0 0 28 28"
                  fill="none"
                  className="shrink-0"
                >
                  {/* Floodlight masts */}
                  <line x1="6" y1="6" x2="7.5" y2="10.5" stroke="#94A3B8" strokeWidth="1.2" strokeLinecap="round" />
                  <line x1="22" y1="6" x2="20.5" y2="10.5" stroke="#94A3B8" strokeWidth="1.2" strokeLinecap="round" />
                  <circle cx="6" cy="5.5" r="1.4" fill="#F8FAFC" />
                  <circle cx="22" cy="5.5" r="1.4" fill="#F8FAFC" />
                  <circle cx="14" cy="4.2" r="1.1" fill="#F8FAFC" />
                  {/* Stadium outer shell */}
                  <ellipse cx="14" cy="17.5" rx="11.5" ry="6.2" fill="#475569" />
                  <path d="M2.5 13.5 C2.5 18 25.5 18 25.5 13.5 L25.5 17.5 C25.5 21.5 2.5 21.5 2.5 17.5 Z" fill="#CBD5E1" />
                  {/* Upper bowl rim */}
                  <ellipse cx="14" cy="13.5" rx="11.5" ry="5.5" fill="#94A3B8" stroke="#E2E8F0" strokeWidth="1" />
                  {/* Inner dark stands */}
                  <ellipse cx="14" cy="14" rx="9" ry="3.8" fill="#1E293B" />
                  {/* Emerald green football pitch */}
                  <ellipse cx="14" cy="14.6" rx="7" ry="2.7" fill="#16A34A" />
                  <line x1="14" y1="12" x2="14" y2="17.2" stroke="#86EFAC" strokeWidth="0.7" />
                  <circle cx="14" cy="14.6" r="1.1" stroke="#86EFAC" strokeWidth="0.65" fill="none" />
                </svg>
                <span
                  className="font-display font-black leading-tight truncate"
                  style={{
                    fontSize: isStory ? 18 : 15.5,
                    color: textMain,
                    maxWidth: 195,
                  }}
                >
                  {venueLabel}
                </span>
              </div>

              {/* Right: Neon Lime-Green Broadcaster Channel */}
              <div className="min-w-0 flex items-center justify-end">
                <span
                  className="font-display font-black leading-none truncate"
                  style={{
                    fontSize: isStory ? 18 : 15.5,
                    color: neonAccent,
                  }}
                >
                  {channelLabel}
                </span>
              </div>
            </footer>
          </div>
            );
          })()}
        </div>
      </div>
    );
  }

  if (config.template === 'matchday-hero') {
    const heroMatch = config.matches[0];
    const portraitUrl = heroMatch ? getPortraitUrl(heroMatch) : '';
    const hasPortrait = Boolean(heroMatch) && Boolean(portraitUrl);
    const hasScore =
      heroMatch &&
      typeof heroMatch.homeScore === 'number' &&
      typeof heroMatch.awayScore === 'number';
    const topBarH = isStory ? 76 : 66;
    const footerBarH = isStory ? 84 : 68;
    const crestSize = Math.round((isSquare ? 92 : 98) * logoScale);
    const headerLeagueSize = Math.min(topBarH - 8, Math.round(50 * logoScale));
    const formattedVenue = formatVenueArabic(heroMatch?.venue, config.lang);
    const heroSubtitle = heroMatch
      ? hasScore
        ? (!isNotStartedStatusLabel(heroMatch.statusLabelAr)
            ? heroMatch.statusLabelAr
            : '') || heroMatch.kickoffTime
        : heroMatch.commentatorName?.trim() ||
          (!isNotStartedStatusLabel(heroMatch.statusLabelAr)
            ? heroMatch.statusLabelAr
            : '') ||
          config.timezoneNote?.trim() ||
          ''
      : '';

    return (
      <div
        ref={containerRef}
        dir="ltr"
        className={`relative w-full overflow-hidden select-none ${className}`}
        style={{
          aspectRatio: cssAspectRatio,
          backgroundColor: palette.bgBase,
        }}
      >
        <div
          style={{
            width: logicalW,
            height: logicalH,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            background: palette.bgGradient,
            filter: toneFilter,
          }}
          className="relative overflow-hidden flex flex-col justify-between"
        >
          {isTransparent && (
            <TransparentCheckerboardSvg
              width={logicalW}
              height={logicalH}
              isLight={palette.isLight}
            />
          )}
          {/* Optional Custom / Studio Backdrop if chosen by user */}
          {shouldShowBackdrop && palette.backdropImage && (
            <img
              src={palette.backdropImage}
              alt=""
              referrerPolicy="no-referrer"
              className={`absolute inset-0 w-full h-full object-cover pointer-events-none ${
                isCustomBackdrop ? '' : 'scale-115'
              }`}
              style={{
                opacity: palette.backdropOpacity,
                mixBlendMode: isCustomBackdrop
                  ? 'normal'
                  : palette.isLight
                  ? 'multiply'
                  : 'screen',
              }}
            />
          )}

          {/* Subtle Watermark */}
          {config.showWatermark && config.brandName.trim() && (
            <div
              className="absolute inset-0 pointer-events-none flex items-center justify-center overflow-hidden"
              style={{ opacity: palette.isLight ? 0.03 : 0.025 }}
            >
              <div
                className="font-numeric font-extrabold tracking-widest uppercase -rotate-12 whitespace-nowrap"
                style={{ fontSize: 120, color: palette.textPrimary }}
              >
                {config.brandName}
              </div>
            </div>
          )}

          {/* TOP THEMEABLE HEADER BAR */}
          <header
            dir="rtl"
            className="relative z-20 flex items-center justify-between gap-3 px-4 shrink-0"
            style={{
              height: topBarH,
              backgroundColor: heroBarBg,
              borderBottom: `1.5px solid ${heroBarBorder}`,
            }}
          >
            {/* Right (RTL start): Large High-Contrast League Logo */}
            <div
              className="flex items-center justify-center shrink-0"
              style={{ width: Math.max(54, headerLeagueSize), height: Math.max(54, headerLeagueSize) }}
            >
              {config.leagueLogo ? (
                <img
                  src={ensureProxiedUrl(config.leagueLogo)}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="object-contain"
                  style={{ width: headerLeagueSize, height: headerLeagueSize }}
                />
              ) : config.leagueBadgeText.trim() ? (
                <span
                  className="font-numeric font-extrabold text-xs tracking-wider"
                  style={{ color: heroBarTitleColor }}
                >
                  {config.leagueBadgeText}
                </span>
              ) : null}
            </div>

            {/* Center: Bold Tournament Title */}
            <h1
              className="flex-1 text-center font-display font-black truncate leading-tight"
              style={{
                fontSize: isStory ? 26 : 25,
                color: heroBarTitleColor,
              }}
            >
              {config.tournamentTitle}
            </h1>

            {/* Left (RTL end): Balanced spacer */}
            <div className="w-[54px] h-[54px] shrink-0" />
          </header>

          {/* MAIN MIDNIGHT NAVY STAGE */}
          {heroMatch && (() => {
            const portraitW = isStory ? 236 : 230;
            const infoW = logicalW - portraitW;
            const infoLeftX = resolveSplitContentLeft(
              config.contentAlign,
              logicalW,
              infoW,
              0
            );
            const playerOnLeft = config.contentAlign === 'right';
            return (
              <main
                dir="rtl"
                className="relative z-10 flex-1 overflow-hidden"
              >
                {/* Reserved Player Cutout Slot (empty until added; mirrors left when content is right) */}
                <div
                  className="absolute top-0 bottom-0 flex items-end justify-center overflow-hidden"
                  style={{
                    width: portraitW,
                    ...(playerOnLeft ? { left: 0 } : { right: 0 }),
                    zIndex: 5,
                  }}
                >
                  {hasPortrait &&
                    (config.portraitStyle === 'framed' ? (
                      <div
                        className="m-3 w-full h-[calc(100%-24px)] rounded-2xl overflow-hidden flex items-end justify-center"
                        style={{
                          border: `1.5px solid ${palette.flagRing}`,
                          backgroundColor: 'rgba(255,255,255,0.04)',
                        }}
                      >
                        <img
                          src={portraitUrl}
                          alt={heroMatch.commentatorName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover object-top"
                        />
                      </div>
                    ) : (
                      <img
                        src={portraitUrl}
                        alt={heroMatch.commentatorName}
                        referrerPolicy="no-referrer"
                        className="w-full h-[95%] object-contain object-bottom drop-shadow-[0_12px_22px_rgba(0,0,0,0.7)]"
                      />
                    ))}
                </div>

                {/* Matchup Column (Left by default, or Center / Right) */}
                <div
                  className="absolute top-0 bottom-0 flex flex-col items-center justify-between py-5 px-5 min-w-0"
                  style={{
                    left: infoLeftX,
                    width: infoW,
                    zIndex: 15,
                  }}
                >
                {/* Top Round Label */}
                <span
                  className="font-display font-extrabold text-center tracking-wide"
                  style={{
                    fontSize: isSquare ? 17 : 19,
                    color: palette.textPrimary,
                  }}
                >
                  {heroMatch.roundLabel || config.roundHeading}
                </span>

                {/* Middle: Large Cyan-Ringed Crests + Serif VS + Team Names */}
                <div className="flex items-center justify-center w-full gap-3">
                  {/* Home Team */}
                  <div className="flex flex-col items-center gap-2.5 min-w-0 flex-1">
                    {heroMatch.homeCustomLogo &&
                    !isCircularFlagUrl(heroMatch.homeCustomLogo) ? (
                      <div
                        className="flex items-center justify-center shrink-0"
                        style={{ width: crestSize, height: crestSize }}
                      >
                        <img
                          src={ensureProxiedUrl(heroMatch.homeCustomLogo)}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain"
                        />
                      </div>
                    ) : (
                      <div
                        className="rounded-full p-[2px] shrink-0"
                        style={{
                          width: crestSize,
                          height: crestSize,
                          backgroundColor: palette.flagRing,
                        }}
                      >
                        <div className="w-full h-full rounded-full overflow-hidden">
                          <TeamFlagSvg
                            flag={heroMatch.homeFlag}
                            customUrl={ensureProxiedUrl(heroMatch.homeCustomLogo)}
                            className="w-full h-full"
                          />
                        </div>
                      </div>
                    )}
                    <span
                      className="font-display font-extrabold text-center truncate max-w-full"
                      style={{
                        fontSize: 16,
                        color: palette.textPrimary,
                      }}
                    >
                      {formatPosterTeamName(heroMatch.homeTeam)}
                    </span>
                  </div>

                  {/* Classic Serif VS */}
                  <span
                    className="font-black tracking-wider shrink-0 -mt-7"
                    style={{
                      fontFamily: 'Georgia, "Times New Roman", serif',
                      fontSize: 25,
                      color: palette.textPrimary,
                    }}
                  >
                    VS
                  </span>

                  {/* Away Team */}
                  <div className="flex flex-col items-center gap-2.5 min-w-0 flex-1">
                    {heroMatch.awayCustomLogo &&
                    !isCircularFlagUrl(heroMatch.awayCustomLogo) ? (
                      <div
                        className="flex items-center justify-center shrink-0"
                        style={{ width: crestSize, height: crestSize }}
                      >
                        <img
                          src={ensureProxiedUrl(heroMatch.awayCustomLogo)}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain"
                        />
                      </div>
                    ) : (
                      <div
                        className="rounded-full p-[2px] shrink-0"
                        style={{
                          width: crestSize,
                          height: crestSize,
                          backgroundColor: palette.flagRing,
                        }}
                      >
                        <div className="w-full h-full rounded-full overflow-hidden">
                          <TeamFlagSvg
                            flag={heroMatch.awayFlag}
                            customUrl={ensureProxiedUrl(heroMatch.awayCustomLogo)}
                            className="w-full h-full"
                          />
                        </div>
                      </div>
                    )}
                    <span
                      className="font-display font-extrabold text-center truncate max-w-full"
                      style={{
                        fontSize: 16,
                        color: palette.textPrimary,
                      }}
                    >
                      {formatPosterTeamName(heroMatch.awayTeam)}
                    </span>
                  </div>
                </div>

                {/* Lower: Huge Golden Kickoff / Score + Bold White Subtitle */}
                <div className="flex flex-col items-center text-center gap-1 pb-1">
                  <div
                    className="font-display font-black leading-none tracking-tight"
                    style={{
                      fontSize: 44,
                      color: palette.accent,
                    }}
                    dir="ltr"
                  >
                    {hasScore
                      ? `${heroMatch.awayScore} - ${heroMatch.homeScore}`
                      : heroMatch.kickoffTime}
                  </div>
                  {heroSubtitle && (
                    <span
                      className="font-display font-extrabold"
                      style={{
                        fontSize: 18,
                        color: palette.textPrimary,
                      }}
                    >
                      {heroSubtitle}
                    </span>
                  )}
                </div>
                </div>
              </main>
            );
          })()}

          {/* BOTTOM THEMEABLE FOOTER BAR */}
          <footer
            dir="rtl"
            className="relative z-20 flex items-center justify-between gap-2.5 px-4 shrink-0"
            style={{
              height: footerBarH,
              backgroundColor: heroBarBg,
              borderTop: `1.5px solid ${heroBarBorder}`,
              color: heroBarText,
            }}
          >
            {/* Right (RTL start): Real Match Date */}
            <span className="font-display font-extrabold text-[17px] truncate shrink-0 max-w-[44%]">
              {toLatinDigits(heroMatch?.matchDate || config.dateHeading)}
            </span>

            {/* Center: Arabic Stadium / Venue if available */}
            {formattedVenue && (
              <span
                className="font-display font-bold text-[14px] truncate text-center flex-1 inline-flex items-center justify-center gap-1"
                style={{ color: heroBarText }}
              >
                <span aria-hidden="true">🏟️</span>
                <span className="truncate">{formattedVenue}</span>
              </span>
            )}

            {/* Left (RTL end): Optional Channel Logo + Commentator if enabled, else optional @socialHandle */}
            {(() => {
              const heroBroadcaster = isChannelBadgeEnabled(config)
                ? (heroMatch?.broadcaster || '').trim()
                : '';
              const heroCommentator = isCommentatorBadgeEnabled(config)
                ? (heroMatch?.commentatorName || '').trim()
                : '';
              if (heroBroadcaster || heroCommentator) {
                return (
                  <div className="flex flex-col items-center justify-center gap-0.5 shrink-0">
                    {heroBroadcaster && (
                      <BroadcastChannelLogo
                        broadcaster={heroBroadcaster}
                        channelNumber={heroMatch?.channelNumber}
                        height={19}
                      />
                    )}
                    {heroCommentator && (
                      <div
                        dir="rtl"
                        className="inline-flex items-center gap-1 leading-none max-w-[130px]"
                      >
                        <Mic
                          className="shrink-0"
                          style={{ width: 9.5, height: 9.5, color: heroBarTitleColor }}
                        />
                        <span
                          className="font-display font-extrabold truncate"
                          style={{ fontSize: 11.5, color: heroBarText }}
                        >
                          {heroCommentator}
                        </span>
                      </div>
                    )}
                  </div>
                );
              }
              if (config.socialHandle.trim()) {
                return (
                  <span
                    className="font-mono-tabular font-bold text-[12px] shrink-0"
                    style={{ color: heroBarTitleColor }}
                    dir="ltr"
                  >
                    @{config.socialHandle.trim()}
                  </span>
                );
              }
              return <span className="shrink-0" />;
            })()}
          </footer>
        </div>
      </div>
    );
  }

  if (config.template === 'weekend-schedule-gold') {
    const visibleFixtures = config.matches.slice(0, 15);
    const groups: Array<{ dateLabel: string; items: MatchItem[] }> = [];
    for (const m of visibleFixtures) {
      const label = toLatinDigits(
        (m.matchDate || config.dateHeading || (config.lang === 'fr' ? "Aujourd'hui" : 'اليوم')).trim()
      );
      const existing = groups.find((g) => g.dateLabel === label);
      if (existing) existing.items.push(m);
      else groups.push({ dateLabel: label, items: [m] });
    }

    const hasTopEmblem = Boolean(config.leagueLogo || config.brandName.trim());
    const n = visibleFixtures.length;
    const g = groups.length;
    const topPad = isStory ? 22 : 12;
    const bottomPad = isStory ? 18 : 10;
    const badgeH = hasTopEmblem ? 44 : 0;
    const footerH = 22;
    const availH = logicalH - topPad - (hasTopEmblem ? badgeH + 10 : 0) - bottomPad - footerH;
    const headerH = n > 10 ? 17 : 21;
    const rowGap = n > 11 ? 3 : n > 7 ? 5 : 8;
    const groupGap = n > 11 ? 5 : 8;
    const totalFixed =
      g * headerH + Math.max(0, g - 1) * groupGap + Math.max(0, n - g) * rowGap;
    const rawRowH = Math.floor((availH - totalFixed) / Math.max(1, n));
    const rowH = Math.max(24, Math.min(isStory ? 54 : 46, rawRowH));
    const logoSize = Math.max(14, Math.min(Math.round(rowH * 1.12), Math.round(rowH * 0.78 * logoScale)));
    const timeW = Math.round(Math.max(82, Math.min(108, rowH * 2.5)));
    const timeFont = Math.round(Math.max(14, Math.min(22, rowH * 0.56)));
    const teamFont = Math.round(Math.max(11, Math.min(15, rowH * 0.38)));

    return (
      <div
        ref={containerRef}
        dir="ltr"
        className={`relative w-full overflow-hidden select-none ${className}`}
        style={{
          aspectRatio: cssAspectRatio,
          backgroundColor: palette.bgBase,
        }}
      >
        <div
          style={{
            width: logicalW,
            height: logicalH,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            background: palette.bgGradient,
            filter: toneFilter,
          }}
          className="relative overflow-hidden"
        >
          {isTransparent ? (
            <TransparentCheckerboardSvg
              width={logicalW}
              height={logicalH}
              isLight={palette.isLight}
            />
          ) : (
            <svg
              width={logicalW}
              height={logicalH}
              viewBox={`0 0 ${logicalW} ${logicalH}`}
              className="absolute inset-0 pointer-events-none"
              style={{ opacity: palette.isLight ? 0.06 : 0.14 }}
              aria-hidden="true"
            >
              <defs>
                <pattern
                  id="hex-grid-capsule"
                  width="36"
                  height="31.18"
                  patternUnits="userSpaceOnUse"
                >
                  <polygon
                    points="18,1 35,9.5 35,22 18,30.2 1,22 1,9.5"
                    fill="none"
                    stroke={palette.isLight ? '#141210' : '#FFFFFF'}
                    strokeOpacity="0.22"
                    strokeWidth="1"
                  />
                </pattern>
              </defs>
              <rect width={logicalW} height={logicalH} fill="url(#hex-grid-capsule)" />
            </svg>
          )}

          {/* Optional Stadium / Studio / Custom Backdrop */}
          {shouldShowBackdrop && palette.backdropImage && (
            <img
              src={palette.backdropImage}
              alt=""
              referrerPolicy="no-referrer"
              className={`absolute inset-0 w-full h-full object-cover pointer-events-none ${
                isCustomBackdrop ? '' : 'scale-110'
              }`}
              style={{
                opacity: palette.backdropOpacity,
                mixBlendMode: isCustomBackdrop
                  ? 'normal'
                  : palette.isLight
                  ? 'multiply'
                  : 'screen',
              }}
            />
          )}

          {/* Subtle Watermark */}
          {config.showWatermark && (config.leagueBadgeText || config.brandName).trim() && (
            <div
              className="absolute inset-0 pointer-events-none flex items-center justify-center overflow-hidden"
              style={{ opacity: palette.isLight ? 0.03 : 0.035 }}
            >
              <div
                className="font-numeric font-extrabold tracking-widest uppercase -rotate-12 whitespace-nowrap"
                style={{ fontSize: 118, color: palette.textPrimary }}
              >
                {(config.leagueBadgeText || config.brandName).trim()}
              </div>
            </div>
          )}

          <div
            dir="rtl"
            className="relative z-10 flex flex-col justify-between h-full"
            style={(() => {
              const wAlign = getInnerAlignTransform(
                config.contentAlign,
                logicalW,
                logicalH,
                0.84,
                12
              );
              return {
                padding: `${topPad}px 20px ${bottomPad}px`,
                ...(wAlign.scale !== 1
                  ? {
                      transform: `translate(${wAlign.tx}px, ${wAlign.ty}px) scale(${wAlign.scale})`,
                      transformOrigin: 'top left',
                    }
                  : {}),
              };
            })()}
          >
            {/* Top Center Emblem Square (larger & sharper when league logo or custom brand is present) */}
            {hasTopEmblem && (
              <header className="flex items-center justify-center shrink-0" style={{ height: badgeH }}>
                {config.leagueLogo ? (
                  <img
                    src={ensureProxiedUrl(config.leagueLogo)}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 object-contain"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-xl bg-white shadow-lg flex items-center justify-center overflow-hidden border border-black/15 p-1">
                    <span className="font-numeric font-extrabold text-[11px] text-[#090A0D] truncate px-0.5">
                      {config.brandName.trim().slice(0, 4)}
                    </span>
                  </div>
                )}
              </header>
            )}

            {/* Grouped White Capsule Fixtures */}
            <main
              className="flex-1 flex flex-col justify-center"
              style={{ gap: groupGap }}
            >
              {groups.map((grp) => (
                <div
                  key={grp.dateLabel}
                  className="flex flex-col"
                  style={{ gap: rowGap }}
                >
                  <div
                    className="flex items-center justify-center text-center"
                    style={{ height: headerH }}
                  >
                    <span
                      className="font-display font-extrabold tracking-wide uppercase leading-none"
                      style={{
                        fontSize: n > 10 ? 10.5 : 12,
                        color: palette.textPrimary,
                      }}
                    >
                      {grp.dateLabel}
                    </span>
                  </div>

                  {grp.items.map((match) => {
                    const hasScore =
                      typeof match.homeScore === 'number' &&
                      typeof match.awayScore === 'number';
                    return (
                      <div
                        key={match.id}
                        className="relative flex items-center justify-between w-full bg-white shadow-[0_2px_6px_rgba(0,0,0,0.32)]"
                        style={{
                          height: rowH,
                          borderRadius: rowH / 2,
                          paddingLeft: 8,
                          paddingRight: 8,
                          border: '1px solid rgba(15, 23, 42, 0.14)',
                        }}
                      >
                        {/* Home Team (Right in RTL) */}
                        <div className="flex-1 flex items-center gap-2 min-w-0">
                          {config.showFlags && (
                            <div
                              className={`shrink-0 flex items-center justify-center ${
                                !match.homeCustomLogo ||
                                isCircularFlagUrl(match.homeCustomLogo)
                                  ? 'rounded-full overflow-hidden'
                                  : ''
                              }`}
                              style={{
                                width: logoSize,
                                height: logoSize,
                              }}
                            >
                              <TeamFlagSvg
                                flag={match.homeFlag}
                                customUrl={ensureProxiedUrl(match.homeCustomLogo)}
                                className="w-full h-full"
                              />
                            </div>
                          )}
                          <span
                            className="flex-1 text-center font-display font-extrabold text-[#090A0D] truncate leading-none px-1"
                            style={{ fontSize: teamFont }}
                          >
                            {formatPosterTeamName(match.homeTeam)}
                          </span>
                        </div>

                        {/* Center Golden Oval Kickoff / Score Core */}
                        <div
                          className="h-full shrink-0 flex items-center justify-center shadow-inner"
                          style={{
                            width: timeW,
                            borderRadius: rowH / 2,
                            background: `linear-gradient(180deg, ${palette.accent} 0%, #EAB308 100%)`,
                          }}
                        >
                          <span
                            className="font-numeric font-extrabold leading-none tracking-tight"
                            style={{
                              fontSize: timeFont,
                              color: palette.accentTextOnFill,
                            }}
                            dir="ltr"
                          >
                            {hasScore
                              ? `${match.awayScore} - ${match.homeScore}`
                              : match.kickoffTime}
                          </span>
                        </div>

                        {/* Away Team (Left in RTL) */}
                        <div className="flex-1 flex items-center gap-2 min-w-0">
                          <span
                            className="flex-1 text-center font-display font-extrabold text-[#090A0D] truncate leading-none px-1"
                            style={{ fontSize: teamFont }}
                          >
                            {formatPosterTeamName(match.awayTeam)}
                          </span>
                          {config.showFlags && (
                            <div
                              className={`shrink-0 flex items-center justify-center ${
                                !match.awayCustomLogo ||
                                isCircularFlagUrl(match.awayCustomLogo)
                                  ? 'rounded-full overflow-hidden'
                                  : ''
                              }`}
                              style={{
                                width: logoSize,
                                height: logoSize,
                              }}
                            >
                              <TeamFlagSvg
                                flag={match.awayFlag}
                                customUrl={ensureProxiedUrl(match.awayCustomLogo)}
                                className="w-full h-full"
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </main>

            {/* Centered Golden Footer */}
            <footer
              className="flex items-center justify-center shrink-0"
              style={{ height: footerH }}
            >
              <span
                className="font-numeric font-extrabold tracking-wider leading-none"
                style={{ fontSize: 13, color: palette.accent }}
                dir="ltr"
              >
                {[
                  config.socialHandle.trim() ? `@${config.socialHandle.trim()}` : '',
                  config.timezoneNote.trim(),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </footer>
          </div>
        </div>
      </div>
    );
  }

  if (config.template === 'emerald-dual-time') {
    const visibleFixtures = config.matches.slice(0, 4);
    const n = Math.max(1, visibleFixtures.length);
    const topPad = isStory ? 44 : isSquare ? 22 : 28;
    const bottomPad = isStory ? 34 : isSquare ? 20 : 24;
    const maxBannerW = Math.round(logicalW * 0.88);
    const bannerFontSize = isSquare ? 18 : 19.5;
    const bannerPadX = 14;
    const bannerPadY = isSquare ? 5 : 6;
    const bannerH = Math.round(bannerFontSize + bannerPadY * 2);
    const dateTopGap = isSquare ? 8 : 10;
    const dateLineH = 24;
    const cardsTopGap = isSquare ? 14 : 18;
    const cardW = Math.round(logicalW * 0.78);
    const cardGap = n >= 4 ? 12 : n === 3 ? 16 : isStory ? 28 : isSquare ? 22 : 26;
    const availCardsH =
      logicalH - topPad - bannerH - dateTopGap - dateLineH - cardsTopGap - bottomPad;
    const idealCardH = isStory ? 196 : isSquare ? 152 : 178;
    const cardH = Math.max(
      88,
      Math.min(idealCardH, Math.floor((availCardsH - (n - 1) * cardGap) / n))
    );
    const cardRadius = cardH < 120 ? 14 : 18;
    const flagH = Math.round(Math.min(76, cardH * 0.53) * logoScale);
    const flagW = Math.round(flagH * 1.5);
    const crestSize = Math.round(Math.min(78, cardH * 0.56) * logoScale);
    const teamNameGap = Math.max(4, Math.round(cardH * 0.048));
    const teamFontSize = Math.round(Math.max(13, Math.min(20, cardH * 0.13)));
    const teamColW = Math.max(flagW + 8, 128);
    const timeFontSize = Math.round(Math.max(18, Math.min(28, cardH * 0.185)));
    const tzLabelFontSize = Math.round(Math.max(9.5, Math.min(13, cardH * 0.085)));
    const scoreFontSize = Math.round(Math.max(22, Math.min(34, cardH * 0.22)));

    const headerTitle = toLatinDigits(
      buildDualCardHeaderTitle(config.tournamentTitle || config.kickerTitle, config.roundHeading)
    );
    const headerDate = toLatinDigits(
      (
        config.dateHeading ||
        visibleFixtures[0]?.matchDate ||
        (config.lang === 'fr' ? "Aujourd'hui" : 'اليوم')
      ).trim()
    );
    const gmtLabel = config.lang === 'fr' ? 'GMT' : 'غرينتش';
    const makkahLabel = config.lang === 'fr' ? 'La Mecque' : 'مكة';

    return (
      <div
        ref={containerRef}
        dir="ltr"
        className={`relative w-full overflow-hidden select-none ${className}`}
        style={{
          aspectRatio: cssAspectRatio,
          backgroundColor: palette.bgBase,
        }}
      >
        <div
          style={{
            width: logicalW,
            height: logicalH,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            background: palette.bgGradient,
            filter: toneFilter,
          }}
          className="relative overflow-hidden"
        >
          {isTransparent && (
            <TransparentCheckerboardSvg
              width={logicalW}
              height={logicalH}
              isLight={palette.isLight}
            />
          )}

          {shouldShowBackdrop && palette.backdropImage && (
            <img
              src={palette.backdropImage}
              alt=""
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover pointer-events-none"
              style={{ opacity: palette.backdropOpacity }}
            />
          )}

          <div
            dir="ltr"
            className="relative z-10 flex flex-col items-center h-full"
            style={(() => {
              const dualShift = resolveCenteredBlockShiftX(
                config.contentAlign,
                Math.max(0, Math.round((logicalW - cardW) / 2) - 14)
              );
              return {
                paddingTop: topPad,
                paddingBottom: bottomPad,
                ...(dualShift ? { transform: `translateX(${dualShift}px)` } : {}),
              };
            })()}
          >
            {/* Top Golden-Yellow Auto-Fit Title Bar */}
            <header
              className="shrink-0 inline-flex items-center justify-center"
              style={{
                width: 'fit-content',
                maxWidth: maxBannerW,
                height: bannerH,
                paddingLeft: bannerPadX,
                paddingRight: bannerPadX,
                borderRadius: 7,
                backgroundColor: palette.accent,
              }}
            >
              <h1
                dir="rtl"
                className="font-display font-black leading-none truncate text-center"
                style={{
                  fontSize: bannerFontSize,
                  color: palette.accentTextOnFill,
                }}
              >
                {headerTitle}
              </h1>
            </header>

            {/* Centered Crisp White Date Line */}
            <div
              className="shrink-0 flex items-center justify-center px-4"
              style={{
                marginTop: dateTopGap,
                marginBottom: cardsTopGap,
                height: dateLineH,
              }}
            >
              <span
                dir="rtl"
                className="font-display font-extrabold leading-none text-center truncate"
                style={{
                  fontSize: isSquare ? 15.5 : 17,
                  color: palette.textPrimary,
                }}
              >
                {headerDate}
              </span>
            </div>

            {/* Stacked Deep-Emerald Match Cards */}
            <main
              className="flex flex-col items-center justify-start w-full"
              style={{ gap: cardGap }}
            >
              {visibleFixtures.map((match) => {
                const hasScore =
                  typeof match.homeScore === 'number' &&
                  typeof match.awayScore === 'number';
                const dualTimes = computeSelectedAndMakkahTimes(
                  match,
                  config.timezoneId,
                  'gmt',
                  config.lang === 'fr',
                  true
                );
                const homeVisual = resolveDualCardTeamVisual(
                  match.homeFlag,
                  match.homeCustomLogo
                );
                const awayVisual = resolveDualCardTeamVisual(
                  match.awayFlag,
                  match.awayCustomLogo
                );

                return (
                  <section
                    key={match.id}
                    className="shrink-0 flex items-center justify-between px-4"
                    style={{
                      width: cardW,
                      height: cardH,
                      borderRadius: cardRadius,
                      backgroundColor: palette.cardBg,
                      border: `2px solid ${palette.cardBorder}`,
                    }}
                  >
                    {/* Left Team (Home) */}
                    <div
                      className="shrink-0 flex flex-col items-center justify-center"
                      style={{ width: teamColW, gap: teamNameGap }}
                    >
                      {config.showFlags &&
                        (homeVisual.url && homeVisual.isRectFlag ? (
                          <div
                            className="shrink-0 overflow-hidden"
                            style={{
                              width: flagW,
                              height: flagH,
                              border: `1px solid ${palette.flagRing}`,
                            }}
                          >
                            <img
                              src={ensureProxiedUrl(homeVisual.url)}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </div>
                        ) : homeVisual.url ? (
                          <div
                            className="shrink-0 flex items-center justify-center"
                            style={{ width: crestSize, height: crestSize }}
                          >
                            <img
                              src={ensureProxiedUrl(homeVisual.url)}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-contain"
                            />
                          </div>
                        ) : (
                          <div
                            className="shrink-0 overflow-hidden"
                            style={{
                              width: flagW,
                              height: flagH,
                              border: `1px solid ${palette.flagRing}`,
                            }}
                          >
                            <TeamFlagSvg
                              flag={match.homeFlag}
                              className="w-full h-full"
                            />
                          </div>
                        ))}
                      <span
                        dir="rtl"
                        className="font-display font-bold leading-tight text-center truncate max-w-full"
                        style={{
                          fontSize: teamFontSize,
                          color: palette.textPrimary,
                        }}
                      >
                        {formatPosterTeamName(match.homeTeam)}
                      </span>
                    </div>

                    {/* Center Dual Timezone Stack (GMT + Makkah) OR Score */}
                    <div className="flex-1 min-w-0 flex flex-col items-center justify-center text-center leading-none">
                      {hasScore ? (
                        <>
                          <span
                            dir="ltr"
                            className="font-numeric font-black tabular-nums leading-none whitespace-nowrap"
                            style={{
                              fontSize: scoreFontSize,
                              color: palette.accent,
                            }}
                          >
                            {`${match.homeScore} - ${match.awayScore}`}
                          </span>
                          {match.statusLabelAr && (
                            <span
                              dir="rtl"
                              className="font-display font-bold mt-1.5 leading-tight truncate max-w-full"
                              style={{
                                fontSize: tzLabelFontSize,
                                color: palette.textPrimary,
                              }}
                            >
                              {match.statusLabelAr}
                            </span>
                          )}
                        </>
                      ) : (
                        <>
                          <span
                            dir="ltr"
                            className="font-numeric font-black tabular-nums leading-none whitespace-nowrap"
                            style={{
                              fontSize: timeFontSize,
                              color: palette.accent,
                            }}
                          >
                            {dualTimes.primaryTime}
                          </span>
                          <span
                            dir="rtl"
                            className="font-display font-bold leading-tight mt-0.5"
                            style={{
                              fontSize: tzLabelFontSize,
                              color: palette.textPrimary,
                            }}
                          >
                            {dualTimes.primaryLabel}
                          </span>
                          <span
                            dir="ltr"
                            className="font-numeric font-black tabular-nums leading-none whitespace-nowrap"
                            style={{
                              marginTop: Math.max(4, Math.round(cardH * 0.045)),
                              fontSize: timeFontSize,
                              color: palette.accent,
                            }}
                          >
                            {dualTimes.makkahTime}
                          </span>
                          <span
                            dir="rtl"
                            className="font-display font-bold leading-tight mt-0.5"
                            style={{
                              fontSize: tzLabelFontSize,
                              color: palette.textPrimary,
                            }}
                          >
                            {dualTimes.makkahLabel}
                          </span>
                        </>
                      )}
                    </div>

                    {/* Right Team (Away) */}
                    <div
                      className="shrink-0 flex flex-col items-center justify-center"
                      style={{ width: teamColW, gap: teamNameGap }}
                    >
                      {config.showFlags &&
                        (awayVisual.url && awayVisual.isRectFlag ? (
                          <div
                            className="shrink-0 overflow-hidden"
                            style={{
                              width: flagW,
                              height: flagH,
                              border: `1px solid ${palette.flagRing}`,
                            }}
                          >
                            <img
                              src={ensureProxiedUrl(awayVisual.url)}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </div>
                        ) : awayVisual.url ? (
                          <div
                            className="shrink-0 flex items-center justify-center"
                            style={{ width: crestSize, height: crestSize }}
                          >
                            <img
                              src={ensureProxiedUrl(awayVisual.url)}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-contain"
                            />
                          </div>
                        ) : (
                          <div
                            className="shrink-0 overflow-hidden"
                            style={{
                              width: flagW,
                              height: flagH,
                              border: `1px solid ${palette.flagRing}`,
                            }}
                          >
                            <TeamFlagSvg
                              flag={match.awayFlag}
                              className="w-full h-full"
                            />
                          </div>
                        ))}
                      <span
                        dir="rtl"
                        className="font-display font-bold leading-tight text-center truncate max-w-full"
                        style={{
                          fontSize: teamFontSize,
                          color: palette.textPrimary,
                        }}
                      >
                        {formatPosterTeamName(match.awayTeam)}
                      </span>
                    </div>
                  </section>
                );
              })}
            </main>
          </div>
        </div>
      </div>
    );
  }

  if (config.template === 'expected-lineup') {
    const lineup = resolveExpectedLineup(config);
    const fontDef = getLineupFontDef(lineup.fontFamily);
    const pitchTheme =
      LINEUP_PITCH_THEMES[lineup.pitchTheme] || LINEUP_PITCH_THEMES['emerald-classic'];
    const accentColor = config.accentColorOverride || pitchTheme.accent;
    const isFrLang = config.lang === 'fr';
    const textDir = isFrLang ? 'ltr' : 'rtl';

    const topPad = isStory ? 34 : isSquare ? 14 : 20;
    const bottomPad = isStory ? 24 : isSquare ? 12 : 16;
    const sidePad = isSquare ? 16 : 20;
    const headerH = isStory ? 110 : isSquare ? 76 : 90;
    const headerGap = isSquare ? 8 : 11;
    const hasCoachLine = lineup.showCoach && Boolean(lineup.coachName.trim());
    const hasHandle = Boolean(config.socialHandle.trim());
    const footerH = hasCoachLine || hasHandle ? (isSquare ? 30 : 36) : 6;
    const pitchW = logicalW - sidePad * 2;
    const pitchH = logicalH - topPad - headerH - headerGap - footerH - bottomPad;
    const avatarSize = isStory ? 62 : isSquare ? 42 : 52;
    const nameFontSize = isStory ? 12.5 : isSquare ? 10 : 11;
    const nameMaxW = isSquare ? 90 : 104;
    const crestSize = Math.round((isSquare ? 48 : 58) * logoScale);

    const metaParts = [
      lineup.subHeadline.trim(),
      lineup.opponentName?.trim()
        ? `${isFrLang ? 'vs' : 'ضد'} ${lineup.opponentName.trim()}`
        : '',
      lineup.matchMeta?.trim() || '',
    ].filter(Boolean);
    const metaLine = toLatinDigits(metaParts.join(' · '));

    const outerBgStyle = isTransparent
      ? 'transparent'
      : isDefaultColor
      ? `linear-gradient(180deg, ${pitchTheme.outerBgTop} 0%, ${pitchTheme.outerBgMid} 52%, ${pitchTheme.outerBgBottom} 100%)`
      : palette.bgGradient;

    const jerseyTextColor = (hex: string) => (isHexLight(hex) ? '#090A0D' : '#FFFFFF');

    return (
      <div
        ref={containerRef}
        dir="ltr"
        className={`relative w-full overflow-hidden select-none ${className}`}
        style={{
          aspectRatio: cssAspectRatio,
          backgroundColor: isTransparent
            ? 'transparent'
            : isDefaultColor
            ? pitchTheme.outerBgTop
            : palette.bgBase,
        }}
      >
        <div
          style={{
            width: logicalW,
            height: logicalH,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            background: outerBgStyle,
            filter: toneFilter,
            fontFamily: fontDef.cssFamily,
          }}
          className="relative overflow-hidden"
        >
          {isTransparent && (
            <TransparentCheckerboardSvg
              width={logicalW}
              height={logicalH}
              isLight={palette.isLight}
            />
          )}

          {shouldShowBackdrop && palette.backdropImage && (
            <img
              src={palette.backdropImage}
              alt=""
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover pointer-events-none"
              style={{ opacity: palette.backdropOpacity }}
            />
          )}

          {/* Subtle Stadium Floodlight Top Glow */}
          {!isTransparent && (
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background: `radial-gradient(ellipse 75% 32% at 50% 0%, ${accentColor}26 0%, transparent 72%)`,
              }}
            />
          )}

          <div
            className="relative z-10 flex flex-col h-full"
            style={(() => {
              const elAlign = getInnerAlignTransform(
                config.contentAlign,
                logicalW,
                logicalH,
                0.85,
                10
              );
              return {
                paddingTop: topPad,
                paddingBottom: bottomPad,
                paddingLeft: sidePad,
                paddingRight: sidePad,
                ...(elAlign.scale !== 1
                  ? {
                      transform: `translate(${elAlign.tx}px, ${elAlign.ty}px) scale(${elAlign.scale})`,
                      transformOrigin: 'top left',
                    }
                  : {}),
              };
            })()}
          >
            {/* Broadcast Header */}
            <header
              dir={textDir}
              className="shrink-0 flex items-center justify-between gap-3"
              style={{ height: headerH, marginBottom: headerGap }}
            >
              {/* Team Logo + Titles */}
              <div className="flex items-center gap-3 min-w-0 flex-1">
                {lineup.teamLogo && (
                  <div
                    className="shrink-0 rounded-2xl flex items-center justify-center p-1.5"
                    style={{
                      width: crestSize,
                      height: crestSize,
                      backgroundColor: 'rgba(255,255,255,0.08)',
                      border: `1.5px solid ${accentColor}55`,
                    }}
                  >
                    <img
                      src={ensureProxiedUrl(lineup.teamLogo)}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain drop-shadow-[0_3px_8px_rgba(0,0,0,0.45)]"
                    />
                  </div>
                )}

                <div className="min-w-0 flex-1 flex flex-col justify-center">
                  <div className="flex items-center gap-2">
                    <span
                      className="inline-block px-2 py-0.5 rounded font-black leading-tight shrink-0"
                      style={{
                        backgroundColor: accentColor,
                        color: pitchTheme.accentText,
                        fontSize: isSquare ? 10.5 : 12,
                        fontFamily: fontDef.cssFamily,
                      }}
                    >
                      {lineup.headline ||
                        getDefaultLineupHeadline(
                          isLineupOfficial(lineup),
                          isFrLang ? 'fr' : 'ar'
                        )}
                    </span>
                  </div>
                  <h1
                    className="font-black leading-tight truncate mt-1"
                    style={{
                      color: '#FFFFFF',
                      fontSize: isSquare ? 20 : 24,
                      fontFamily: fontDef.cssFamily,
                    }}
                  >
                    {lineup.teamName || (isFrLang ? 'Équipe' : 'الفريق')}
                  </h1>
                  {metaLine && (
                    <p
                      className="font-semibold truncate mt-0.5"
                      style={{
                        color: 'rgba(226, 232, 240, 0.85)',
                        fontSize: isSquare ? 10.5 : 11.5,
                        fontFamily: fontDef.cssFamily,
                      }}
                    >
                      {metaLine}
                    </p>
                  )}
                </div>
              </div>

              {/* Formation Box */}
              <div
                dir="ltr"
                className="shrink-0 flex flex-col items-center justify-center px-3 py-1.5 rounded-xl"
                style={{
                  backgroundColor: 'rgba(0, 0, 0, 0.42)',
                  border: `1.5px solid ${accentColor}75`,
                  minWidth: isSquare ? 68 : 78,
                }}
              >
                <span
                  className="text-[9px] font-bold uppercase tracking-wider"
                  style={{
                    color: 'rgba(226, 232, 240, 0.72)',
                    fontFamily: fontDef.cssFamily,
                  }}
                >
                  {isFrLang ? 'SYSTÈME' : 'الخطة'}
                </span>
                <span
                  className="font-numeric font-black tabular-nums leading-none mt-0.5"
                  style={{
                    fontSize: isSquare ? 18 : 21,
                    color: accentColor,
                  }}
                >
                  {lineup.formation}
                </span>
              </div>
            </header>

            {/* Tactical Football Pitch */}
            <div
              className="relative shrink-0 overflow-hidden"
              style={{
                width: pitchW,
                height: pitchH,
                borderRadius: 18,
                border: `1.5px solid ${pitchTheme.pitchBorder}`,
                boxShadow: '0 16px 36px rgba(0,0,0,0.45)',
                backgroundColor: pitchTheme.pitchDark,
              }}
            >
              {/* Mowed Grass Stripes & Tactical Field Markings SVG */}
              <svg
                width={pitchW}
                height={pitchH}
                viewBox={`0 0 ${pitchW} ${pitchH}`}
                className="absolute inset-0 w-full h-full pointer-events-none"
              >
                {/* 10 alternating horizontal grass bands */}
                {Array.from({ length: 10 }).map((_, idx) => (
                  <rect
                    key={idx}
                    x={0}
                    y={(pitchH / 10) * idx}
                    width={pitchW}
                    height={pitchH / 10 + 0.5}
                    fill={idx % 2 === 0 ? pitchTheme.pitchDark : pitchTheme.pitchLight}
                  />
                ))}

                {/* Subtle stadium spotlight radial overlay */}
                <defs>
                  <radialGradient id="pitchLightSpot" cx="50%" cy="46%" r="65%">
                    <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.09" />
                    <stop offset="100%" stopColor="#000000" stopOpacity="0.26" />
                  </radialGradient>
                </defs>
                <rect x={0} y={0} width={pitchW} height={pitchH} fill="url(#pitchLightSpot)" />

                {/* Field Lines */}
                {(() => {
                  const pad = 12;
                  const iw = pitchW - pad * 2;
                  const ih = pitchH - pad * 2;
                  const cx = pitchW / 2;
                  const cy = pitchH / 2;
                  const circleR = Math.min(iw, ih) * 0.13;
                  const penW = iw * 0.56;
                  const penH = ih * 0.155;
                  const sixW = iw * 0.28;
                  const sixH = ih * 0.062;
                  const penSpotOff = ih * 0.11;
                  const arcR = Math.min(iw, ih) * 0.095;
                  const lineColor = pitchTheme.pitchLine;
                  return (
                    <g fill="none" stroke={lineColor} strokeWidth="1.6">
                      {/* Outer touchline */}
                      <rect x={pad} y={pad} width={iw} height={ih} rx={4} />
                      {/* Halfway line */}
                      <line x1={pad} y1={cy} x2={pad + iw} y2={cy} />
                      {/* Center circle & spot */}
                      <circle cx={cx} cy={cy} r={circleR} />
                      <circle cx={cx} cy={cy} r={2.8} fill={lineColor} stroke="none" />
                      {/* Top penalty & 6-yard box */}
                      <rect x={cx - penW / 2} y={pad} width={penW} height={penH} />
                      <rect x={cx - sixW / 2} y={pad} width={sixW} height={sixH} />
                      <circle
                        cx={cx}
                        cy={pad + penSpotOff}
                        r={2.4}
                        fill={lineColor}
                        stroke="none"
                      />
                      <path
                        d={`M ${cx - arcR * 0.78} ${pad + penH} A ${arcR} ${arcR} 0 0 0 ${
                          cx + arcR * 0.78
                        } ${pad + penH}`}
                      />
                      {/* Bottom penalty & 6-yard box */}
                      <rect
                        x={cx - penW / 2}
                        y={pad + ih - penH}
                        width={penW}
                        height={penH}
                      />
                      <rect
                        x={cx - sixW / 2}
                        y={pad + ih - sixH}
                        width={sixW}
                        height={sixH}
                      />
                      <circle
                        cx={cx}
                        cy={pad + ih - penSpotOff}
                        r={2.4}
                        fill={lineColor}
                        stroke="none"
                      />
                      <path
                        d={`M ${cx - arcR * 0.78} ${pad + ih - penH} A ${arcR} ${arcR} 0 0 1 ${
                          cx + arcR * 0.78
                        } ${pad + ih - penH}`}
                      />
                    </g>
                  );
                })()}
              </svg>

              {/* 11 Player Tactical Nodes */}
              {lineup.players.map((player, idx) => {
                const coords = getSlotCoords(player, idx, lineup.formation);
                const isGk = idx === 0;
                const kitHex = isGk ? lineup.gkJerseyColor : lineup.jerseyColor;
                const kitNumColor = jerseyTextColor(kitHex);
                const ringHex = isGk ? lineup.gkJerseyColor : accentColor;
                const photoSrc =
                  lineup.playerDisplayMode !== 'jerseys' && player.photoUrl
                    ? ensureProxiedUrl(player.photoUrl)
                    : undefined;
                const ratingBadge = lineup.showRatings
                  ? getPlayerRatingBadgeStyle(
                      player.rating,
                      getTopLineupRating(lineup.players)
                    )
                  : null;

                return (
                  <div
                    key={player.id}
                    className="absolute flex flex-col items-center"
                    style={{
                      left: `${coords.x}%`,
                      top: `${coords.y}%`,
                      transform: 'translate(-50%, -50%)',
                      zIndex: Math.round(coords.y),
                    }}
                  >
                    {/* Player Medallion (Photo or Jersey) */}
                    <div
                      className="relative flex items-center justify-center"
                      style={{ width: avatarSize, height: avatarSize }}
                    >
                      {photoSrc ? (
                        <div
                          className="w-full h-full rounded-full overflow-hidden flex items-center justify-center"
                          style={{
                            border: `2.5px solid ${ringHex}`,
                            background:
                              'radial-gradient(circle at 50% 28%, #1E293B 0%, #0D1320 62%, #06080D 100%)',
                            boxShadow: '0 6px 14px rgba(0, 0, 0, 0.58)',
                          }}
                        >
                          <img
                            src={photoSrc}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover object-top"
                          />
                        </div>
                      ) : (
                        <div className="relative w-full h-full flex items-center justify-center drop-shadow-[0_5px_10px_rgba(0,0,0,0.5)]">
                          <svg
                            viewBox="0 0 64 64"
                            width={avatarSize}
                            height={avatarSize}
                            className="w-full h-full"
                          >
                            <path
                              d="M20 10 L26 8 C28.5 12 35.5 12 38 8 L44 10 L58 21 L51 31 L45 27 L45 56 L19 56 L19 27 L13 31 L6 21 Z"
                              fill={kitHex}
                              stroke="rgba(255,255,255,0.65)"
                              strokeWidth="2"
                              strokeLinejoin="round"
                            />
                            <path
                              d="M25 9 C28 14 36 14 39 9"
                              fill="none"
                              stroke={kitNumColor}
                              strokeOpacity="0.45"
                              strokeWidth="2"
                            />
                          </svg>
                          {lineup.showNumbers && player.number && (
                            <span
                              dir="ltr"
                              className="absolute font-numeric font-black tabular-nums leading-none"
                              style={{
                                top: '53%',
                                left: '50%',
                                transform: 'translate(-50%, -50%)',
                                fontSize: Math.round(avatarSize * 0.37),
                                color: kitNumColor,
                              }}
                            >
                              {toLatinDigits(player.number)}
                            </span>
                          )}
                        </div>
                      )}

                      {/* Jersey Number Badge on Photo (Top-Left, clear of nameplate) */}
                      {photoSrc && lineup.showNumbers && player.number && (
                        <span
                          dir="ltr"
                          className="absolute -top-1 -left-1.5 rounded-full flex items-center justify-center font-numeric font-black tabular-nums leading-none z-20"
                          style={{
                            width: Math.max(21, Math.round(avatarSize * 0.39)),
                            height: Math.max(21, Math.round(avatarSize * 0.39)),
                            fontSize: Math.max(11, Math.round(avatarSize * 0.23)),
                            backgroundColor: '#090A0D',
                            color: '#FFFFFF',
                            border: `2px solid ${ringHex}`,
                            boxShadow: '0 2px 6px rgba(0, 0, 0, 0.72)',
                          }}
                        >
                          {toLatinDigits(player.number)}
                        </span>
                      )}

                      {/* Captain Armband Badge */}
                      {player.isCaptain && (
                        <span
                          dir="ltr"
                          className="absolute -top-1 -right-1.5 rounded-full flex items-center justify-center font-numeric font-black leading-none z-20"
                          style={{
                            width: Math.max(19, Math.round(avatarSize * 0.35)),
                            height: Math.max(19, Math.round(avatarSize * 0.35)),
                            fontSize: Math.max(10.5, Math.round(avatarSize * 0.22)),
                            backgroundColor: '#FACC15',
                            color: '#090A0D',
                            border: '1.5px solid #090A0D',
                            boxShadow: '0 2px 6px rgba(0, 0, 0, 0.6)',
                          }}
                        >
                          C
                        </span>
                      )}

                      {/* Player Match Rating Pill (Bottom-Right, clear of number & captain) */}
                      {ratingBadge && (
                        <span
                          dir="ltr"
                          className="absolute rounded-full flex items-center justify-center gap-0.5 font-numeric font-black tabular-nums leading-none z-25 whitespace-nowrap"
                          style={{
                            bottom: -2,
                            right: -8,
                            minWidth: ratingBadge.isStar ? 34 : 26,
                            height: Math.max(16, Math.round(avatarSize * 0.31)),
                            paddingLeft: 5,
                            paddingRight: 5,
                            fontSize: Math.max(10, Math.round(avatarSize * 0.21)),
                            backgroundColor: ratingBadge.bg,
                            color: ratingBadge.text,
                            border: `1.5px solid ${ratingBadge.border}`,
                            boxShadow: '0 2px 6px rgba(0, 0, 0, 0.72)',
                          }}
                        >
                          {ratingBadge.isStar && (
                            <span style={{ color: '#FACC15', fontSize: '0.88em' }}>★</span>
                          )}
                          <span>{ratingBadge.label}</span>
                        </span>
                      )}
                    </div>

                    {/* High-Contrast Player Nameplate */}
                    <div
                      dir={textDir}
                      className="mt-1 px-2 py-[2.5px] rounded-[6px] flex items-center justify-center gap-1"
                      style={{
                        backgroundColor: pitchTheme.namePlateBg,
                        border: `1px solid ${pitchTheme.namePlateBorder}`,
                        maxWidth: nameMaxW,
                        boxShadow: '0 3px 8px rgba(0, 0, 0, 0.5)',
                      }}
                    >
                      <span
                        className="font-extrabold leading-tight truncate text-center"
                        style={{
                          fontSize: nameFontSize,
                          color: pitchTheme.namePlateText,
                          fontFamily: fontDef.cssFamily,
                        }}
                      >
                        {player.name || `${isFrLang ? 'Joueur' : 'لاعب'} ${idx + 1}`}
                      </span>
                      {lineup.showPositions && player.positionCode && (
                        <span
                          dir="ltr"
                          className="font-mono-tabular font-bold shrink-0"
                          style={{
                            fontSize: Math.max(8, nameFontSize - 2.5),
                            color: accentColor,
                          }}
                        >
                          {player.positionCode}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Footer: Coach & Social Handle */}
            {(hasCoachLine || hasHandle) && (
              <footer
                dir={textDir}
                className="shrink-0 flex items-center justify-between gap-3 pt-2"
                style={{ height: footerH }}
              >
                <div className="min-w-0 flex items-center gap-1.5">
                  {hasCoachLine && (
                    <>
                      <span
                        className="font-bold shrink-0"
                        style={{
                          fontSize: isSquare ? 11 : 12.5,
                          color: accentColor,
                          fontFamily: fontDef.cssFamily,
                        }}
                      >
                        {isFrLang ? 'Entraîneur :' : 'المدرب:'}
                      </span>
                      <span
                        className="font-extrabold truncate"
                        style={{
                          fontSize: isSquare ? 12 : 13.5,
                          color: '#FFFFFF',
                          fontFamily: fontDef.cssFamily,
                        }}
                      >
                        {lineup.coachName}
                      </span>
                    </>
                  )}
                </div>

                {hasHandle && (
                  <span
                    dir="ltr"
                    className="font-numeric font-bold shrink-0"
                    style={{
                      fontSize: isSquare ? 11.5 : 13,
                      color: 'rgba(226, 232, 240, 0.78)',
                    }}
                  >
                    @{config.socialHandle.trim().replace(/^@/, '')}
                  </span>
                )}
              </footer>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (config.template === 'official-lineup-blue') {
    const lineup = resolveExpectedLineup(config);
    const fontDef = getLineupFontDef(lineup.fontFamily);
    const isFrLang = config.lang === 'fr';
    const textDir = isFrLang ? 'ltr' : 'rtl';
    const yellowHex = config.accentColorOverride || '#FCE008';
    const yellowTextHex = isHexLight(yellowHex) ? '#08080A' : '#FFFFFF';
    const bannerText = formatOfficialLineupBannerText(lineup, isFrLang ? 'fr' : 'ar');
    const kickoffTime = toLatinDigits(
      extractLineupKickoffTime(lineup, config.matches[0]?.kickoffTime)
    );

    const pitchM = getBluePitchMetrics(logicalW, logicalH, config.aspect);
    const p = (u: number, v: number) => projectBluePitchPoint(u, v, pitchM);

    // Precompute perspective pitch SVG geometry
    const polyPts = (pts: Array<{ x: number; y: number }>) =>
      pts.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');

    const outerQuad = [p(0, 0), p(1, 0), p(1, 1), p(0, 1)];
    const halfLeft = p(0, 0.45);
    const halfRight = p(1, 0.45);
    const centerDot = p(0.5, 0.45);

    const centerCirclePts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i <= 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      centerCirclePts.push(p(0.5 + 0.155 * Math.cos(a), 0.45 + 0.105 * Math.sin(a)));
    }

    const topPenQuad = [p(0.23, 0), p(0.77, 0), p(0.77, 0.155), p(0.23, 0.155)];
    const topSixQuad = [p(0.37, 0), p(0.63, 0), p(0.63, 0.056), p(0.37, 0.056)];
    const topArcPts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i <= 28; i++) {
      const a = Math.PI * 0.21 + (i / 28) * Math.PI * 0.58;
      topArcPts.push(p(0.5 + 0.12 * Math.cos(a), 0.105 + 0.08 * Math.sin(a)));
    }

    const botPenQuad = [p(0.215, 0.805), p(0.785, 0.805), p(0.785, 1), p(0.215, 1)];
    const botSixQuad = [p(0.355, 0.915), p(0.645, 0.915), p(0.645, 1), p(0.355, 1)];
    const botArcPts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i <= 28; i++) {
      const a = Math.PI * 1.21 + (i / 28) * Math.PI * 0.58;
      botArcPts.push(p(0.5 + 0.125 * Math.cos(a), 0.86 + 0.082 * Math.sin(a)));
    }

    // Perspective corner arcs
    const buildCornerArc = (
      cu: number,
      cv: number,
      su: number,
      sv: number,
      a0: number,
      a1: number
    ) => {
      const pts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i <= 16; i++) {
        const a = a0 + (i / 16) * (a1 - a0);
        pts.push(p(cu + su * Math.cos(a), cv + sv * Math.sin(a)));
      }
      return pts;
    };
    const tlCorner = buildCornerArc(0, 0, 0.055, 0.04, 0, Math.PI / 2);
    const trCorner = buildCornerArc(1, 0, 0.055, 0.04, Math.PI / 2, Math.PI);
    const blCorner = buildCornerArc(0.036, 1, 0.045, 0.034, -Math.PI / 2, 0);
    const brCorner = buildCornerArc(0.964, 1, 0.045, 0.034, Math.PI, Math.PI * 1.5);

    // Alternating subtle perspective mowing stripes
    const stripeQuads = Array.from({ length: 10 }).map((_, i) => {
      const v0 = i / 10;
      const v1 = (i + 1) / 10;
      return [p(0, v0), p(1, v0), p(1, v1), p(0, v1)];
    });

    const teamLogoProxied = lineup.teamLogo ? ensureProxiedUrl(lineup.teamLogo) : undefined;
    const oppLogoProxied = lineup.opponentLogo
      ? ensureProxiedUrl(lineup.opponentLogo)
      : undefined;
    const teamFallbackFlag = inferLineupFlagId(lineup.teamName || lineup.teamNameEn);
    const oppFallbackFlag = inferLineupFlagId(lineup.opponentName);

    const topPad = isStory ? 34 : isSquare ? 8 : 11;
    const bannerH = isStory ? 40 : isSquare ? 31 : 36;
    const matchupTopGap = isStory ? 18 : isSquare ? 8 : 11;
    const matchupBoxW = isStory ? 284 : isSquare ? 248 : 264;
    const matchupBoxH = isStory ? 84 : isSquare ? 68 : 78;
    const crestCircleSize = Math.max(
      34,
      Math.min(matchupBoxH - 4, Math.round((isStory ? 64 : isSquare ? 52 : 60) * logoScale))
    );
    const baseJerseyW = isStory ? 74 : isSquare ? 58 : 68;
    const baseNameFontSize = isStory ? 15 : isSquare ? 12 : 14;

    const displayMode = lineup.playerDisplayMode || 'photos';
    const hasHandle = Boolean(config.socialHandle.trim());

    const renderCircularCrest = (
      logoUrl: string | undefined,
      fallbackFlag: ReturnType<typeof inferLineupFlagId>,
      teamLabel: string | undefined
    ) => {
      const isFlag = Boolean(logoUrl && isCircularFlagUrl(logoUrl));
      return (
        <div
          className="rounded-full overflow-hidden flex items-center justify-center shrink-0"
          style={{
            width: crestCircleSize,
            height: crestCircleSize,
            border: '2px solid #FFFFFF',
            backgroundColor: logoUrl
              ? isFlag
                ? '#041233'
                : 'rgba(255, 255, 255, 0.96)'
              : '#071B4B',
            boxShadow: '0 4px 12px rgba(0,0,0,0.45)',
          }}
        >
          {logoUrl ? (
            <img
              src={logoUrl}
              alt=""
              referrerPolicy="no-referrer"
              className={
                isFlag
                  ? 'w-full h-full object-cover'
                  : 'w-[82%] h-[82%] object-contain'
              }
            />
          ) : fallbackFlag ? (
            <TeamFlagSvg flag={fallbackFlag} className="w-full h-full" />
          ) : (
            <span
              className="font-display font-black text-white/90 leading-none"
              style={{ fontSize: Math.round(crestCircleSize * 0.36) }}
            >
              {(teamLabel || '?').trim().slice(0, 2).toUpperCase()}
            </span>
          )}
        </div>
      );
    };

    const renderRealistic3DJerseySvg = (
      slotIdx: number,
      kitHex: string,
      trimHex: string,
      numText: string,
      showNum: boolean,
      isCaptain: boolean,
      w: number,
      h: number
    ) => {
      const uid = `j3d-${slotIdx}-${kitHex.replace('#', '')}`;
      const lightKit = adjustHexBrightness(kitHex, 30);
      const darkKit = adjustHexBrightness(kitHex, -46);
      const deeperKit = adjustHexBrightness(kitHex, -68);
      const numCol = isHexLight(kitHex) ? '#090A0D' : '#FFFFFF';
      const isWhiteKit = isHexLight(kitHex);
      return (
        <svg
          viewBox="0 0 100 92"
          width={w}
          height={h}
          className="overflow-visible"
          style={{ filter: 'drop-shadow(0 5px 8px rgba(0, 10, 36, 0.58))' }}
        >
          <defs>
            <linearGradient id={`${uid}-body`} x1="50%" y1="4%" x2="50%" y2="96%">
              <stop offset="0%" stopColor={lightKit} />
              <stop offset="32%" stopColor={kitHex} />
              <stop offset="78%" stopColor={darkKit} />
              <stop offset="100%" stopColor={deeperKit} />
            </linearGradient>
            <linearGradient id={`${uid}-side`} x1="0%" y1="50%" x2="100%" y2="50%">
              <stop offset="0%" stopColor="#000000" stopOpacity="0.34" />
              <stop offset="22%" stopColor="#000000" stopOpacity="0.06" />
              <stop offset="50%" stopColor="#FFFFFF" stopOpacity="0.14" />
              <stop offset="78%" stopColor="#000000" stopOpacity="0.06" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0.34" />
            </linearGradient>
            <clipPath id={`${uid}-crest`}>
              <circle cx="64.5" cy="31.5" r="5.3" />
            </clipPath>
          </defs>

          {/* Back Inner Collar */}
          <path
            d="M36 7.5 Q50 14 64 7.5 Q50 18.5 36 7.5 Z"
            fill={deeperKit}
          />

          {/* Main 3D Sculpted Jersey Body */}
          <path
            d="M35.5 7 L20 14.5 C15 17 11.5 23 8.5 32 L5.5 47.5 L20.5 53.5 L24 41.5 L23.5 85.5 Q50 90 76.5 85.5 L76 41.5 L79.5 53.5 L94.5 47.5 L91.5 32 C88.5 23 85 17 80 14.5 L64.5 7 C60 15.5 40 15.5 35.5 7 Z"
            fill={`url(#${uid}-body)`}
            stroke={isWhiteKit ? 'rgba(15,23,42,0.35)' : 'rgba(255,255,255,0.16)'}
            strokeWidth="0.9"
            strokeLinejoin="round"
          />

          {/* 3D Side Shading & Center Chest Sheen */}
          <path
            d="M35.5 7 L20 14.5 C15 17 11.5 23 8.5 32 L5.5 47.5 L20.5 53.5 L24 41.5 L23.5 85.5 Q50 90 76.5 85.5 L76 41.5 L79.5 53.5 L94.5 47.5 L91.5 32 C88.5 23 85 17 80 14.5 L64.5 7 C60 15.5 40 15.5 35.5 7 Z"
            fill={`url(#${uid}-side)`}
          />

          {/* Realistic Underarm Fabric Folds */}
          <path
            d="M24 41.5 Q30 50 28 65"
            fill="none"
            stroke="#000000"
            strokeOpacity="0.22"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M76 41.5 Q70 50 72 65"
            fill="none"
            stroke="#000000"
            strokeOpacity="0.22"
            strokeWidth="2.2"
            strokeLinecap="round"
          />

          {/* Collar Trim Ribbing */}
          <path
            d="M35 7 C40 16.5 60 16.5 65 7"
            fill="none"
            stroke={trimHex}
            strokeWidth="4.4"
            strokeLinecap="round"
          />
          <path
            d="M37 8 C41.5 14.5 58.5 14.5 63 8"
            fill="none"
            stroke="#000000"
            strokeOpacity="0.25"
            strokeWidth="1.2"
          />

          {/* Left & Right Sleeve Cuff Trim */}
          <path
            d="M5.5 46.8 L20.4 52.8"
            stroke={trimHex}
            strokeWidth="3.6"
            strokeLinecap="butt"
          />
          <path
            d="M94.5 46.8 L79.6 52.8"
            stroke={trimHex}
            strokeWidth="3.6"
            strokeLinecap="butt"
          />

          {/* Subtle Chest Brand Mark (viewer's left) */}
          <path
            d="M31.5 31.8 Q35 28.5 39 30.8 Q36.2 31.4 33.8 33.2 Z"
            fill={numCol}
            fillOpacity="0.88"
          />

          {/* Team Crest Emblem on Left Chest (viewer's right) */}
          <circle
            cx="64.5"
            cy="31.5"
            r="5.6"
            fill={teamLogoProxied ? '#FFFFFF' : trimHex}
            stroke="rgba(255,255,255,0.75)"
            strokeWidth="0.9"
          />
          {teamLogoProxied ? (
            <image
              href={teamLogoProxied}
              x="59.2"
              y="26.2"
              width="10.6"
              height="10.6"
              preserveAspectRatio="xMidYMid meet"
              clipPath={`url(#${uid}-crest)`}
            />
          ) : (
            <polygon
              points="64.5,27.6 65.6,30.5 68.7,30.5 66.2,32.3 67.1,35.2 64.5,33.4 61.9,35.2 62.8,32.3 60.3,30.5 63.4,30.5"
              fill="#FCE008"
            />
          )}

          {/* Captain Sleeve Armband */}
          {isCaptain && (
            <g transform="translate(86.5, 36.5) rotate(-17)">
              <rect
                x="-8.5"
                y="-6.5"
                width="17"
                height="13"
                rx="2.5"
                fill="#FCE008"
                stroke="#08080A"
                strokeWidth="0.9"
              />
              <text
                x="0"
                y="1"
                textAnchor="middle"
                dominantBaseline="central"
                fill="#08080A"
                fontSize="10.5"
                fontWeight="900"
                fontFamily='"Barlow Condensed", "Cairo", sans-serif'
              >
                C
              </text>
            </g>
          )}

          {/* Bold Centered Chest Number */}
          {showNum && numText && (
            <text
              x="50"
              y="64"
              textAnchor="middle"
              dominantBaseline="central"
              fill={numCol}
              fontSize="31"
              fontWeight="800"
              fontFamily='"Barlow Condensed", "Cairo", sans-serif'
              style={{
                filter: isWhiteKit
                  ? 'none'
                  : 'drop-shadow(0 1.5px 2px rgba(0,0,0,0.45))',
              }}
            >
              {toLatinDigits(numText)}
            </text>
          )}
        </svg>
      );
    };

    const outerBgStyle = isTransparent
      ? 'transparent'
      : isDefaultColor
      ? 'radial-gradient(ellipse 90% 42% at 50% 6%, #0B2A7A 0%, #031036 52%, #01071A 100%)'
      : palette.bgGradient;

    return (
      <div
        ref={containerRef}
        dir="ltr"
        className={`relative w-full overflow-hidden select-none ${className}`}
        style={{
          aspectRatio: cssAspectRatio,
          backgroundColor: isTransparent
            ? 'transparent'
            : isDefaultColor
            ? '#020B24'
            : palette.bgBase,
        }}
      >
        <div
          style={{
            width: logicalW,
            height: logicalH,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            background: outerBgStyle,
            filter: toneFilter,
            fontFamily: fontDef.cssFamily,
          }}
          className="relative overflow-hidden"
        >
          {isTransparent && (
            <TransparentCheckerboardSvg
              width={logicalW}
              height={logicalH}
              isLight={palette.isLight}
            />
          )}

          {/* Dark Royal Blue Stadium Crowd Backdrop */}
          {shouldShowBackdrop && palette.backdropImage && (
            <img
              src={palette.backdropImage}
              alt=""
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover pointer-events-none"
              style={{
                opacity: palette.backdropOpacity,
                filter: 'saturate(1.35) hue-rotate(10deg)',
              }}
            />
          )}

          {/* Deep Royal Blue Vignette Over Stadium */}
          {!isTransparent && (
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'linear-gradient(180deg, rgba(1, 10, 38, 0.56) 0%, rgba(2, 16, 54, 0.72) 28%, rgba(1, 12, 42, 0.9) 100%)',
              }}
            />
          )}

          {/* 3D Perspective Royal Blue Pitch SVG */}
          <svg
            width={logicalW}
            height={logicalH}
            viewBox={`0 0 ${logicalW} ${logicalH}`}
            className="absolute inset-0 w-full h-full pointer-events-none z-10"
          >
            <defs>
              <linearGradient id="royalBluePitchGrad" x1="50%" y1="0%" x2="50%" y2="100%">
                <stop offset="0%" stopColor="#0042B8" />
                <stop offset="48%" stopColor="#00359B" />
                <stop offset="100%" stopColor="#002166" />
              </linearGradient>
              <radialGradient id="royalPitchSpot" cx="50%" cy="46%" r="58%">
                <stop offset="0%" stopColor="#1D78FF" stopOpacity="0.28" />
                <stop offset="72%" stopColor="#002A7A" stopOpacity="0.06" />
                <stop offset="100%" stopColor="#00123D" stopOpacity="0.34" />
              </radialGradient>
              <clipPath id="royalPitchClip">
                <polygon points={polyPts(outerQuad)} />
              </clipPath>
            </defs>

            {/* Pitch Base Trapezoid */}
            <polygon
              points={polyPts(outerQuad)}
              fill="url(#royalBluePitchGrad)"
            />

            {/* Subtle Perspective Turf Bands */}
            <g clipPath="url(#royalPitchClip)">
              {stripeQuads.map((q, idx) =>
                idx % 2 === 1 ? (
                  <polygon
                    key={idx}
                    points={polyPts(q)}
                    fill="#FFFFFF"
                    fillOpacity="0.032"
                  />
                ) : null
              )}
              <polygon
                points={polyPts(outerQuad)}
                fill="url(#royalPitchSpot)"
              />
            </g>

            {/* Crisp White 3D Perspective Field Markings */}
            <g
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {/* Outer Touchlines */}
              <polygon points={polyPts(outerQuad)} />
              {/* Halfway Line */}
              <line
                x1={halfLeft.x}
                y1={halfLeft.y}
                x2={halfRight.x}
                y2={halfRight.y}
              />
              {/* Center Circle & Spot */}
              <polygon points={polyPts(centerCirclePts)} />
              <ellipse
                cx={centerDot.x}
                cy={centerDot.y}
                rx="5.2"
                ry="3.6"
                fill="#FFFFFF"
                stroke="none"
              />
              {/* Top Penalty & 6-Yard Box + Arc */}
              <polygon points={polyPts(topPenQuad)} />
              <polygon points={polyPts(topSixQuad)} />
              <polyline points={polyPts(topArcPts)} />
              {/* Bottom Penalty & 6-Yard Box + Arc */}
              <polygon points={polyPts(botPenQuad)} />
              <polygon points={polyPts(botSixQuad)} />
              <polyline points={polyPts(botArcPts)} />
              {/* 4 Perspective Corner Arcs */}
              <polyline points={polyPts(tlCorner)} />
              <polyline points={polyPts(trCorner)} />
              <polyline points={polyPts(blCorner)} />
              <polyline points={polyPts(brCorner)} />
            </g>
          </svg>

          {/* Top Yellow Banner & White-Bordered Matchup Time Pill */}
          <div
            className="absolute inset-x-0 z-20 flex flex-col items-center"
            style={{ top: topPad }}
          >
            {/* Bright Yellow Headline Banner */}
            <div
              dir={textDir}
              className="flex items-center justify-center px-5"
              style={{
                backgroundColor: yellowHex,
                borderRadius: 6,
                minHeight: bannerH,
                minWidth: logicalW * 0.68,
                maxWidth: logicalW * 0.9,
                boxShadow: '0 5px 14px rgba(0, 0, 0, 0.45)',
              }}
            >
              <h1
                className="font-black leading-none text-center truncate"
                style={{
                  color: yellowTextHex,
                  fontSize: isSquare ? 17 : 20,
                  fontFamily: fontDef.cssFamily,
                  paddingTop: 2,
                  paddingBottom: 2,
                }}
              >
                {bannerText}
              </h1>
            </div>

            {/* White-Bordered Matchup Time Box: [Opponent Circle] [20:00] [Team Circle] */}
            <div
              dir="ltr"
              className="flex items-center justify-between px-3.5"
              style={{
                marginTop: matchupTopGap,
                width: matchupBoxW,
                height: matchupBoxH,
                borderRadius: 17,
                backgroundColor: 'rgba(3, 12, 36, 0.86)',
                border: '2.5px solid #FFFFFF',
                boxShadow: '0 8px 22px rgba(0, 0, 0, 0.52)',
                transform: resolveCenteredBlockShiftX(
                  config.contentAlign,
                  Math.max(0, Math.round((logicalW - matchupBoxW) / 2) - 20)
                )
                  ? `translateX(${resolveCenteredBlockShiftX(
                      config.contentAlign,
                      Math.max(0, Math.round((logicalW - matchupBoxW) / 2) - 20)
                    )}px)`
                  : undefined,
              }}
            >
              {renderCircularCrest(
                oppLogoProxied,
                oppFallbackFlag,
                lineup.opponentName
              )}

              <span
                className="font-black tabular-nums leading-none text-white text-center px-1"
                style={{
                  fontSize: isSquare ? 22 : 26,
                  letterSpacing: '0.03em',
                  fontFamily: '"Readex Pro", "Cairo", sans-serif',
                  textShadow: '0 2px 8px rgba(0,0,0,0.55)',
                }}
              >
                {kickoffTime}
              </span>

              {renderCircularCrest(
                teamLogoProxied,
                teamFallbackFlag,
                lineup.teamName
              )}
            </div>
          </div>

          {/* 11 Players on the 3D Perspective Pitch */}
          <div className="absolute inset-0 z-20 pointer-events-none">
            {lineup.players.map((player, idx) => {
              const rawCoords = getSlotCoords(player, idx, lineup.formation);
              const { u, v } = mapSlotCoordsToBluePitchUV(rawCoords);
              const proj = projectBluePitchPoint(u, v, pitchM);
              const isGk = idx === 0;
              const kitHex = isGk ? lineup.gkJerseyColor : lineup.jerseyColor;
              const trimHex = isGk
                ? deriveJerseyTrimColor(kitHex)
                : deriveJerseyTrimColor(kitHex, lineup.jerseyTrimColor);

              const jW = Math.round(baseJerseyW * proj.scale);
              const jH = Math.round(jW * 0.9);
              const pSize = Math.round(jW * 0.92);
              const photoSrc =
                displayMode !== 'jerseys' && player.photoUrl
                  ? ensureProxiedUrl(player.photoUrl)
                  : undefined;
              const ringColor = isGk ? '#38BDF8' : '#FFFFFF';
              const badgeSize = Math.max(22, Math.round(pSize * 0.38));
              const capBadgeSize = Math.max(19, Math.round(pSize * 0.33));
              const plateFontSize = Math.max(
                10.5,
                Math.round(baseNameFontSize * (0.9 + (proj.scale - 0.87) * 0.65))
              );
              const plateMinW = Math.round(74 * proj.scale);
              const plateMaxW = Math.round(108 * proj.scale);
              const ratingBadge = lineup.showRatings
                ? getPlayerRatingBadgeStyle(
                    player.rating,
                    getTopLineupRating(lineup.players)
                  )
                : null;
              const ratingFont = Math.max(10, Math.round(pSize * 0.2));
              const ratingH = Math.max(15, Math.round(ratingFont * 1.52));

              return (
                <div
                  key={player.id}
                  className="absolute flex flex-col items-center"
                  style={{
                    left: proj.x,
                    top: proj.y,
                    transform: 'translate(-50%, -50%)',
                    zIndex: 20 + Math.round(v * 100),
                  }}
                >
                  {photoSrc ? (
                    <div
                      className="relative z-10 flex items-center justify-center"
                      style={{
                        width: pSize,
                        height: pSize,
                      }}
                    >
                      <div
                        className="w-full h-full rounded-full overflow-hidden flex items-center justify-center"
                        style={{
                          border: `2.5px solid ${ringColor}`,
                          background:
                            'radial-gradient(circle at 50% 26%, #1344AD 0%, #051B52 62%, #020A22 100%)',
                          boxShadow: '0 6px 15px rgba(0, 8, 30, 0.62)',
                        }}
                      >
                        <img
                          src={photoSrc}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover object-top"
                        />
                      </div>

                      {lineup.showNumbers && player.number && (
                        <span
                          dir="ltr"
                          className="absolute -top-1 -left-1.5 rounded-full flex items-center justify-center font-numeric font-black tabular-nums leading-none z-20"
                          style={{
                            width: badgeSize,
                            height: badgeSize,
                            fontSize: Math.max(11.5, Math.round(pSize * 0.22)),
                            backgroundColor: '#031036',
                            color: yellowHex,
                            border: `2px solid ${yellowHex}`,
                            boxShadow: '0 3px 8px rgba(0, 0, 0, 0.78)',
                          }}
                        >
                          {toLatinDigits(player.number)}
                        </span>
                      )}

                      {player.isCaptain && (
                        <span
                          dir="ltr"
                          className="absolute -top-1 -right-1.5 rounded-full flex items-center justify-center font-numeric font-black leading-none z-20"
                          style={{
                            width: capBadgeSize,
                            height: capBadgeSize,
                            fontSize: Math.max(10.5, Math.round(pSize * 0.2)),
                            backgroundColor: yellowHex,
                            color: '#08080A',
                            border: '1.5px solid #08080A',
                            boxShadow: '0 2px 6px rgba(0,0,0,0.6)',
                          }}
                        >
                          C
                        </span>
                      )}
                      {ratingBadge && (
                        <span
                          dir="ltr"
                          className="absolute rounded-full flex items-center justify-center gap-0.5 font-numeric font-black tabular-nums leading-none z-30 whitespace-nowrap"
                          style={{
                            bottom: 4,
                            right: -8,
                            minWidth: ratingBadge.isStar ? 34 : 26,
                            height: ratingH,
                            paddingLeft: 5,
                            paddingRight: 5,
                            fontSize: ratingFont,
                            backgroundColor: ratingBadge.bg,
                            color: ratingBadge.text,
                            border: `1.5px solid ${ratingBadge.border}`,
                            boxShadow: '0 2px 6px rgba(0, 0, 0, 0.75)',
                          }}
                        >
                          {ratingBadge.isStar && (
                            <span style={{ color: '#FACC15', fontSize: '0.88em' }}>★</span>
                          )}
                          <span>{ratingBadge.label}</span>
                        </span>
                      )}
                    </div>
                  ) : (
                    <div
                      className="relative z-10 flex items-center justify-center"
                      style={{ width: jW, height: jH }}
                    >
                      {renderRealistic3DJerseySvg(
                        idx,
                        kitHex,
                        trimHex,
                        player.number,
                        lineup.showNumbers,
                        Boolean(player.isCaptain),
                        jW,
                        jH
                      )}
                      {ratingBadge && (
                        <span
                          dir="ltr"
                          className="absolute rounded-full flex items-center justify-center gap-0.5 font-numeric font-black tabular-nums leading-none z-30 whitespace-nowrap"
                          style={{
                            bottom: 5,
                            right: -6,
                            minWidth: ratingBadge.isStar ? 34 : 26,
                            height: ratingH,
                            paddingLeft: 5,
                            paddingRight: 5,
                            fontSize: ratingFont,
                            backgroundColor: ratingBadge.bg,
                            color: ratingBadge.text,
                            border: `1.5px solid ${ratingBadge.border}`,
                            boxShadow: '0 2px 6px rgba(0, 0, 0, 0.75)',
                          }}
                        >
                          {ratingBadge.isStar && (
                            <span style={{ color: '#FACC15', fontSize: '0.88em' }}>★</span>
                          )}
                          <span>{ratingBadge.label}</span>
                        </span>
                      )}
                    </div>
                  )}

                  {/* Vivid Solid Yellow Nameplate directly below player portrait/jersey */}
                  <div
                    dir={textDir}
                    className="relative z-10 flex items-center justify-center px-2.5"
                    style={{
                      marginTop: photoSrc ? -5 : -4,
                      backgroundColor: yellowHex,
                      borderRadius: 3,
                      minWidth: plateMinW,
                      maxWidth: plateMaxW,
                      paddingTop: 2,
                      paddingBottom: 2.5,
                      boxShadow: '0 4px 10px rgba(0, 0, 0, 0.5)',
                    }}
                  >
                    <span
                      className="font-black leading-tight truncate text-center"
                      style={{
                        color: yellowTextHex,
                        fontSize: plateFontSize,
                        fontFamily: fontDef.cssFamily,
                      }}
                    >
                      {player.name || `${isFrLang ? 'Joueur' : 'لاعب'} ${idx + 1}`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Optional subtle social handle at bottom corner if user configured one */}
          {hasHandle && (
            <div
              dir="ltr"
              className="absolute bottom-1.5 left-3 z-30 font-numeric font-bold"
              style={{
                fontSize: 11.5,
                color: 'rgba(255, 255, 255, 0.72)',
                textShadow: '0 1px 4px rgba(0,0,0,0.7)',
              }}
            >
              @{config.socialHandle.trim().replace(/^@/, '')}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (config.template === 'lineup-ucl-navy') {
    const lineup = resolveExpectedLineup(config);
    const fontDef = getLineupFontDef(lineup.fontFamily);
    const isFrLang = config.lang === 'fr';
    const textDir = isFrLang ? 'ltr' : 'rtl';
    const hasHandle = Boolean(config.socialHandle.trim());
    const goldHex = config.accentColorOverride || '#ECCB6E';

    const rawHeadline = (
      lineup.headline ||
      getDefaultLineupHeadline(
        isLineupOfficial(lineup),
        isFrLang ? 'fr' : 'ar'
      )
    ).trim();
    const isHeadlineLatin = !/[\u0600-\u06FF]/.test(rawHeadline);
    const headlineText = isHeadlineLatin ? rawHeadline.toUpperCase() : rawHeadline;

    const pitchM = getUclNavyPitchMetrics(logicalW, logicalH, config.aspect);
    const p = (u: number, v: number) => projectUclNavyPitchPoint(u, v, pitchM);

    const polyPts = (pts: Array<{ x: number; y: number }>) =>
      pts.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');

    const sampleLine = (
      u0: number,
      v0: number,
      u1: number,
      v1: number,
      steps = 20
    ) => {
      const pts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i <= steps; i++) {
        const f = i / steps;
        pts.push(p(u0 + (u1 - u0) * f, v0 + (v1 - v0) * f));
      }
      return pts;
    };

    // Curved-bottom outer pitch boundary
    const outerBoundaryPts: Array<{ x: number; y: number }> = [
      ...sampleLine(0, 0, 1, 0, 14),
      ...sampleLine(1, 0, 1, 1, 14).slice(1),
      ...sampleLine(1, 1, 0, 1, 48).slice(1),
      ...sampleLine(0, 1, 0, 0, 14).slice(1, -1),
    ];

    const stripeQuads: Array<Array<{ x: number; y: number }>> = [];
    const stripeCount = 10;
    for (let i = 0; i < stripeCount; i++) {
      const v0 = i / stripeCount;
      const v1 = (i + 1) / stripeCount;
      stripeQuads.push([
        ...sampleLine(0, v0, 1, v0, 18),
        ...sampleLine(1, v1, 0, v1, 18),
      ]);
    }

    const halfLinePts = sampleLine(0, 0.455, 1, 0.455, 24);
    const centerCirclePts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i <= 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      centerCirclePts.push(p(0.5 + 0.16 * Math.cos(a), 0.455 + 0.105 * Math.sin(a)));
    }

    // Top penalty & 6-yard boxes + arc
    const topPenPts = [
      ...sampleLine(0.24, 0, 0.76, 0, 8),
      ...sampleLine(0.76, 0, 0.76, 0.145, 6).slice(1),
      ...sampleLine(0.76, 0.145, 0.24, 0.145, 12).slice(1),
      ...sampleLine(0.24, 0.145, 0.24, 0, 6).slice(1, -1),
    ];
    const topSixPts = [
      ...sampleLine(0.375, 0, 0.625, 0, 6),
      ...sampleLine(0.625, 0, 0.625, 0.055, 4).slice(1),
      ...sampleLine(0.625, 0.055, 0.375, 0.055, 8).slice(1),
      ...sampleLine(0.375, 0.055, 0.375, 0, 4).slice(1, -1),
    ];
    const topArcPts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i <= 28; i++) {
      const a = Math.PI * 0.21 + (i / 28) * Math.PI * 0.58;
      topArcPts.push(p(0.5 + 0.115 * Math.cos(a), 0.1 + 0.075 * Math.sin(a)));
    }

    // Bottom penalty & 6-yard boxes + arc (following curved bottom arc seamlessly)
    const botPenPts = [
      ...sampleLine(0.195, 0.725, 0.805, 0.725, 16),
      ...sampleLine(0.805, 0.725, 0.805, 1, 8).slice(1),
      ...sampleLine(0.805, 1, 0.195, 1, 24).slice(1),
      ...sampleLine(0.195, 1, 0.195, 0.725, 8).slice(1, -1),
    ];
    const botSixPts = [
      ...sampleLine(0.335, 0.865, 0.665, 0.865, 12),
      ...sampleLine(0.665, 0.865, 0.665, 1, 6).slice(1),
      ...sampleLine(0.665, 1, 0.335, 1, 16).slice(1),
      ...sampleLine(0.335, 1, 0.335, 0.865, 6).slice(1, -1),
    ];
    const botArcPts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i <= 32; i++) {
      const a = Math.PI * 1.19 + (i / 32) * Math.PI * 0.62;
      botArcPts.push(p(0.5 + 0.135 * Math.cos(a), 0.78 + 0.088 * Math.sin(a)));
    }

    const leagueLogoProxied = config.leagueLogo
      ? ensureProxiedUrl(config.leagueLogo)
      : undefined;
    const teamLogoProxied = lineup.teamLogo
      ? ensureProxiedUrl(lineup.teamLogo)
      : undefined;
    const oppLogoProxied = lineup.opponentLogo
      ? ensureProxiedUrl(lineup.opponentLogo)
      : undefined;
    const teamFallbackFlag = inferLineupFlagId(
      lineup.teamName || lineup.teamNameEn
    );
    const oppFallbackFlag = inferLineupFlagId(lineup.opponentName);
    const displayMode = lineup.playerDisplayMode || 'photos';

    const topBarY = isStory ? 30 : isSquare ? 12 : 16;
    const topBoxH = Math.max(26, Math.min(58, Math.round((isStory ? 44 : isSquare ? 34 : 40) * logoScale)));
    const titleTopY = topBarY + topBoxH + (isStory ? 14 : isSquare ? 6 : 10);
    const baseTitleSize = isStory ? 48 : isSquare ? 38 : 45;
    const headlineFontSize =
      headlineText.length > 22
        ? Math.round(baseTitleSize * 0.68)
        : headlineText.length > 16
        ? Math.round(baseTitleSize * 0.82)
        : baseTitleSize;

    const baseBustW = isStory ? 78 : isSquare ? 55 : 68;
    const baseNameSize = isStory ? 13 : isSquare ? 10.5 : 12;

    const botCenterPt = p(0.5, 1);
    const bottomEmblemSize = Math.round((isStory ? 38 : isSquare ? 30 : 34) * logoScale);
    const bottomEmblemCenterY = Math.min(
      logicalH - bottomEmblemSize / 2 - 6,
      botCenterPt.y + (logicalH - botCenterPt.y) * 0.52
    );

    const adjustHexUcl = (hex: string, delta: number) => {
      const cleaned = hex.replace('#', '');
      if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return hex;
      const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
      const r = clamp(parseInt(cleaned.slice(0, 2), 16) + delta);
      const g = clamp(parseInt(cleaned.slice(2, 4), 16) + delta);
      const b = clamp(parseInt(cleaned.slice(4, 6), 16) + delta);
      return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
    };

    const isHexLightUcl = (hex: string) => {
      const cleaned = hex.replace('#', '');
      if (cleaned.length !== 6) return false;
      const r = parseInt(cleaned.slice(0, 2), 16);
      const g = parseInt(cleaned.slice(2, 4), 16);
      const b = parseInt(cleaned.slice(4, 6), 16);
      return (r * 299 + g * 587 + b * 114) / 1000 > 165;
    };

    const renderGlassCrest = (
      logoUrl: string | undefined,
      fallbackFlag: import('../types/poster').TeamFlagId | null,
      fallbackName?: string
    ) => (
      <div
        className="flex items-center justify-center shrink-0 overflow-hidden"
        style={{
          width: topBoxH,
          height: topBoxH,
          backgroundColor: 'rgba(255, 255, 255, 0.08)',
          border: '1px solid rgba(255, 255, 255, 0.14)',
          borderRadius: 3,
          padding: 4,
        }}
      >
        {logoUrl ? (
          <img
            src={logoUrl}
            alt=""
            referrerPolicy="no-referrer"
            className={
              isCircularFlagUrl(logoUrl)
                ? 'w-7 h-7 rounded-full object-cover'
                : 'w-full h-full object-contain'
            }
            style={{ filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.45))' }}
          />
        ) : fallbackFlag ? (
          <TeamFlagSvg flag={fallbackFlag} className="w-7 h-7 rounded-full" />
        ) : (
          <span
            className="font-display font-black text-white/90 leading-none"
            style={{ fontSize: 12 }}
          >
            {(fallbackName || '?').trim().slice(0, 2).toUpperCase()}
          </span>
        )}
      </div>
    );

    const outerBgStyle = isTransparent
      ? 'transparent'
      : isDefaultColor
      ? 'linear-gradient(180deg, #06144A 0%, #0D2578 24%, #0B2064 56%, #06133D 100%)'
      : palette.bgGradient;

    const stadiumTopY = Math.round(pitchM.topY - (isStory ? 102 : isSquare ? 68 : 82));
    const stadiumH = Math.round(logicalH * 0.48);

    return (
      <div
        ref={containerRef}
        dir="ltr"
        className={`relative w-full overflow-hidden select-none ${className}`}
        style={{
          aspectRatio: cssAspectRatio,
          backgroundColor: isTransparent
            ? 'transparent'
            : isDefaultColor
            ? '#06154A'
            : palette.bgBase,
        }}
      >
        <div
          style={{
            width: logicalW,
            height: logicalH,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            background: outerBgStyle,
            filter: toneFilter,
            fontFamily: fontDef.cssFamily,
          }}
          className="relative overflow-hidden"
        >
          {isTransparent && (
            <TransparentCheckerboardSvg
              width={logicalW}
              height={logicalH}
              isLight={palette.isLight}
            />
          )}

          {/* Royal-Blue Lit Night Stadium Stands Panorama */}
          {shouldShowBackdrop && palette.backdropImage && (
            <div
              className="absolute inset-x-0 pointer-events-none overflow-hidden"
              style={{
                top: stadiumTopY,
                height: stadiumH,
                WebkitMaskImage:
                  'linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.92) 22%, rgba(0,0,0,0.95) 70%, rgba(0,0,0,0) 100%)',
                maskImage:
                  'linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.92) 22%, rgba(0,0,0,0.95) 70%, rgba(0,0,0,0) 100%)',
              }}
            >
              <img
                src={palette.backdropImage}
                alt=""
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-center"
                style={{
                  opacity: Math.max(0.5, palette.backdropOpacity + 0.14),
                  filter: 'saturate(1.75) hue-rotate(14deg) brightness(1.08) contrast(1.12)',
                }}
              />
              {/* Vivid Royal-Blue Stadium Tint */}
              <div
                className="absolute inset-0"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(10, 38, 128, 0.35) 0%, rgba(12, 48, 160, 0.42) 55%, rgba(6, 19, 64, 0.85) 100%)',
                  mixBlendMode: 'color',
                }}
              />
            </div>
          )}

          {/* Stadium Roof Floodlights Glow & Curved Midnight-Navy 3D Perspective Pitch */}
          <svg
            width={logicalW}
            height={logicalH}
            viewBox={`0 0 ${logicalW} ${logicalH}`}
            className="absolute inset-0 w-full h-full pointer-events-none z-10"
          >
            <defs>
              <radialGradient id="uclFloodCore" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
                <stop offset="28%" stopColor="#BAE6FD" stopOpacity="0.58" />
                <stop offset="65%" stopColor="#2563EB" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#1D4ED8" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="uclNavyPitchGrad" x1="50%" y1="0%" x2="50%" y2="100%">
                <stop offset="0%" stopColor="#12224B" />
                <stop offset="44%" stopColor="#0C1735" />
                <stop offset="100%" stopColor="#070E23" />
              </linearGradient>
              <radialGradient id="uclPitchTopGlow" cx="50%" cy="0%" r="65%">
                <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.26" />
                <stop offset="55%" stopColor="#1E3A8A" stopOpacity="0.06" />
                <stop offset="100%" stopColor="#050A1A" stopOpacity="0.25" />
              </radialGradient>
              <clipPath id="uclNavyPitchClip">
                <polygon points={polyPts(outerBoundaryPts)} />
              </clipPath>
            </defs>

            {/* Bright Stadium Roof Floodlight Halos above Pitch Horizon */}
            {!isTransparent && (
              <g>
                {[0.08, 0.24, 0.41, 0.59, 0.76, 0.92].map((fx, i) => {
                  const archOffset = Math.pow((fx - 0.5) * 2, 2) * 14;
                  const fy = pitchM.topY - (isStory ? 54 : isSquare ? 36 : 44) - archOffset;
                  return (
                    <g key={i}>
                      <ellipse
                        cx={logicalW * fx}
                        cy={fy}
                        rx={logicalW * 0.16}
                        ry={isSquare ? 26 : 34}
                        fill="url(#uclFloodCore)"
                      />
                      <ellipse
                        cx={logicalW * fx}
                        cy={fy}
                        rx={logicalW * 0.055}
                        ry={5}
                        fill="#FFFFFF"
                        fillOpacity="0.72"
                      />
                    </g>
                  );
                })}
              </g>
            )}

            {/* Dark Midnight-Navy Curved-Bottom Pitch Surface */}
            <polygon
              points={polyPts(outerBoundaryPts)}
              fill="url(#uclNavyPitchGrad)"
            />

            {/* Perspective Turf Mowing Bands & Ambient Top Floodlight Sheen */}
            <g clipPath="url(#uclNavyPitchClip)">
              {stripeQuads.map((q, idx) =>
                idx % 2 === 1 ? (
                  <polygon
                    key={idx}
                    points={polyPts(q)}
                    fill="#93C5FD"
                    fillOpacity="0.032"
                  />
                ) : null
              )}
              <polygon
                points={polyPts(outerBoundaryPts)}
                fill="url(#uclPitchTopGlow)"
              />
            </g>

            {/* Crisp Silver-White 3D Perspective Pitch Lines */}
            <g
              fill="none"
              stroke="rgba(226, 237, 255, 0.86)"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <polygon points={polyPts(outerBoundaryPts)} />
              <polyline points={polyPts(halfLinePts)} />
              <polygon points={polyPts(centerCirclePts)} />
              <polygon points={polyPts(topPenPts)} />
              <polygon points={polyPts(topSixPts)} />
              <polyline points={polyPts(topArcPts)} />
              <polygon points={polyPts(botPenPts)} />
              <polygon points={polyPts(botSixPts)} />
              <polyline points={polyPts(botArcPts)} />
            </g>
          </svg>

          {/* Top Centered Glass Header Strip: [Competition Logo] | [Opponent] [Team] */}
          <div
            className="absolute inset-x-0 z-20 flex flex-col items-center"
            style={{
              top: topBarY,
              transform: resolveCenteredBlockShiftX(config.contentAlign, 68)
                ? `translateX(${resolveCenteredBlockShiftX(config.contentAlign, 68)}px)`
                : undefined,
            }}
          >
            <div dir="ltr" className="flex items-center justify-center gap-3">
              {/* Left Competition Frosted Box */}
              <div
                className="flex items-center justify-center px-3 overflow-hidden"
                style={{
                  minWidth: isSquare ? 94 : 112,
                  maxWidth: isSquare ? 132 : 154,
                  height: topBoxH,
                  backgroundColor: 'rgba(255, 255, 255, 0.08)',
                  border: '1px solid rgba(255, 255, 255, 0.14)',
                  borderRadius: 3,
                }}
              >
                {leagueLogoProxied ? (
                  <img
                    src={leagueLogoProxied}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="max-h-[82%] max-w-full object-contain"
                    style={{ filter: 'drop-shadow(0 1px 4px rgba(0,0,0,0.4))' }}
                  />
                ) : (
                  <span
                    dir={textDir}
                    className="font-display font-black text-white text-center leading-tight line-clamp-2"
                    style={{
                      fontSize: isSquare ? 10.5 : 11.5,
                      letterSpacing: '0.04em',
                    }}
                  >
                    {(
                      lineup.subHeadline ||
                      config.leagueBadgeText ||
                      config.tournamentTitle ||
                      'CHAMPIONS LEAGUE'
                    ).trim()}
                  </span>
                )}
              </div>

              {/* Thin Vertical White Divider */}
              <div
                style={{
                  width: 1.5,
                  height: topBoxH,
                  backgroundColor: 'rgba(255, 255, 255, 0.72)',
                }}
              />

              {/* Two Square Frosted Club Boxes */}
              <div className="flex items-center gap-2">
                {renderGlassCrest(oppLogoProxied, oppFallbackFlag, lineup.opponentName)}
                {renderGlassCrest(
                  teamLogoProxied,
                  teamFallbackFlag,
                  lineup.teamName || lineup.teamNameEn
                )}
              </div>
            </div>
          </div>

          {/* Hero Metallic Brushed Champagne-Gold Display Title */}
          <div
            dir={textDir}
            className="absolute inset-x-0 z-20 flex justify-center px-4"
            style={{ top: titleTopY }}
          >
            <h1
              className="font-black text-center leading-none truncate"
              style={{
                maxWidth: logicalW - 28,
                fontSize: headlineFontSize,
                fontFamily: isHeadlineLatin
                  ? '"Barlow Condensed", "Cairo", sans-serif'
                  : fontDef.cssFamily,
                letterSpacing: isHeadlineLatin ? '0.04em' : '0.01em',
                backgroundImage: config.accentColorOverride
                  ? `linear-gradient(180deg, #FFFDF2 0%, ${goldHex} 52%, ${adjustHexUcl(goldHex, -36)} 100%)`
                  : 'linear-gradient(180deg, #FCF3C4 0%, #E8C96D 44%, #C29839 80%, #EBD182 100%)',
                WebkitBackgroundClip: 'text',
                backgroundClip: 'text',
                color: 'transparent',
                filter: 'drop-shadow(0 4px 12px rgba(0, 6, 26, 0.78))',
                paddingTop: 2,
                paddingBottom: 4,
              }}
            >
              {headlineText}
            </h1>
          </div>

          {/* 11 Players — Open-Top Portrait Busts + Bright White Curved Crescent + Gold Name */}
          <div className="absolute inset-0 z-20 pointer-events-none">
            {lineup.players.map((player, idx) => {
              const rawCoords = getSlotCoords(player, idx, lineup.formation);
              const { u, v } = mapSlotCoordsToUclNavyUV(rawCoords);
              const proj = projectUclNavyPitchPoint(u, v, pitchM);
              const isGk = idx === 0;
              const kitHex = isGk ? lineup.gkJerseyColor : lineup.jerseyColor;
              const trimHex = isGk
                ? deriveJerseyTrimColor(kitHex)
                : deriveJerseyTrimColor(kitHex, lineup.jerseyTrimColor);
              const lightKit = adjustHexUcl(kitHex, 26);
              const darkKit = adjustHexUcl(kitHex, -42);
              const isWhiteKit = isHexLightUcl(kitHex);
              const numCol = isWhiteKit ? '#0B132B' : '#FFFFFF';

              const bustW = Math.round(baseBustW * proj.scale);
              const bustH = Math.round(bustW * 0.79);
              const photoSrc =
                displayMode !== 'jerseys' && player.photoUrl
                  ? ensureProxiedUrl(player.photoUrl)
                  : undefined;

              const rawName = (
                player.name.trim() || `${isFrLang ? 'Joueur' : 'لاعب'} ${idx + 1}`
              );
              const isNameLatin = !/[\u0600-\u06FF]/.test(rawName);
              const displayName = isNameLatin ? rawName.toUpperCase() : rawName;
              const nameSize = Math.max(
                10,
                Math.round(baseNameSize * (0.94 + (proj.scale - 0.9) * 0.5))
              );
              const clipId = `ucl-bust-clip-${idx}`;
              const jerseyGradId = `ucl-bust-kit-${idx}`;
              const ratingBadge = lineup.showRatings
                ? getPlayerRatingBadgeStyle(
                    player.rating,
                    getTopLineupRating(lineup.players)
                  )
                : null;
              const ratingFont = Math.max(9.5, Math.round(bustW * 0.165));
              const ratingH = Math.max(15, Math.round(ratingFont * 1.52));

              return (
                <div
                  key={player.id}
                  className="absolute flex flex-col items-center"
                  style={{
                    left: proj.x,
                    top: proj.y,
                    transform: 'translate(-50%, -50%)',
                    zIndex: 20 + Math.round(v * 100),
                  }}
                >
                  <div
                    className="relative"
                    style={{ width: bustW, height: bustH }}
                  >
                    <svg
                      width={bustW}
                      height={bustH}
                      viewBox="0 0 100 79"
                      className="overflow-visible"
                      style={{
                        filter: 'drop-shadow(0 4px 8px rgba(0, 6, 24, 0.72))',
                      }}
                    >
                      <defs>
                        {/* Open-top generous dome clipped along the shoulders by a smooth downward smile curve */}
                        <clipPath id={clipId}>
                          <path d="M 4 30 C 4 4, 24 0, 50 0 C 76 0, 96 4, 96 30 L 96 63 Q 50 83, 4 63 Z" />
                        </clipPath>
                        <linearGradient id={jerseyGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                          <stop offset="0%" stopColor={lightKit} />
                          <stop offset="52%" stopColor={kitHex} />
                          <stop offset="100%" stopColor={darkKit} />
                        </linearGradient>
                      </defs>

                      {photoSrc ? (
                        <g clipPath={`url(#${clipId})`}>
                          <image
                            href={photoSrc}
                            x="4"
                            y="0"
                            width="92"
                            height="77"
                            preserveAspectRatio="xMidYMin slice"
                          />
                        </g>
                      ) : (
                        <g clipPath={`url(#${clipId})`}>
                          {/* Clean Mini Bust Silhouette + Club Jersey */}
                          <circle cx="50" cy="24" r="14.5" fill="#1E2F5C" stroke="rgba(255,255,255,0.22)" strokeWidth="1.2" />
                          <path
                            d="M 12 72 C 15 48, 28 41, 40 39 L 50 46 L 60 39 C 72 41, 85 48, 88 72 L 88 79 L 12 79 Z"
                            fill={`url(#${jerseyGradId})`}
                          />
                          {/* Collar trim */}
                          <path
                            d="M 39 39 Q 50 49 61 39"
                            fill="none"
                            stroke={trimHex}
                            strokeWidth="3.5"
                            strokeLinecap="round"
                          />
                          {lineup.showNumbers && player.number && (
                            <text
                              x="50"
                              y="61"
                              textAnchor="middle"
                              dominantBaseline="central"
                              fill={numCol}
                              fontSize="21"
                              fontWeight="900"
                              fontFamily='"Barlow Condensed", "Cairo", sans-serif'
                            >
                              {toLatinDigits(player.number)}
                            </text>
                          )}
                        </g>
                      )}

                      {/* Signature Bright White Curved Crescent Rim beneath shoulders */}
                      <path
                        d="M 6 63.5 Q 50 83.5 94 63.5"
                        fill="none"
                        stroke="#FFFFFF"
                        strokeWidth="2.8"
                        strokeLinecap="round"
                      />
                    </svg>

                    {/* Optional Captain 'C' Badge */}
                    {player.isCaptain && (
                      <span
                        dir="ltr"
                        className="absolute top-0.5 right-0 rounded-full flex items-center justify-center font-numeric font-black leading-none"
                        style={{
                          width: 16,
                          height: 16,
                          fontSize: 9.5,
                          backgroundColor: goldHex,
                          color: '#070E23',
                          border: '1.5px solid #070E23',
                          boxShadow: '0 2px 6px rgba(0,0,0,0.65)',
                        }}
                      >
                        C
                      </span>
                    )}

                    {/* Optional Shirt Number Badge on Photo Busts */}
                    {photoSrc && lineup.showNumbers && player.number && (
                      <span
                        dir="ltr"
                        className="absolute top-0.5 left-0 rounded-full flex items-center justify-center font-numeric font-black tabular-nums leading-none"
                        style={{
                          width: 17,
                          height: 17,
                          fontSize: 10,
                          backgroundColor: 'rgba(6, 17, 53, 0.92)',
                          color: goldHex,
                          border: `1.5px solid ${goldHex}`,
                          boxShadow: '0 2px 6px rgba(0,0,0,0.7)',
                        }}
                      >
                        {toLatinDigits(player.number)}
                      </span>
                    )}

                    {/* Optional Player Rating Pill (Lower-Right of Bust) */}
                    {ratingBadge && (
                      <span
                        dir="ltr"
                        className="absolute rounded-full flex items-center justify-center gap-0.5 font-numeric font-black tabular-nums leading-none whitespace-nowrap z-25"
                        style={{
                          bottom: 3,
                          right: -6,
                          minWidth: ratingBadge.isStar ? 32 : 25,
                          height: ratingH,
                          paddingLeft: 4.5,
                          paddingRight: 4.5,
                          fontSize: ratingFont,
                          backgroundColor: ratingBadge.bg,
                          color: ratingBadge.text,
                          border: `1.5px solid ${ratingBadge.border}`,
                          boxShadow: '0 2px 6px rgba(0, 0, 0, 0.78)',
                        }}
                      >
                        {ratingBadge.isStar && (
                          <span style={{ color: '#FACC15', fontSize: '0.88em' }}>★</span>
                        )}
                        <span>{ratingBadge.label}</span>
                      </span>
                    )}
                  </div>

                  {/* Clean Gold Player Name directly beneath the white crescent */}
                  <div
                    dir={textDir}
                    className="text-center font-extrabold leading-none truncate"
                    style={{
                      marginTop: 1,
                      paddingBottom: 2,
                      maxWidth: Math.round(bustW * 1.44),
                      fontSize: nameSize,
                      color: config.accentColorOverride ? goldHex : '#F0CF74',
                      fontFamily: isNameLatin
                        ? '"Barlow Condensed", "Cairo", sans-serif'
                        : fontDef.cssFamily,
                      letterSpacing: isNameLatin ? '0.045em' : '0em',
                      textShadow: '0 2px 6px rgba(0, 4, 18, 0.95)',
                    }}
                  >
                    {displayName}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Bottom Centered White-Ringed Circular Club Emblem */}
          <div
            className="absolute left-1/2 z-20 flex items-center justify-center rounded-full overflow-hidden"
            style={{
              top: bottomEmblemCenterY,
              width: bottomEmblemSize,
              height: bottomEmblemSize,
              transform: 'translate(-50%, -50%)',
              backgroundColor: '#0A1A4A',
              border: '2px solid #FFFFFF',
              boxShadow: '0 4px 12px rgba(0, 4, 20, 0.75)',
              padding: 4,
            }}
          >
            {teamLogoProxied ? (
              <img
                src={teamLogoProxied}
                alt=""
                referrerPolicy="no-referrer"
                className={
                  isCircularFlagUrl(teamLogoProxied)
                    ? 'w-full h-full rounded-full object-cover'
                    : 'w-full h-full object-contain'
                }
              />
            ) : teamFallbackFlag ? (
              <TeamFlagSvg flag={teamFallbackFlag} className="w-full h-full rounded-full" />
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                <path
                  d="M12 2L4 5.5V11.5C4 16.8 7.4 21.4 12 22.8C16.6 21.4 20 16.8 20 11.5V5.5L12 2Z"
                  fill={goldHex}
                />
              </svg>
            )}
          </div>

          {/* Optional subtle social handle at bottom corner if user configured one */}
          {hasHandle && (
            <div
              dir="ltr"
              className="absolute bottom-1.5 left-3 z-30 font-numeric font-bold"
              style={{
                fontSize: 11,
                color: 'rgba(240, 207, 116, 0.72)',
                textShadow: '0 1px 4px rgba(0,0,0,0.75)',
              }}
            >
              @{config.socialHandle.trim().replace(/^@/, '')}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (config.template === 'fulltime-result-frame') {
    const res = resolveFulltimeResultConfig(config);
    const isFrLang = config.lang === 'fr';
    const textDir = isFrLang ? 'ltr' : 'rtl';
    const limeHex = config.accentColorOverride || '#DCF41A';
    const bgPhotoUrl = res.backgroundImageUrl
      ? ensureProxiedUrl(res.backgroundImageUrl)
      : undefined;
    const bgScale = res.backgroundScale ?? 1;
    const bgOffX = res.backgroundOffsetX ?? 0;
    const bgOffY = res.backgroundOffsetY ?? 0;
    const scrimFactor = Math.max(0.4, Math.min(1.2, (res.scrimIntensity ?? 84) / 84));

    const frameMarginX = Math.round(logicalW * 0.035);
    const frameW = logicalW - frameMarginX * 2;
    const frameTopY = Math.round(logicalH * (isStory ? 0.595 : isSquare ? 0.505 : 0.58));
    const frameRadius = 15;
    const compText = (res.competitionLabel || 'CAF').trim().toUpperCase();
    const compLogoProxied = res.competitionLogo
      ? ensureProxiedUrl(res.competitionLogo)
      : undefined;
    const compFontSize = isSquare ? 22 : 26;
    const compLogoH = isSquare ? 42 : 50;
    const compLogoMaxW = isSquare ? 78 : 94;
    const compGapW = compLogoProxied
      ? compLogoMaxW + 14
      : Math.min(
          frameW * 0.56,
          Math.max(76, compText.length * compFontSize * 0.68 + 26)
        );
    const cx = logicalW / 2;
    const fL = frameMarginX;
    const fR = logicalW - frameMarginX;
    const gapL = cx - compGapW / 2;
    const gapR = cx + compGapW / 2;

    const crestSize = Math.round((isStory ? 104 : isSquare ? 88 : 100) * logoScale);
    const scoreFontSize = isStory ? 84 : isSquare ? 68 : 80;
    const scoreRowTop =
      frameTopY + (compLogoProxied ? (isSquare ? 24 : 28) : isSquare ? 18 : 22);

    const homeLogoProxied = res.homeLogo ? ensureProxiedUrl(res.homeLogo) : undefined;
    const awayLogoProxied = res.awayLogo ? ensureProxiedUrl(res.awayLogo) : undefined;
    const homeFlagResolved =
      res.homeFlag && res.homeFlag !== 'neutral'
        ? res.homeFlag
        : inferLineupFlagId(res.homeTeamName);
    const awayFlagResolved =
      res.awayFlag && res.awayFlag !== 'neutral'
        ? res.awayFlag
        : inferLineupFlagId(res.awayTeamName);

    const maxScorersCol = Math.max(res.homeScorers.length, res.awayScorers.length);
    const scorerFontSize =
      maxScorersCol >= 6
        ? isSquare
          ? 10.5
          : 12
        : maxScorersCol >= 4
        ? isSquare
          ? 12
          : 14
        : isSquare
        ? 14
        : 16.5;
    const ballSize = Math.max(13, Math.round(scorerFontSize * 1.04));

    const renderResultCrest = (
      logoUrl: string | undefined,
      flagId: ReturnType<typeof inferLineupFlagId>,
      teamLabel: string
    ) => {
      const isFlagImg = Boolean(logoUrl && isCircularFlagUrl(logoUrl));
      return (
        <div
          className="rounded-full overflow-hidden flex items-center justify-center shrink-0"
          style={{
            width: crestSize,
            height: crestSize,
            border: '2px solid rgba(255, 255, 255, 0.95)',
            backgroundColor: logoUrl
              ? isFlagImg
                ? '#07090D'
                : 'rgba(255, 255, 255, 0.96)'
              : '#10141C',
            boxShadow: '0 6px 18px rgba(0, 0, 0, 0.55)',
          }}
        >
          {logoUrl ? (
            <img
              src={logoUrl}
              alt=""
              referrerPolicy="no-referrer"
              className={
                isFlagImg
                  ? 'w-full h-full object-cover'
                  : 'w-[80%] h-[80%] object-contain'
              }
            />
          ) : flagId ? (
            <TeamFlagSvg flag={flagId} className="w-full h-full" />
          ) : (
            <span
              className="font-display font-black text-white leading-none"
              style={{ fontSize: Math.round(crestSize * 0.34) }}
            >
              {(teamLabel || '?').trim().slice(0, 2).toUpperCase()}
            </span>
          )}
        </div>
      );
    };

    const renderSoccerBallSvg = (size: number) => (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        className="shrink-0"
        style={{ filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.65))' }}
      >
        <circle cx="12" cy="12" r="10.8" fill="#F8FAFC" stroke="#0F172A" strokeWidth="1.2" />
        <polygon points="12,7.2 15.8,9.9 14.3,14.4 9.7,14.4 8.2,9.9" fill="#0F172A" />
        <polygon points="12,1.6 15,3.8 12,5.3 9,3.8" fill="#0F172A" />
        <polygon points="21.2,8.4 19.6,12 17.5,10.2 18.6,6.8" fill="#0F172A" />
        <polygon points="2.8,8.4 5.4,6.8 6.5,10.2 4.4,12" fill="#0F172A" />
        <polygon points="18.3,19.4 15.2,17.9 16.5,15.3 19.9,16.1" fill="#0F172A" />
        <polygon points="5.7,19.4 4.1,16.1 7.5,15.3 8.8,17.9" fill="#0F172A" />
      </svg>
    );

    const renderScorerRow = (
      item: (typeof res.homeScorers)[number],
      align: 'right' | 'left'
    ) => {
      const cleanMin = toLatinDigits((item.minute || '').replace(/['"′″]/g, '').trim());
      const suffix =
        item.kind === 'penalty'
          ? isFrLang
            ? ' (P)'
            : ' (ج)'
          : item.kind === 'own_goal'
          ? isFrLang
            ? ' (CSC)'
            : ' (ع)'
          : '';
      return (
        <div
          key={item.id}
          dir={textDir}
          className={`flex items-center gap-1.5 w-full ${
            align === 'right'
              ? isFrLang
                ? 'justify-end'
                : 'justify-start'
              : isFrLang
              ? 'justify-start'
              : 'justify-center'
          }`}
        >
          {item.kind === 'missed_penalty' && (
            <svg
              width={Math.round(ballSize * 0.92)}
              height={Math.round(ballSize * 0.92)}
              viewBox="0 0 20 20"
              className="shrink-0"
              style={{ filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.75))' }}
            >
              <path
                d="M4 4 L16 16 M16 4 L4 16"
                stroke="#E11D48"
                strokeWidth="3.4"
                strokeLinecap="round"
              />
            </svg>
          )}
          {item.kind === 'red_card' ? (
            <span
              className="inline-block rounded-[2px] shrink-0"
              style={{
                width: Math.round(ballSize * 0.72),
                height: Math.round(ballSize * 0.95),
                backgroundColor: '#EF4444',
                border: '1px solid rgba(255,255,255,0.5)',
              }}
            />
          ) : (
            renderSoccerBallSvg(ballSize)
          )}
          <span
            className="font-display font-extrabold text-white leading-tight truncate"
            style={{
              fontSize: scorerFontSize,
              textShadow: '0 2px 6px rgba(0, 0, 0, 0.85)',
            }}
          >
            {item.playerName || '—'}
            {suffix}
          </span>
          {cleanMin && (
            <span
              dir="ltr"
              className="font-display font-extrabold text-white/95 tabular-nums leading-tight shrink-0"
              style={{
                fontSize: scorerFontSize,
                textShadow: '0 2px 6px rgba(0, 0, 0, 0.85)',
              }}
            >
              {cleanMin}&quot;
            </span>
          )}
        </div>
      );
    };

    return (
      <div
        ref={containerRef}
        dir="ltr"
        className={`relative w-full overflow-hidden select-none ${className}`}
        style={{
          aspectRatio: cssAspectRatio,
          backgroundColor: isTransparent ? 'transparent' : '#050608',
        }}
      >
        <div
          style={{
            width: logicalW,
            height: logicalH,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            background: isTransparent ? 'transparent' : palette.bgGradient,
            filter: toneFilter,
          }}
          className="relative overflow-hidden"
        >
          {isTransparent && (
            <TransparentCheckerboardSvg
              width={logicalW}
              height={logicalH}
              isLight={false}
            />
          )}

          {/* Full-Bleed Action Photo */}
          {!isTransparent && bgPhotoUrl && (
            <img
              src={bgPhotoUrl}
              alt=""
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover object-top pointer-events-none"
              style={{
                transform: `translate(${bgOffX}%, ${bgOffY}%) scale(${bgScale})`,
                transformOrigin: 'center center',
              }}
            />
          )}

          {/* Cinematic Bottom Dark Scrim for High-Contrast Scoreboard (only over photo) */}
          {!isTransparent && bgPhotoUrl && (
            <div
              className="absolute inset-0 pointer-events-none z-10"
              style={{
                background: `linear-gradient(180deg, rgba(0,0,0,0) 36%, rgba(4,6,10,${(
                  0.38 * scrimFactor
                ).toFixed(2)}) 54%, rgba(3,5,8,${Math.min(
                  0.92,
                  0.82 * scrimFactor
                ).toFixed(2)}) 76%, rgba(2,3,5,${Math.min(
                  0.98,
                  0.96 * scrimFactor
                ).toFixed(2)}) 100%)`,
              }}
            />
          )}

          {/* Optional Brand Mark (only if user sets brandName) */}
          {config.brandName.trim() && (
            <div
              className="absolute top-4 right-4 z-20 rounded-full flex items-center justify-center px-2.5"
              style={{
                minWidth: 46,
                height: 46,
                backgroundColor: limeHex,
                color: '#08080A',
                boxShadow: '0 4px 14px rgba(0,0,0,0.45)',
              }}
            >
              <span className="font-numeric font-black text-sm leading-none tracking-tight">
                {config.brandName.trim().slice(0, 6)}
              </span>
            </div>
          )}

          {/* White Open-Bottom Rounded Bracket Frame SVG */}
          <svg
            width={logicalW}
            height={logicalH}
            viewBox={`0 0 ${logicalW} ${logicalH}`}
            className="absolute inset-0 w-full h-full pointer-events-none z-20"
            style={{ filter: 'drop-shadow(0 2px 6px rgba(0,0,0,0.6))' }}
          >
            {/* Left Side + Top-Left Corner to Center Gap */}
            <path
              d={`M ${fL} ${logicalH + 4} L ${fL} ${frameTopY + frameRadius} Q ${fL} ${frameTopY} ${
                fL + frameRadius
              } ${frameTopY} L ${gapL} ${frameTopY}`}
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            {/* Center Gap to Top-Right Corner + Right Side */}
            <path
              d={`M ${gapR} ${frameTopY} L ${fR - frameRadius} ${frameTopY} Q ${fR} ${frameTopY} ${fR} ${
                frameTopY + frameRadius
              } L ${fR} ${logicalH + 4}`}
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </svg>

          {/* Competition Logo (or Fallback Text) Centered in Top-Border Gap */}
          <div
            className="absolute z-30 flex items-center justify-center pointer-events-none"
            style={{
              left: 0,
              right: 0,
              top: compLogoProxied
                ? frameTopY - compLogoH / 2
                : frameTopY - compFontSize * 0.62,
              height: compLogoProxied ? compLogoH : undefined,
            }}
          >
            {compLogoProxied ? (
              <img
                src={compLogoProxied}
                alt={compText}
                referrerPolicy="no-referrer"
                className="object-contain"
                style={{
                  maxWidth: compLogoMaxW,
                  maxHeight: compLogoH,
                  filter:
                    'drop-shadow(0 3px 10px rgba(0, 0, 0, 0.88)) drop-shadow(0 0 6px rgba(255, 255, 255, 0.18))',
                }}
              />
            ) : (
              <span
                className="font-numeric font-black italic uppercase leading-none tracking-wider"
                style={{
                  fontSize: compFontSize,
                  color: limeHex,
                  textShadow: '0 2px 10px rgba(0, 0, 0, 0.8)',
                }}
              >
                {compText}
              </span>
            )}
          </div>

          {/* Scoreboard + Scorers Aligned Container */}
          {(() => {
            const ftAlign = getInnerAlignTransform(
              config.contentAlign,
              logicalW,
              logicalH,
              0.84,
              fL + 4
            );
            return (
              <div
                className="absolute inset-0 z-30"
                style={
                  ftAlign.scale !== 1
                    ? {
                        transform: `translate(${ftAlign.tx}px, ${ftAlign.ty}px) scale(${ftAlign.scale})`,
                        transformOrigin: 'top left',
                      }
                    : undefined
                }
              >
          {/* Scoreboard Row: [Left Crest] [1 - 3] [Right Crest] */}
          <div
            dir="ltr"
            className="absolute z-30 flex items-center justify-between"
            style={{
              left: fL + 16,
              right: fL + 16,
              top: scoreRowTop,
              height: crestSize,
            }}
          >
            {renderResultCrest(awayLogoProxied, awayFlagResolved, res.awayTeamName)}

            <div
              className="flex-1 flex items-center justify-center px-2"
              style={{ transform: 'skewX(-10deg)' }}
            >
              <span
                className="font-numeric font-black tabular-nums leading-none whitespace-nowrap"
                style={{
                  fontSize: scoreFontSize,
                  color: limeHex,
                  letterSpacing: '0.02em',
                  textShadow: '0 6px 18px rgba(0, 0, 0, 0.72)',
                }}
              >
                {toLatinDigits(res.awayScore)} - {toLatinDigits(res.homeScore)}
              </span>
            </div>

            {renderResultCrest(homeLogoProxied, homeFlagResolved, res.homeTeamName)}
          </div>

          {/* Two-Column Goalscorers & Match Events List */}
          <div
            dir="ltr"
            className="absolute z-30 grid grid-cols-2 gap-3"
            style={{
              left: fL + 14,
              right: fL + 14,
              top: scoreRowTop + crestSize + (isSquare ? 14 : 20),
              bottom: 14,
            }}
          >
            {/* Left Column: Away Team Scorers */}
            <div className="flex flex-col items-center justify-start gap-2 overflow-hidden">
              {res.awayScorers.map((item) => renderScorerRow(item, 'left'))}
            </div>

            {/* Right Column: Home Team Scorers */}
            <div className="flex flex-col items-end justify-start gap-2 overflow-hidden pr-1">
              {res.homeScorers.map((item) => renderScorerRow(item, 'right'))}
            </div>
          </div>

          {/* Optional Social Handle */}
          {config.socialHandle.trim() && (
            <div
              dir="ltr"
              className="absolute bottom-2 left-1/2 -translate-x-1/2 z-30 font-numeric font-bold"
              style={{
                fontSize: 11.5,
                color: 'rgba(255, 255, 255, 0.68)',
                textShadow: '0 1px 4px rgba(0,0,0,0.8)',
              }}
            >
              @{config.socialHandle.trim().replace(/^@/, '')}
            </div>
          )}
              </div>
            );
          })()}
        </div>
      </div>
    );
  }

  if (config.template === 'purple-gold-matchday') {
    const visibleFixtures = config.matches.slice(0, 4);
    const n = Math.max(1, visibleFixtures.length);
    const topPad = isStory ? 22 : n >= 3 ? 10 : 14;
    const bottomPad = isStory ? 12 : 0;
    const headerBannerH = isSquare && n >= 3 ? 30 : n >= 3 ? 32 : 34;
    const headerGap = n >= 3 ? 4 : 6;
    const availH = logicalH - topPad - headerBannerH - headerGap - bottomPad;
    const maxRowH = isStory ? 440 : isSquare ? 360 : 390;
    const rowH = Math.max(116, Math.min(maxRowH, Math.floor(availH / n)));
    const flagSize = Math.round((isStory ? 92 : isSquare ? 72 : 90) * logoScale);
    const vsSize = Math.round(flagSize * 0.43);
    const isCompactDate = n > 2;
    const datePillH = isCompactDate
      ? isSquare
        ? 19
        : 22
      : isSquare
        ? 26
        : 31;
    const datePillW = isCompactDate
      ? isSquare
        ? 140
        : 156
      : isSquare
        ? 182
        : 204;
    const dateFontSize = isCompactDate
      ? isSquare
        ? 12
        : 13.5
      : isSquare
        ? 15
        : 17;
    const datePillRadius = isCompactDate ? 5 : 7;
    const stageW = Math.round(logicalW * 0.61);
    const teamColW = isSquare ? 94 : 114;
    const centerSlotW = isSquare ? 72 : 74;
    const centerTextMaxW = isSquare ? 86 : 92;
    const useCompactCenterTime = rowH < 225;
    const roundInsideCenter = useCompactCenterTime && rowH < 185;
    const teamNameGap = roundInsideCenter
      ? isSquare
        ? 6
        : 7
      : useCompactCenterTime
        ? 9
        : 11;
    const roundFontSize = roundInsideCenter
      ? 11
      : Math.round(Math.max(13, Math.min(18, rowH * 0.062)));
    const teamFontSize = useCompactCenterTime
      ? isSquare
        ? 10.5
        : 12
      : Math.round(Math.max(12, Math.min(15, rowH * 0.048)));
    const timeFontSize = useCompactCenterTime
      ? isSquare
        ? 21
        : 25
      : Math.round(Math.max(24, Math.min(31, rowH * 0.1)));
    const tzFontSize = useCompactCenterTime
      ? 9.5
      : Math.round(Math.max(10, Math.min(12.5, rowH * 0.04)));
    const dividerH = 3.5;

    return (
      <div
        ref={containerRef}
        dir="ltr"
        className={`relative w-full overflow-hidden select-none ${className}`}
        style={{
          aspectRatio: cssAspectRatio,
          backgroundColor: palette.bgBase,
        }}
      >
        <div
          style={{
            width: logicalW,
            height: logicalH,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            background: palette.bgGradient,
            filter: toneFilter,
          }}
          className="relative overflow-hidden"
        >
          {isTransparent && (
            <TransparentCheckerboardSvg
              width={logicalW}
              height={logicalH}
              isLight={palette.isLight}
            />
          )}

          {shouldShowBackdrop && palette.backdropImage && (
            <img
              src={palette.backdropImage}
              alt=""
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover pointer-events-none"
              style={{ opacity: palette.backdropOpacity }}
            />
          )}

          <div
            dir="ltr"
            className="relative z-10 flex flex-col h-full"
            style={{
              paddingTop: topPad,
              paddingBottom: bottomPad,
            }}
          >
            {/* Top Centered Golden-Yellow Tournament Title Pill */}
            <header
              className="relative z-30 flex items-center justify-center shrink-0 px-4"
              style={{ height: headerBannerH, marginBottom: headerGap }}
            >
              <div
                className="inline-flex items-center justify-center px-6 rounded-[7px] shadow-md max-w-[480px]"
                style={{
                  height: headerBannerH,
                  minWidth: 260,
                  backgroundColor: palette.accent,
                }}
              >
                <h1
                  dir="rtl"
                  className="font-display font-black leading-none truncate text-center"
                  style={{
                    fontSize: isSquare && n >= 3 ? 17 : 21,
                    color: palette.accentTextOnFill,
                  }}
                >
                  {(config.tournamentTitle || config.kickerTitle || 'جدول المباريات').trim()}
                </h1>
              </div>
            </header>

            {/* Stacked Match Sections */}
            <main className="relative z-10 flex-1 flex flex-col justify-center overflow-visible">
              {visibleFixtures.map((match, matchIdx) => {
                const isLast = matchIdx === visibleFixtures.length - 1;
                const portraitUrl =
                  match.awayPlayerUrl ||
                  match.homePlayerUrl ||
                  (match.portraitSource === 'custom' && match.customPortraitUrl
                    ? match.customPortraitUrl
                    : '');
                const hasPortrait = Boolean(portraitUrl);
                const playerW = Math.round(
                  Math.min(logicalW * 0.54, Math.max(165, rowH * 0.98))
                );
                const playerH = Math.round(rowH * 1.13);
                const playerClipW = Math.round(logicalW * 0.62);
                const playerClipH = Math.round(rowH * 1.35);
                const pTransform = match.homePlayerTransform;
                const pScale = (config.purplePlayerScale ?? 1) * (pTransform?.scale ?? 1);
                const pTx = pTransform?.x ?? 0;
                const pTy = pTransform?.y ?? 0;
                const pFlipX = Boolean(pTransform?.flipX);
                const hasScore =
                  typeof match.homeScore === 'number' &&
                  typeof match.awayScore === 'number';
                const roundLabel = toLatinDigits(
                  (match.roundLabel || config.roundHeading || '').trim()
                );
                const dateLabel = toLatinDigits(
                  (
                    match.matchDate ||
                    config.dateHeading ||
                    (config.lang === 'fr' ? "Aujourd'hui" : 'اليوم')
                  ).trim()
                );
                const tzText = config.timezoneNote.trim();
                const timeSubText =
                  hasScore && match.statusLabelAr ? match.statusLabelAr : tzText;

                return (
                  <section
                    key={match.id}
                    className="relative w-full shrink-0 overflow-visible"
                    style={{ height: rowH, zIndex: 10 + matchIdx }}
                  >
                    {/* Player Cutout (extra large, clipped flush on bottom divider; mirrors left when content is right) */}
                    {hasPortrait && portraitUrl && (
                      <div
                        className={`absolute pointer-events-none overflow-hidden ${
                          config.contentAlign === 'right' ? 'left-0' : 'right-0'
                        }`}
                        style={{
                          bottom: isLast ? 0 : dividerH - 0.5,
                          width: playerClipW,
                          height: playerClipH,
                          zIndex: 5,
                        }}
                      >
                        <img
                          src={portraitUrl}
                          alt=""
                          referrerPolicy="no-referrer"
                          className={`absolute bottom-0 pointer-events-none object-contain object-bottom drop-shadow-[0_10px_20px_rgba(0,0,0,0.65)] ${
                            config.contentAlign === 'right' ? 'left-0' : 'right-0'
                          }`}
                          style={{
                            width: playerW,
                            height: playerH,
                            transformOrigin: 'bottom center',
                            transform: `translate(${pTx}px, ${-pTy}px) scale(${pFlipX ? -pScale : pScale}, ${pScale})`,
                          }}
                        />
                      </div>
                    )}

                    {/* Per-Player TV Channel Logo + Commentator Badge underneath each player (optional) */}
                    {(() => {
                      const rowBroadcaster = isChannelBadgeEnabled(config)
                        ? (match.broadcaster || '').trim()
                        : '';
                      const rowCommentator = isCommentatorBadgeEnabled(config)
                        ? (match.commentatorName || '').trim()
                        : '';
                      if (!rowBroadcaster && !rowCommentator) return null;
                      const badgeMaxW = Math.min(184, Math.max(132, playerW - 16));
                      const rawCenterX =
                        config.contentAlign === 'right'
                          ? playerW / 2
                          : logicalW - playerW / 2;
                      const badgeCenterX = Math.max(
                        badgeMaxW / 2 + 8,
                        Math.min(logicalW - badgeMaxW / 2 - 8, rawCenterX)
                      );
                      const badgeBottom =
                        (isLast ? 0 : dividerH) + (n >= 3 ? 5 : 8);
                      return (
                        <PerPlayerBroadcastBadge
                          broadcaster={rowBroadcaster}
                          channelNumber={rowBroadcaster ? match.channelNumber : ''}
                          commentatorName={rowCommentator}
                          centerX={badgeCenterX}
                          bottom={badgeBottom}
                          maxWidth={badgeMaxW}
                          compact={n >= 3 || isSquare}
                          zIndex={25}
                        />
                      );
                    })()}

                    {/* Matchup Column (Left by default, or Center / Right) */}
                    <div
                      className="relative z-20 h-full flex flex-col items-center justify-evenly"
                      style={{
                        width: stageW,
                        marginLeft: resolveSplitContentLeft(
                          config.contentAlign,
                          logicalW,
                          stageW,
                          0
                        ),
                        paddingLeft:
                          config.contentAlign === 'center'
                            ? 9
                            : config.contentAlign === 'right'
                            ? 6
                            : 12,
                        paddingRight:
                          config.contentAlign === 'center'
                            ? 9
                            : config.contentAlign === 'right'
                            ? 12
                            : 6,
                        paddingTop: roundInsideCenter
                          ? 2
                          : Math.max(4, Math.round(rowH * 0.03)),
                        paddingBottom:
                          (isLast ? 0 : dividerH) +
                          (roundInsideCenter ? 3 : Math.max(6, Math.round(rowH * 0.04))),
                      }}
                    >
                      {/* Round Heading (on top when not inside center column) */}
                      {roundLabel && !roundInsideCenter && (
                        <div
                          dir="rtl"
                          className="font-display font-extrabold leading-tight text-center truncate max-w-full"
                          style={{
                            fontSize: roundFontSize,
                            color: palette.textPrimary,
                          }}
                        >
                          {roundLabel}
                        </div>
                      )}

                      {/* Two Flags + Fixed-Width Center Slot (constant team distance across 1..4 matches) */}
                      <div className="flex items-start justify-center w-full">
                        {/* Left Team */}
                        <div
                          className="shrink-0 flex flex-col items-center"
                          style={{ width: teamColW, gap: teamNameGap }}
                        >
                          {config.showFlags &&
                            (match.homeCustomLogo &&
                            !isCircularFlagUrl(match.homeCustomLogo) ? (
                              <div
                                className="shrink-0 flex items-center justify-center"
                                style={{ width: flagSize, height: flagSize }}
                              >
                                <img
                                  src={ensureProxiedUrl(match.homeCustomLogo)}
                                  alt=""
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-contain"
                                />
                              </div>
                            ) : (
                              <div
                                className="rounded-full p-[2px] shrink-0"
                                style={{
                                  width: flagSize,
                                  height: flagSize,
                                  backgroundColor: palette.flagRing,
                                }}
                              >
                                <div className="w-full h-full rounded-full overflow-hidden">
                                  <TeamFlagSvg
                                    flag={match.homeFlag}
                                    customUrl={ensureProxiedUrl(match.homeCustomLogo)}
                                    className="w-full h-full"
                                  />
                                </div>
                              </div>
                            ))}
                          <span
                            dir="rtl"
                            className="font-display font-extrabold leading-tight text-center truncate max-w-full"
                            style={{
                              fontSize: teamFontSize,
                              color: palette.textPrimary,
                            }}
                          >
                            {formatPosterTeamName(match.homeTeam)}
                          </span>
                        </div>

                        {/* Center Slot: Always fixed width (centerSlotW) so distance between teams never changes */}
                        {useCompactCenterTime ? (
                          <div
                            className="shrink-0 flex flex-col items-center justify-center leading-none overflow-visible"
                            style={{
                              width: centerSlotW,
                              minHeight: config.showFlags ? flagSize : 36,
                            }}
                          >
                            {roundLabel && roundInsideCenter && (
                              <span
                                dir="rtl"
                                className="font-display font-extrabold leading-tight text-center truncate mb-1"
                                style={{
                                  maxWidth: centerTextMaxW,
                                  fontSize: roundFontSize,
                                  color: palette.textPrimary,
                                }}
                              >
                                {roundLabel}
                              </span>
                            )}
                            <span
                              dir="ltr"
                              className="font-numeric font-black tabular-nums leading-none whitespace-nowrap"
                              style={{
                                fontSize: timeFontSize,
                                color: palette.accent,
                              }}
                            >
                              {hasScore
                                ? `${match.homeScore} - ${match.awayScore}`
                                : toLatinDigits(match.kickoffTime)}
                            </span>
                            {timeSubText && (
                              <span
                                dir="rtl"
                                className="font-display font-bold mt-1 leading-tight text-center truncate"
                                style={{
                                  maxWidth: centerTextMaxW,
                                  fontSize: tzFontSize,
                                  color: palette.textPrimary,
                                }}
                              >
                                {timeSubText}
                              </span>
                            )}
                          </div>
                        ) : (
                          <div
                            className="shrink-0 flex items-center justify-center"
                            style={{
                              width: centerSlotW,
                              height: config.showFlags ? flagSize : 32,
                            }}
                          >
                            <svg
                              width={vsSize}
                              height={vsSize}
                              viewBox="0 0 64 64"
                              fill="none"
                              aria-hidden="true"
                            >
                              <path
                                d="M12 22 A24 24 0 0 1 51 19"
                                stroke="#FFFFFF"
                                strokeWidth="3.2"
                                strokeLinecap="round"
                              />
                              <path
                                d="M52 42 A24 24 0 0 1 13 45"
                                stroke="#FFFFFF"
                                strokeWidth="3.2"
                                strokeLinecap="round"
                              />
                              <path
                                d="M14 48 L49 15"
                                stroke="#FFFFFF"
                                strokeWidth="2.8"
                                strokeLinecap="round"
                              />
                              <text
                                x="23"
                                y="35"
                                textAnchor="middle"
                                fill="#FFFFFF"
                                fontFamily="Georgia, serif"
                                fontWeight="900"
                                fontStyle="italic"
                                fontSize="21"
                              >
                                V
                              </text>
                              <text
                                x="41"
                                y="45"
                                textAnchor="middle"
                                fill="#FFFFFF"
                                fontFamily="Georgia, serif"
                                fontWeight="900"
                                fontStyle="italic"
                                fontSize="21"
                              >
                                S
                              </text>
                            </svg>
                          </div>
                        )}

                        {/* Right Team */}
                        <div
                          className="shrink-0 flex flex-col items-center"
                          style={{ width: teamColW, gap: teamNameGap }}
                        >
                          {config.showFlags &&
                            (match.awayCustomLogo &&
                            !isCircularFlagUrl(match.awayCustomLogo) ? (
                              <div
                                className="shrink-0 flex items-center justify-center"
                                style={{ width: flagSize, height: flagSize }}
                              >
                                <img
                                  src={ensureProxiedUrl(match.awayCustomLogo)}
                                  alt=""
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-contain"
                                />
                              </div>
                            ) : (
                              <div
                                className="rounded-full p-[2px] shrink-0"
                                style={{
                                  width: flagSize,
                                  height: flagSize,
                                  backgroundColor: palette.flagRing,
                                }}
                              >
                                <div className="w-full h-full rounded-full overflow-hidden">
                                  <TeamFlagSvg
                                    flag={match.awayFlag}
                                    customUrl={ensureProxiedUrl(match.awayCustomLogo)}
                                    className="w-full h-full"
                                  />
                                </div>
                              </div>
                            ))}
                          <span
                            dir="rtl"
                            className="font-display font-extrabold leading-tight text-center truncate max-w-full"
                            style={{
                              fontSize: teamFontSize,
                              color: palette.textPrimary,
                            }}
                          >
                            {formatPosterTeamName(match.awayTeam)}
                          </span>
                        </div>
                      </div>

                      {/* Kickoff Time / Score + Timezone Note (below logos in standard 1-2 match mode) */}
                      {!useCompactCenterTime && (
                        <div className="flex flex-col items-center justify-center leading-none">
                          <span
                            dir="ltr"
                            className="font-numeric font-black tabular-nums leading-none"
                            style={{
                              fontSize: timeFontSize,
                              color: palette.accent,
                            }}
                          >
                            {hasScore
                              ? `${match.homeScore} - ${match.awayScore}`
                              : toLatinDigits(match.kickoffTime)}
                          </span>
                          {timeSubText && (
                            <span
                              dir="rtl"
                              className="font-display font-bold mt-1 leading-tight text-center"
                              style={{
                                fontSize: tzFontSize,
                                color: palette.textPrimary,
                              }}
                            >
                              {timeSubText}
                            </span>
                          )}
                        </div>
                      )}

                      {/* Emerald-Green Rounded Date Pill (larger for 1–2 matches, compact for 3–4 matches) */}
                      <div
                        className="inline-flex items-center justify-center px-2.5 shrink-0 shadow-md"
                        style={{
                          height: datePillH,
                          width: datePillW,
                          maxWidth: '92%',
                          borderRadius: datePillRadius,
                          backgroundColor: palette.channelBg,
                        }}
                      >
                        <span
                          dir="rtl"
                          className="font-display font-extrabold leading-none truncate text-center"
                          style={{
                            fontSize: dateFontSize,
                            color: palette.channelText,
                          }}
                        >
                          {dateLabel}
                        </span>
                      </div>
                    </div>

                    {/* Full-Width Pure White Horizontal Divider Between Stacked Matches */}
                    {!isLast && (
                      <div
                        className="absolute left-0 right-0 bottom-0"
                        style={{
                          height: dividerH,
                          backgroundColor: palette.divider,
                          zIndex: 8,
                        }}
                      />
                    )}
                  </section>
                );
              })}
            </main>
          </div>
        </div>
      </div>
    );
  }

  if (config.template === 'serie-a-fixtures') {
    const visibleFixtures = config.matches.slice(0, 10);
    const getMatchDateLabel = (m: MatchItem) =>
      toLatinDigits(
        (m.matchDate || config.dateHeading || (config.lang === 'fr' ? "Aujourd'hui" : 'اليوم')).trim()
      );

    const dateGroups: Array<{ dateLabel: string; items: MatchItem[] }> = [];
    for (const m of visibleFixtures) {
      const label = getMatchDateLabel(m);
      const existing = dateGroups.find((g) => g.dateLabel === label);
      if (existing) existing.items.push(m);
      else dateGroups.push({ dateLabel: label, items: [m] });
    }

    const hasMultipleDates = dateGroups.length > 1;
    const singleDateLabel = dateGroups[0]?.dateLabel || toLatinDigits(config.dateHeading);

    const n = visibleFixtures.length;
    const g = dateGroups.length;
    const padTopPx = isStory ? 30 : 22;
    const padBottomPx = isStory ? 26 : 18;
    const availH = logicalH - padTopPx - 80 - padBottomPx - 30;

    let rowH: number;
    let rowGap: number;
    let groupGap = 8;
    let dateHeaderH = 22;
    let headerBottomGap = 4;

    if (hasMultipleDates) {
      dateHeaderH = isSquare && n + g > 10 ? 18 : n + g > 12 ? 20 : 24;
      headerBottomGap = isSquare && n + g > 10 ? 2 : 4;
      rowGap = isSquare ? (n + g > 10 ? 3 : 4) : n > 6 ? 5 : isStory ? 10 : 7;
      groupGap = isSquare ? (n + g > 10 ? 4 : 6) : n > 6 ? 7 : isStory ? 12 : 9;
      const totalFixed =
        g * (dateHeaderH + headerBottomGap) +
        Math.max(0, g - 1) * groupGap +
        Math.max(0, n - g) * rowGap;
      const maxRowH = Math.floor((availH - totalFixed) / Math.max(1, n));
      const desiredRowH = isSquare
        ? n > 6
          ? 30
          : 42
        : n > 6
        ? isStory
          ? 52
          : 36
        : isStory
        ? 70
        : 52;
      rowH = Math.max(20, Math.min(desiredRowH, maxRowH));
    } else {
      const compact = visibleFixtures.length > 6 || isSquare;
      rowH = isSquare
        ? visibleFixtures.length > 6
          ? 29
          : 40
        : compact
        ? isStory
          ? 54
          : 36
        : isStory
        ? 74
        : 54;
      rowGap = isSquare
        ? 4
        : compact
        ? isStory
          ? 8
          : 5
        : isStory
        ? 12
        : 8;
    }

    const flagSize = Math.max(12, Math.min(Math.round(rowH * 0.96), Math.round(Math.min(30, Math.max(16, Math.round(rowH * 0.72))) * logoScale)));
    const teamFontSize = Math.min(16, Math.max(11, Math.round(rowH * 0.4)));
    const timeFontSize = Math.min(19, Math.max(13, Math.round(rowH * 0.52)));

    return (
      <div
        ref={containerRef}
        dir="ltr"
        className={`relative w-full overflow-hidden select-none ${className}`}
        style={{
          aspectRatio: cssAspectRatio,
          backgroundColor: palette.bgBase,
        }}
      >
        <div
          style={{
            width: logicalW,
            height: logicalH,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            background: palette.bgGradient,
            filter: toneFilter,
          }}
          className="relative overflow-hidden"
        >
          {isTransparent && (
            <TransparentCheckerboardSvg
              width={logicalW}
              height={logicalH}
              isLight={palette.isLight}
            />
          )}
          {/* Subtle Night Stadium Crowd / Custom Backdrop */}
          {shouldShowBackdrop && palette.backdropImage && (
            <img
              src={palette.backdropImage}
              alt=""
              referrerPolicy="no-referrer"
              className={`absolute inset-0 w-full h-full object-cover pointer-events-none ${
                isCustomBackdrop ? '' : 'scale-125'
              }`}
              style={{
                opacity: palette.backdropOpacity,
                mixBlendMode: isCustomBackdrop
                  ? 'normal'
                  : palette.isLight
                  ? 'multiply'
                  : 'screen',
                filter: isCustomBackdrop
                  ? undefined
                  : 'contrast(1.1) saturate(0.65)',
              }}
            />
          )}

          {/* Subtle Watermark */}
          {config.showWatermark && (config.leagueBadgeText || config.brandName).trim() && (
            <div
              className="absolute inset-0 pointer-events-none flex items-center justify-center overflow-hidden"
              style={{ opacity: palette.isLight ? 0.035 : 0.04 }}
            >
              <div
                className="font-numeric font-extrabold tracking-widest uppercase -rotate-12 whitespace-nowrap"
                style={{ fontSize: 120, color: palette.textPrimary }}
              >
                {(config.leagueBadgeText || config.brandName).trim()}
              </div>
            </div>
          )}

          <div
            dir="rtl"
            className="relative z-10 flex flex-col justify-between h-full"
            style={(() => {
              const sAlign = getInnerAlignTransform(
                config.contentAlign,
                logicalW,
                logicalH,
                0.84,
                12
              );
              return {
                padding: isStory ? '30px 26px 26px' : '22px 26px 18px',
                ...(sAlign.scale !== 1
                  ? {
                      transform: `translate(${sAlign.tx}px, ${sAlign.ty}px) scale(${sAlign.scale})`,
                      transformOrigin: 'top left',
                    }
                  : {}),
              };
            })()}
          >
            {/* Top Header Row: Brand Handle (Right) — Title & Round (Center) — League Ribbon (Left) */}
            <header className="relative flex items-start justify-between gap-3 pb-3">
              {/* Brand / Account Mark (Right in RTL) */}
              <div className="flex flex-col items-start gap-0.5 pt-1 min-w-[92px]">
                {config.brandName.trim() && (
                  <span
                    className="font-display font-extrabold text-sm leading-none"
                    style={{ color: palette.textPrimary }}
                  >
                    {config.brandName.trim()}
                  </span>
                )}
                {config.socialHandle.trim() && (
                  <span
                    className="font-mono-tabular text-[11px] font-medium"
                    style={{ color: palette.accent }}
                    dir="ltr"
                  >
                    @{config.socialHandle.trim()}
                  </span>
                )}
              </div>

              {/* Centered League Title & Round */}
              <div className="flex flex-col items-center text-center pt-1">
                <h1
                  className="font-display font-black leading-tight tracking-tight"
                  style={{ fontSize: 28, color: palette.textPrimary }}
                >
                  {config.tournamentTitle}
                </h1>
                <span
                  className="font-display font-bold text-base mt-0.5"
                  style={{ color: palette.accent }}
                >
                  {config.roundHeading}
                </span>
              </div>

              {/* Vertical League Ribbon Emblem (Left in RTL, larger & sharper) */}
              <div className="min-w-[96px] flex justify-end">
                {(config.leagueLogo || config.leagueBadgeText.trim()) && (
                  <div
                    className="px-3.5 py-2.5 rounded-b-2xl flex flex-col items-center justify-center shadow-lg -mt-6 min-w-[82px]"
                    style={{
                      background: `linear-gradient(180deg, ${palette.accent} 0%, #0284C7 100%)`,
                    }}
                  >
                    {config.leagueLogo && (
                      <img
                        src={ensureProxiedUrl(config.leagueLogo)}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 object-contain"
                      />
                    )}
                    {config.leagueBadgeText.trim() && (
                      <span
                        className="font-numeric font-extrabold text-[10px] tracking-widest text-[#04264C] mt-1.5 max-w-[74px] truncate"
                        dir="ltr"
                      >
                        {config.leagueBadgeText.trim()}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </header>

            {/* Single Date Bar Anchor (shown when all selected matches share one date) */}
            {!hasMultipleDates && (
              <div className="flex items-center justify-center mb-2">
                <div
                  className="px-6 py-1.5 rounded-t-lg font-display font-bold text-xs tracking-wide border-b-2"
                  style={{
                    backgroundColor: palette.isLight
                      ? 'rgba(2, 132, 199, 0.14)'
                      : 'rgba(2, 132, 199, 0.35)',
                    borderColor: palette.accent,
                    color: palette.textPrimary,
                  }}
                >
                  {singleDateLabel}
                </div>
              </div>
            )}

            {/* Clean Architectural Fixtures List */}
            <main
              className="flex-1 flex flex-col justify-center"
              style={{ gap: hasMultipleDates ? groupGap : rowGap }}
            >
              {(hasMultipleDates
                ? dateGroups
                : [{ dateLabel: singleDateLabel, items: visibleFixtures }]
              ).map((grp, grpIdx) => {
                const baseIdx = hasMultipleDates
                  ? dateGroups
                      .slice(0, grpIdx)
                      .reduce((acc, prev) => acc + prev.items.length, 0)
                  : 0;
                return (
                  <div
                    key={`${grp.dateLabel}-${grpIdx}`}
                    className="flex flex-col"
                    style={{ gap: hasMultipleDates ? headerBottomGap : rowGap }}
                  >
                    {hasMultipleDates && (
                      <div className="flex items-center justify-center">
                        <div
                          className="px-5 rounded-t-lg font-display font-bold tracking-wide border-b-2 flex items-center justify-center"
                          style={{
                            height: dateHeaderH,
                            fontSize: dateHeaderH <= 18 ? 10 : 11.5,
                            backgroundColor: palette.isLight
                              ? 'rgba(2, 132, 199, 0.14)'
                              : 'rgba(2, 132, 199, 0.35)',
                            borderColor: palette.accent,
                            color: palette.textPrimary,
                          }}
                        >
                          {grp.dateLabel}
                        </div>
                      </div>
                    )}

                    <div className="flex flex-col" style={{ gap: rowGap }}>
                    {grp.items.map((match, itemIdx) => {
                      const idx = baseIdx + itemIdx;
                      return (
                        <div
                          key={match.id}
                          className="relative flex items-center justify-between rounded-lg overflow-hidden shadow-sm"
                          style={{
                            height: rowH,
                            backgroundColor:
                              idx % 2 === 0
                                ? 'rgba(255, 255, 255, 0.96)'
                                : 'rgba(241, 245, 249, 0.92)',
                            border: '1px solid rgba(255, 255, 255, 0.25)',
                          }}
                        >
                          {/* Home Team (Right in RTL) */}
                          <div className="flex-1 flex items-center justify-end gap-2.5 px-3.5 min-w-0">
                            <span
                              className="font-display font-extrabold text-[#062446] truncate"
                              style={{ fontSize: teamFontSize }}
                            >
                              {formatPosterTeamName(match.homeTeam)}
                            </span>
                            {config.showFlags && (
                              <div
                                className={`shrink-0 flex items-center justify-center ${
                                  !match.homeCustomLogo ||
                                  isCircularFlagUrl(match.homeCustomLogo)
                                    ? 'rounded-full overflow-hidden border'
                                    : ''
                                }`}
                                style={{
                                  width: flagSize,
                                  height: flagSize,
                                  borderColor:
                                    !match.homeCustomLogo ||
                                    isCircularFlagUrl(match.homeCustomLogo)
                                      ? palette.flagRing
                                      : undefined,
                                }}
                              >
                                <TeamFlagSvg
                                  flag={match.homeFlag}
                                  customUrl={ensureProxiedUrl(match.homeCustomLogo)}
                                  className="w-full h-full"
                                />
                              </div>
                            )}
                          </div>

                          {/* Center Kickoff Time / Score Core */}
                          <div
                            className="h-full flex flex-col items-center justify-center shrink-0 px-3"
                            style={{
                              minWidth: 74,
                              background:
                                'linear-gradient(180deg, #0284C7 0%, #0369A1 100%)',
                            }}
                          >
                            <span
                              className="font-numeric font-extrabold text-white tracking-wide leading-none"
                              style={{ fontSize: timeFontSize }}
                              dir="ltr"
                            >
                              {typeof match.homeScore === 'number' &&
                              typeof match.awayScore === 'number'
                                ? `${match.awayScore} - ${match.homeScore}`
                                : match.kickoffTime}
                            </span>
                          </div>

                          {/* Away Team (Left in RTL) */}
                          <div className="flex-1 flex items-center justify-start gap-2.5 px-3.5 min-w-0">
                            {config.showFlags && (
                              <div
                                className={`shrink-0 flex items-center justify-center ${
                                  !match.awayCustomLogo ||
                                  isCircularFlagUrl(match.awayCustomLogo)
                                    ? 'rounded-full overflow-hidden border'
                                    : ''
                                }`}
                                style={{
                                  width: flagSize,
                                  height: flagSize,
                                  borderColor:
                                    !match.awayCustomLogo ||
                                    isCircularFlagUrl(match.awayCustomLogo)
                                      ? palette.flagRing
                                      : undefined,
                                }}
                              >
                                <TeamFlagSvg
                                  flag={match.awayFlag}
                                  customUrl={ensureProxiedUrl(match.awayCustomLogo)}
                                  className="w-full h-full"
                                />
                              </div>
                            )}
                            <span
                              className="font-display font-extrabold text-[#062446] truncate"
                              style={{ fontSize: teamFontSize }}
                            >
                              {formatPosterTeamName(match.awayTeam)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                    </div>
                  </div>
                );
              })}
            </main>

            {/* Footer Bar */}
            {(config.timezoneNote.trim() || config.socialHandle.trim()) && (
              <footer
                className="flex items-center justify-between pt-3 mt-2 text-[11px]"
                style={{ borderTop: `1px solid ${palette.divider}`, color: palette.textSecondary }}
              >
                <div className="flex items-center gap-2">
                  {config.timezoneNote.trim() && (
                    <>
                      <span
                        className="inline-block w-0.5 h-3.5 rounded-full"
                        style={{ backgroundColor: palette.accent }}
                      />
                      <span className="font-body">{config.timezoneNote.trim()}</span>
                    </>
                  )}
                </div>
                {config.socialHandle.trim() && (
                  <span
                    className="font-mono-tabular font-semibold tracking-wider"
                    style={{ color: palette.accent }}
                    dir="ltr"
                  >
                    {config.socialHandle.trim()}
                  </span>
                )}
              </footer>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (config.template === 'team-results-pro') {
    const visibleResults = config.matches.slice(0, 15);
    const focusTeam = resolveFocusTeam(config);
    const isFr = config.lang === 'fr';
    const n = visibleResults.length;

    const padLeft = 12;
    const compW = 36;
    const compGap = 6;
    const pillW = 228;
    const wingW = 68;
    const scoreW = 92;
    const circleGap = 7;
    const dateBadgeW = 70;
    const hasAnyUpcoming = visibleResults.some(
      (m) => resolveMatchOutcome(m, focusTeam).outcome === 'UPCOMING'
    );
    const rightSlotW = hasAnyUpcoming ? dateBadgeW + 2 : 38;
    const resultsColW = compW + compGap + pillW + circleGap + rightSlotW;

    const padTop = isStory ? 44 : isSquare ? 14 : 26;
    const titleH = isSquare ? 34 : isStory ? 46 : 42;
    const titleGap = isSquare ? 8 : isStory ? 14 : 12;
    const padBottom = isStory ? 34 : isSquare ? 12 : 18;
    const rowGap = n >= 12 ? 4 : n >= 9 ? 5 : 7;
    const availH = logicalH - padTop - titleH - titleGap - padBottom;
    const rawRowH = Math.floor(
      (availH - Math.max(0, n - 1) * rowGap) / Math.max(1, n)
    );
    const maxRowH = isStory ? 54 : isSquare ? 44 : 46;
    const rowH = Math.max(26, Math.min(maxRowH, rawRowH));

    const crestSize = Math.max(16, Math.min(Math.round(rowH * 1.05), Math.round(Math.min(rowH - 2, 42) * logoScale)));
    const compBadgeSize = Math.min(rowH - 1, 34);
    const circleSize = Math.min(36, Math.max(24, Math.round(rowH * 0.9)));
    const scoreFontSize = Math.min(31, Math.max(20, Math.round(rowH * 0.76)));
    const dateBadgeFontSize = Math.min(15, Math.max(11, Math.round(rowH * 0.36)));

    const rawTitle = (config.tournamentTitle || '').trim();
    const hasResultsPrefix =
      rawTitle.startsWith('نتائج') ||
      rawTitle.startsWith('مباريات') ||
      rawTitle.startsWith('موعد') ||
      rawTitle.startsWith('مواعيد') ||
      rawTitle.startsWith('جدول') ||
      rawTitle.toLowerCase().startsWith('résultats') ||
      rawTitle.toLowerCase().startsWith('matchs') ||
      rawTitle.toLowerCase().startsWith('programme');
    const cleanFocusTeamName = formatPosterTeamName(focusTeam.name);
    const headerTitle = hasResultsPrefix
      ? formatPosterTeamName(rawTitle)
      : cleanFocusTeamName
      ? isFr
        ? `Résultats ${cleanFocusTeamName}`
        : `نتائج ${cleanFocusTeamName}`
      : rawTitle || (isFr ? 'Résultats' : 'نتائج الفريق');

    const getOutcomeColors = (outcome: TeamResultOutcome) => {
      if (outcome === 'W') {
        return {
          scoreGrad: 'linear-gradient(180deg, #16A324 0%, #0C7A14 100%)',
          badgeBg: '#00D820',
        };
      }
      if (outcome === 'L') {
        return {
          scoreGrad: 'linear-gradient(180deg, #F51717 0%, #C80B0B 100%)',
          badgeBg: '#F01818',
        };
      }
      if (outcome === 'D') {
        return {
          scoreGrad: 'linear-gradient(180deg, #F59E0B 0%, #C76904 100%)',
          badgeBg: '#F59E0B',
        };
      }
      return {
        scoreGrad: 'linear-gradient(180deg, #334155 0%, #1E293B 100%)',
        badgeBg: '#334155',
      };
    };

    const renderOutcomeIcon = (outcome: TeamResultOutcome, size: number) => {
      const iconSize = Math.round(size * 0.62);
      if (outcome === 'W') {
        return (
          <svg
            width={iconSize}
            height={iconSize}
            viewBox="0 0 24 24"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="4.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="20 6 9 17 4 12" />
          </svg>
        );
      }
      if (outcome === 'L') {
        return (
          <svg
            width={iconSize}
            height={iconSize}
            viewBox="0 0 24 24"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="4.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        );
      }
      if (outcome === 'D') {
        return (
          <svg
            width={iconSize}
            height={iconSize}
            viewBox="0 0 24 24"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="4.2"
            strokeLinecap="round"
          >
            <line x1="6" y1="9.5" x2="18" y2="9.5" />
            <line x1="6" y1="14.5" x2="18" y2="14.5" />
          </svg>
        );
      }
      return (
        <svg
          width={iconSize}
          height={iconSize}
          viewBox="0 0 24 24"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="12" cy="12" r="8" />
          <polyline points="12 8 12 12 15 14" />
        </svg>
      );
    };

    const playerUrl = ensureProxiedUrl(config.teamResultsPlayerUrl);
    const rawPt = config.teamResultsPlayerTransform;
    const pt = {
      scale: rawPt?.scale ?? 1,
      x: rawPt?.x ?? 0,
      y: rawPt?.y ?? 0,
      flipX: Boolean(rawPt?.flipX),
    };
    const playerBoxW = 244;
    const playerBoxH = Math.round(logicalH * 0.7);
    const playerBottom = Math.round(logicalH * 0.06);

    return (
      <div
        ref={containerRef}
        dir="ltr"
        className={`relative w-full overflow-hidden select-none ${className}`}
        style={{
          aspectRatio: cssAspectRatio,
          backgroundColor: palette.bgBase,
        }}
      >
        <div
          style={{
            width: logicalW,
            height: logicalH,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            background: palette.bgGradient,
            filter: toneFilter,
          }}
          className="relative overflow-hidden"
        >
          {isTransparent && (
            <TransparentCheckerboardSvg
              width={logicalW}
              height={logicalH}
              isLight={palette.isLight}
            />
          )}

          {shouldShowBackdrop && palette.backdropImage && (
            <img
              src={palette.backdropImage}
              alt=""
              referrerPolicy="no-referrer"
              className={`absolute inset-0 w-full h-full object-cover pointer-events-none ${
                isCustomBackdrop ? '' : 'scale-125'
              }`}
              style={{
                opacity: palette.backdropOpacity,
                mixBlendMode: isCustomBackdrop
                  ? 'normal'
                  : palette.isLight
                  ? 'multiply'
                  : 'screen',
              }}
            />
          )}

          {/* Reserved Player Cutout Stage (Empty by default; mirrors left when content is right) */}
          {playerUrl && (
            <div
              className="absolute pointer-events-none flex items-end justify-center"
              style={{
                ...(config.contentAlign === 'right'
                  ? { left: -8 }
                  : { right: -8 }),
                bottom: playerBottom,
                width: playerBoxW,
                height: playerBoxH,
                zIndex: 10,
              }}
            >
              <img
                src={playerUrl}
                alt=""
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain object-bottom"
                style={{
                  transformOrigin: 'bottom center',
                  transform: `translate(${pt.x}px, ${-pt.y}px) scale(${
                    pt.flipX ? -pt.scale : pt.scale
                  }, ${pt.scale})`,
                  filter: 'drop-shadow(0 8px 18px rgba(0, 0, 0, 0.7))',
                }}
              />
            </div>
          )}

          {/* Results Column (Left by default, or Center / Right) */}
          <div
            className="relative flex flex-col"
            style={{
              zIndex: 20,
              width: resultsColW,
              marginLeft: resolveSplitContentLeft(
                config.contentAlign,
                logicalW,
                resultsColW,
                padLeft
              ),
              paddingTop: padTop,
              paddingBottom: padBottom,
              height: logicalH,
            }}
          >
            {/* Centered Bold Arabic/French Header Title over the Pills */}
            <div
              dir="rtl"
              className="flex items-center justify-center shrink-0"
              style={{
                height: titleH,
                marginBottom: titleGap,
                paddingLeft: compW + compGap,
                paddingRight: circleGap + rightSlotW - 26,
              }}
            >
              <h1
                className="font-display font-black leading-none text-center truncate"
                style={{
                  fontSize: isSquare ? 24 : isStory ? 32 : 29,
                  color: palette.textPrimary,
                  letterSpacing: '-0.01em',
                  textShadow: palette.isLight
                    ? 'none'
                    : '0 2px 10px rgba(0, 0, 0, 0.85)',
                }}
              >
                {headerTitle}
              </h1>
            </div>

            {/* Stacked Match Result Rows */}
            <div
              dir="ltr"
              className="flex-1 flex flex-col justify-start"
              style={{ gap: rowGap }}
            >
              {visibleResults.map((match) => {
                const res = resolveMatchOutcome(match, focusTeam);
                const colors = getOutcomeColors(res.outcome);
                const hasScore =
                  typeof match.homeScore === 'number' &&
                  typeof match.awayScore === 'number';

                // Left wing = Opponent, Right wing = Focus Team (matching reference image)
                const isFocusHome = res.focusSide === 'home';
                const isFocusAway = res.focusSide === 'away';
                const leftFlag = isFocusHome ? match.awayFlag : match.homeFlag;
                const leftRawLogo = isFocusHome
                  ? match.awayCustomLogo
                  : match.homeCustomLogo;
                const rightFlag = isFocusAway
                  ? match.awayFlag
                  : isFocusHome
                  ? match.homeFlag
                  : match.awayFlag;
                const rightRawLogo = isFocusAway
                  ? match.awayCustomLogo || focusTeam.logo
                  : isFocusHome
                  ? match.homeCustomLogo || focusTeam.logo
                  : match.awayCustomLogo;

                const leftLogoUrl = ensureProxiedUrl(leftRawLogo);
                const rightLogoUrl = ensureProxiedUrl(rightRawLogo);

                const scoreText = hasScore
                  ? isFocusHome || isFocusAway
                    ? `${res.opponentScore}-${res.focusScore}`
                    : `${match.homeScore}-${match.awayScore}`
                  : toLatinDigits(match.kickoffTime) || '--:--';

                const compLogoUrl = ensureProxiedUrl(match.leagueLogo);
                const leftIsCirc = isCircularFlagUrl(leftRawLogo);
                const rightIsCirc = isCircularFlagUrl(rightRawLogo);

                return (
                  <div
                    key={match.id}
                    className="flex items-center shrink-0"
                    style={{ height: rowH }}
                  >
                    {/* Far Left: High-Contrast Competition Emblem Badge */}
                    <div
                      className="shrink-0 flex items-center justify-center"
                      style={{
                        width: compW,
                        height: rowH,
                        marginRight: compGap,
                      }}
                    >
                      {compLogoUrl ? (
                        <img
                          src={compLogoUrl}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="object-contain"
                          style={{
                            width: compBadgeSize,
                            height: compBadgeSize,
                          }}
                        />
                      ) : (
                        <svg
                          width={Math.min(30, compBadgeSize)}
                          height={Math.min(30, compBadgeSize)}
                          viewBox="0 0 24 24"
                          fill="none"
                          aria-hidden="true"
                        >
                          <circle
                            cx="12"
                            cy="12"
                            r="10.2"
                            fill="#FFFFFF"
                            stroke="#111111"
                            strokeWidth="1.2"
                          />
                          <polygon
                            points="12,7 16.2,10 14.6,15 9.4,15 7.8,10"
                            fill="#09090B"
                          />
                          <path
                            d="M12 2.2V7M20.8 8.2L16.2 10M18 19.6L14.6 15M6 19.6L9.4 15M3.2 8.2L7.8 10"
                            stroke="#09090B"
                            strokeWidth="1.4"
                            strokeLinecap="round"
                          />
                        </svg>
                      )}
                    </div>

                    {/* Center White Horizontal Pill: Opponent | Colored Score | Focus Team */}
                    <div
                      className="shrink-0 flex items-center overflow-hidden bg-white"
                      style={{
                        width: pillW,
                        height: rowH,
                        borderRadius: 8,
                        border: '1.5px solid #FFFFFF',
                        boxShadow: '0 2px 6px rgba(0, 0, 0, 0.55)',
                      }}
                    >
                      {/* Left Wing: Opponent Crest (Full Size & Crisp) */}
                      <div
                        className="shrink-0 flex items-center justify-center h-full bg-white"
                        style={{ width: wingW }}
                      >
                        {leftLogoUrl ? (
                          <img
                            src={leftLogoUrl}
                            alt=""
                            referrerPolicy="no-referrer"
                            className={
                              leftIsCirc
                                ? 'rounded-full object-cover'
                                : 'object-contain'
                            }
                            style={{ width: crestSize, height: crestSize }}
                          />
                        ) : (
                          <div
                            className="rounded-full overflow-hidden flex items-center justify-center"
                            style={{ width: crestSize, height: crestSize }}
                          >
                            <TeamFlagSvg
                              flag={leftFlag}
                              className="w-full h-full"
                            />
                          </div>
                        )}
                      </div>

                      {/* Center Colored Score Segment */}
                      <div
                        className="shrink-0 flex items-center justify-center h-full"
                        style={{
                          width: scoreW,
                          background: colors.scoreGrad,
                          borderRadius: 6,
                          borderLeft: '2px solid #09090B',
                          borderRight: '2px solid #09090B',
                        }}
                      >
                        <span
                          dir="ltr"
                          className="font-numeric font-extrabold text-white leading-none tabular-nums"
                          style={{
                            fontSize: hasScore
                              ? scoreFontSize
                              : Math.round(scoreFontSize * 0.74),
                            letterSpacing: hasScore ? '0.04em' : '0.02em',
                            textShadow:
                              '0 1.5px 2px rgba(0,0,0,0.92), 1.3px 0 0 rgba(0,0,0,0.92), -1.3px 0 0 rgba(0,0,0,0.92), 0 1.3px 0 rgba(0,0,0,0.92), 0 -1.3px 0 rgba(0,0,0,0.92)',
                          }}
                        >
                          {scoreText}
                        </span>
                      </div>

                      {/* Right Wing: Focus Team Crest (Full Size & Crisp) */}
                      <div
                        className="shrink-0 flex items-center justify-center h-full bg-white"
                        style={{ width: wingW }}
                      >
                        {rightLogoUrl ? (
                          <img
                            src={rightLogoUrl}
                            alt=""
                            referrerPolicy="no-referrer"
                            className={
                              rightIsCirc
                                ? 'rounded-full object-cover'
                                : 'object-contain'
                            }
                            style={{ width: crestSize, height: crestSize }}
                          />
                        ) : (
                          <div
                            className="rounded-full overflow-hidden flex items-center justify-center"
                            style={{ width: crestSize, height: crestSize }}
                          >
                            <TeamFlagSvg
                              flag={rightFlag}
                              className="w-full h-full"
                            />
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Far Right: Outcome Circle (W/D/L) OR Compact Match Date (DD/MM/YY) for Upcoming Fixtures */}
                    {res.outcome === 'UPCOMING' ? (
                      <div
                        dir="ltr"
                        className="shrink-0 flex items-center justify-center"
                        style={{
                          width: dateBadgeW,
                          height: circleSize,
                          marginLeft: circleGap,
                          borderRadius: 8,
                          background: colors.scoreGrad,
                          border: '1.5px solid rgba(255, 255, 255, 0.28)',
                          boxShadow: '0 2px 6px rgba(0, 0, 0, 0.55)',
                        }}
                      >
                        <span
                          className="font-numeric font-extrabold text-white leading-none tabular-nums whitespace-nowrap"
                          style={{
                            fontSize: dateBadgeFontSize,
                            letterSpacing: '0.02em',
                            textShadow:
                              '0 1px 2px rgba(0,0,0,0.9), 1px 0 0 rgba(0,0,0,0.85), -1px 0 0 rgba(0,0,0,0.85)',
                          }}
                        >
                          {formatShortMatchDate(match, config.dateHeading)}
                        </span>
                      </div>
                    ) : (
                      <div
                        className="shrink-0 rounded-full flex items-center justify-center"
                        style={{
                          width: circleSize,
                          height: circleSize,
                          marginLeft: circleGap,
                          backgroundColor: colors.badgeBg,
                          border: '1.5px solid rgba(255, 255, 255, 0.22)',
                          boxShadow: '0 2px 6px rgba(0, 0, 0, 0.55)',
                        }}
                      >
                        {renderOutcomeIcon(res.outcome, circleSize)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Optional Quiet Social Handle at Bottom Right (only if explicitly provided) */}
          {config.socialHandle.trim() && (
            <div
              className="absolute pointer-events-none font-mono-tabular font-semibold tracking-wider"
              style={{
                right: 14,
                bottom: 10,
                zIndex: 25,
                fontSize: 10.5,
                color: palette.isLight
                  ? 'rgba(24, 24, 27, 0.65)'
                  : 'rgba(255, 255, 255, 0.55)',
              }}
              dir="ltr"
            >
              @{config.socialHandle.trim()}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (config.template === 'scores-gold-strip') {
    const visibleResults = config.matches.slice(0, 15);
    const n = visibleResults.length;
    const isFr = config.lang === 'fr';
    const padLeft = isStory ? 14 : 10;
    const rowW = isSquare ? 316 : isStory ? 344 : 326;
    const padTop = isStory ? 44 : 10;
    const padBottom = isStory ? 40 : 10;
    const rowGap = n >= 12 ? 4 : n >= 9 ? 6 : 8;
    const availH = logicalH - padTop - padBottom;
    const rawRowH = Math.floor(
      (availH - Math.max(0, n - 1) * rowGap) / Math.max(1, n)
    );
    const maxRowH = isSquare ? 72 : isStory ? 96 : 82;
    const rowH = Math.max(28, Math.min(maxRowH, rawRowH));
    const stackH = n * rowH + Math.max(0, n - 1) * rowGap;
    const startY = Math.max(padTop, Math.round((logicalH - stackH) / 2));

    const badgeSize = Math.max(16, Math.min(Math.round(rowH * 1.12), Math.round(rowH * 0.78 * logoScale)));
    const scoreBoxW = Math.round(rowW * 0.305);
    const scoreBoxH = Math.round(rowH * 0.84);
    const rowRadius = Math.max(6, Math.round(rowH * 0.14));
    const scoreBoxRadius = Math.max(5, Math.round(rowH * 0.13));
    const leftSlotCenterX = Math.round(rowW * 0.148);
    const rightSlotCenterX = Math.round(rowW * 0.852);
    const goldFill = palette.accent || '#FFB800';
    const navyInk = '#081B5B';

    const rawPlayerUrl = config.teamResultsPlayerUrl
      ? ensureProxiedUrl(config.teamResultsPlayerUrl) || config.teamResultsPlayerUrl
      : '';
    const rawPt = config.teamResultsPlayerTransform;
    const playerTransform = {
      scale: rawPt?.scale ?? 1,
      x: rawPt?.x ?? 0,
      y: rawPt?.y ?? 0,
      flipX: Boolean(rawPt?.flipX),
    };

    const renderCircularBadge = (
      flag: MatchItem['homeFlag'],
      customLogo: string | undefined,
      size: number
    ) => {
      if (!config.showFlags) return null;
      const proxied = customLogo ? ensureProxiedUrl(customLogo) || customLogo : undefined;
      if (proxied) {
        const isCirc = isCircularFlagUrl(customLogo);
        return (
          <div
            className="rounded-full overflow-hidden flex items-center justify-center shrink-0"
            style={{
              width: size,
              height: size,
              backgroundColor: isCirc ? '#F8FAFC' : '#FFFFFF',
              boxShadow: 'inset 0 0 0 1px rgba(15, 23, 42, 0.08)',
              padding: isCirc ? 0 : Math.max(2, Math.round(size * 0.08)),
            }}
          >
            <img
              src={proxied}
              alt=""
              referrerPolicy="no-referrer"
              className={isCirc ? 'w-full h-full object-cover' : 'w-full h-full object-contain'}
            />
          </div>
        );
      }
      return (
        <div
          className="rounded-full overflow-hidden flex items-center justify-center shrink-0"
          style={{
            width: size,
            height: size,
            boxShadow: 'inset 0 0 0 1px rgba(15, 23, 42, 0.08)',
          }}
        >
          <TeamFlagSvg flag={flag} className="w-full h-full" />
        </div>
      );
    };

    return (
      <div
        ref={containerRef}
        dir="ltr"
        className={`relative w-full overflow-hidden select-none ${className}`}
        style={{
          aspectRatio: cssAspectRatio,
          backgroundColor: palette.bgBase,
        }}
      >
        <div
          style={{
            width: logicalW,
            height: logicalH,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            background: palette.bgGradient,
            filter: toneFilter,
          }}
          className="relative overflow-hidden"
        >
          {isTransparent && !shouldShowBackdrop && (
            <TransparentCheckerboardSvg
              width={logicalW}
              height={logicalH}
              isLight={true}
            />
          )}

          {shouldShowBackdrop && palette.backdropImage && (
            <img
              src={palette.backdropImage}
              alt=""
              referrerPolicy="no-referrer"
              className={`absolute inset-0 w-full h-full object-cover pointer-events-none ${
                isCustomBackdrop ? '' : 'scale-115'
              }`}
              style={{
                opacity: palette.backdropOpacity,
                mixBlendMode: isCustomBackdrop ? 'normal' : 'multiply',
              }}
            />
          )}

          {/* Optional Player Cutout (mirrors left when content is right) */}
          {rawPlayerUrl && (
            <div
              className="absolute pointer-events-none flex items-end justify-center"
              style={{
                ...(config.contentAlign === 'right'
                  ? { left: -6 }
                  : { right: -6 }),
                bottom: Math.round(logicalH * 0.04),
                width: Math.max(180, logicalW - padLeft - rowW + 10),
                height: Math.round(logicalH * 0.78),
                zIndex: 4,
              }}
            >
              <img
                src={rawPlayerUrl}
                alt=""
                referrerPolicy="no-referrer"
                style={{
                  maxWidth: '100%',
                  maxHeight: '100%',
                  objectFit: 'contain',
                  objectPosition: 'bottom center',
                  transform: `translate(${playerTransform.x}px, ${-playerTransform.y}px) scale(${
                    playerTransform.flipX ? -playerTransform.scale : playerTransform.scale
                  }, ${playerTransform.scale})`,
                  transformOrigin: 'bottom center',
                  filter: 'drop-shadow(0 8px 18px rgba(0, 0, 0, 0.35))',
                }}
              />
            </div>
          )}

          {/* Stacked Gold Score Strip Column (Left by default, or Center / Right) */}
          <div
            className="absolute flex flex-col"
            style={{
              left: resolveSplitContentLeft(
                config.contentAlign,
                logicalW,
                rowW,
                padLeft
              ),
              top: startY,
              width: rowW,
              gap: rowGap,
              zIndex: 12,
            }}
          >
            {n === 0 ? (
              <div
                className="flex items-center justify-center rounded-xl font-display font-bold text-center px-4"
                style={{
                  height: 84,
                  backgroundColor: 'rgba(251, 253, 252, 0.94)',
                  color: navyInk,
                  fontSize: 14,
                }}
              >
                {isFr
                  ? 'Sélectionnez des matchs pour afficher les scores'
                  : 'اختر المباريات لعرض النتائج الذهبية'}
              </div>
            ) : (
              visibleResults.map((m) => {
                const hasScore =
                  typeof m.homeScore === 'number' && typeof m.awayScore === 'number';
                const scoreText = hasScore
                  ? `${m.homeScore}-${m.awayScore}`
                  : toLatinDigits(m.kickoffTime) || 'VS';
                const scoreFontSize =
                  scoreText.length <= 3
                    ? Math.max(16, Math.round(scoreBoxH * 0.74))
                    : scoreText.length === 4
                    ? Math.max(14, Math.round(scoreBoxH * 0.6))
                    : Math.max(12, Math.round(scoreBoxH * 0.48));

                return (
                  <div
                    key={m.id}
                    className="relative w-full overflow-hidden"
                    style={{
                      height: rowH,
                      borderRadius: rowRadius,
                      backgroundColor: 'rgba(251, 253, 252, 0.94)',
                      boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04)',
                    }}
                  >
                    {/* Left Flag / Crest */}
                    <div
                      className="absolute flex items-center justify-center"
                      style={{
                        left: leftSlotCenterX - badgeSize / 2,
                        top: Math.round((rowH - badgeSize) / 2),
                        width: badgeSize,
                        height: badgeSize,
                      }}
                    >
                      {renderCircularBadge(m.homeFlag, m.homeCustomLogo, badgeSize)}
                    </div>

                    {/* Center Golden Score Pill */}
                    <div
                      dir="ltr"
                      className="absolute flex items-center justify-center"
                      style={{
                        left: Math.round((rowW - scoreBoxW) / 2),
                        top: Math.round((rowH - scoreBoxH) / 2),
                        width: scoreBoxW,
                        height: scoreBoxH,
                        borderRadius: scoreBoxRadius,
                        backgroundColor: goldFill,
                      }}
                    >
                      <span
                        style={{
                          color: navyInk,
                          fontFamily: 'Georgia, "Times New Roman", Cambria, serif',
                          fontWeight: 700,
                          fontSize: scoreFontSize,
                          lineHeight: 1,
                          letterSpacing: scoreText.length <= 3 ? '-0.02em' : '-0.03em',
                          fontVariantNumeric: 'lining-nums tabular-nums',
                          transform: 'translateY(-1px)',
                        }}
                      >
                        {scoreText}
                      </span>
                    </div>

                    {/* Right Flag / Crest */}
                    <div
                      className="absolute flex items-center justify-center"
                      style={{
                        left: rightSlotCenterX - badgeSize / 2,
                        top: Math.round((rowH - badgeSize) / 2),
                        width: badgeSize,
                        height: badgeSize,
                      }}
                    >
                      {renderCircularBadge(m.awayFlag, m.awayCustomLogo, badgeSize)}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Optional quiet social handle at bottom right */}
          {config.socialHandle.trim() && (
            <div
              className="absolute font-mono-tabular font-semibold tracking-wider pointer-events-none"
              style={{
                right: 14,
                bottom: 10,
                zIndex: 25,
                fontSize: 10.5,
                color: palette.isLight
                  ? 'rgba(8, 27, 91, 0.55)'
                  : 'rgba(255, 255, 255, 0.6)',
              }}
              dir="ltr"
            >
              @{config.socialHandle.trim()}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (config.template === 'league-standings') {
    const { rows, activeGroupName, zoneLegend } = getStandingsRenderData(config);
    const n = rows.length;
    const padX = 22;
    const padTop = isStory ? 28 : isSquare ? 16 : 20;
    const padBottom = isStory ? 22 : isSquare ? 12 : 16;
    const headerH = isSquare ? 58 : 66;
    const thH = isSquare ? 24 : 26;
    const footerH =
      zoneLegend.length > 0 ? (isSquare ? 24 : 30) : isSquare ? 14 : 18;
    const rowGap = n > 14 ? 2 : n > 10 ? 3 : 5;
    const availH =
      logicalH - padTop - headerH - 8 - thH - rowGap - footerH - padBottom;
    const rawRowH = Math.floor(
      (availH - Math.max(0, n - 1) * rowGap) / Math.max(1, n)
    );
    const maxRowH = isStory ? 52 : isSquare ? 40 : 46;
    const rowH = Math.max(16, Math.min(maxRowH, rawRowH));
    const crestSize = Math.max(10, Math.min(Math.round(rowH * 0.96), Math.round(Math.max(13, Math.min(26, Math.round(rowH * 0.72))) * logoScale)));
    const teamFont = Math.max(9.5, Math.min(13.5, Math.round(rowH * 0.44)));
    const numFont = Math.max(9.5, Math.min(13, Math.round(rowH * 0.42)));
    const isFr = config.lang === 'fr';
    const subtitleParts = [
      config.standingsTitle?.trim() || (isFr ? 'Classement' : 'جدول الترتيب'),
      activeGroupName,
      toLatinDigits(config.dateHeading),
    ].filter(Boolean);

    return (
      <div
        ref={containerRef}
        dir="ltr"
        className={`relative w-full overflow-hidden select-none ${className}`}
        style={{
          aspectRatio: cssAspectRatio,
          backgroundColor: palette.bgBase,
        }}
      >
        <div
          style={{
            width: logicalW,
            height: logicalH,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            background: palette.bgGradient,
            filter: toneFilter,
          }}
          className="relative overflow-hidden"
        >
          {isTransparent && (
            <TransparentCheckerboardSvg
              width={logicalW}
              height={logicalH}
              isLight={palette.isLight}
            />
          )}
          {/* Optional Stadium / Studio / Custom Backdrop */}
          {shouldShowBackdrop && palette.backdropImage && (
            <img
              src={palette.backdropImage}
              alt=""
              referrerPolicy="no-referrer"
              className={`absolute inset-0 w-full h-full object-cover pointer-events-none ${
                isCustomBackdrop ? '' : 'scale-115'
              }`}
              style={{
                opacity: palette.backdropOpacity,
                mixBlendMode: isCustomBackdrop
                  ? 'normal'
                  : palette.isLight
                  ? 'multiply'
                  : 'screen',
              }}
            />
          )}

          {/* Subtle Watermark */}
          {config.showWatermark &&
            (config.brandName || config.leagueBadgeText).trim() && (
              <div
                className="absolute inset-0 pointer-events-none flex items-center justify-center overflow-hidden"
                style={{ opacity: palette.isLight ? 0.03 : 0.035 }}
              >
                <div
                  className="font-numeric font-extrabold tracking-widest uppercase -rotate-12 whitespace-nowrap"
                  style={{ fontSize: 120, color: palette.textPrimary }}
                >
                  {(config.brandName || config.leagueBadgeText).trim()}
                </div>
              </div>
            )}

          <div
            dir={isFr ? 'ltr' : 'rtl'}
            className="relative z-10 flex flex-col h-full"
            style={(() => {
              const stAlign = getInnerAlignTransform(
                config.contentAlign,
                logicalW,
                logicalH,
                0.85,
                10
              );
              return {
                padding: `${padTop}px ${padX}px ${padBottom}px`,
                ...(stAlign.scale !== 1
                  ? {
                      transform: `translate(${stAlign.tx}px, ${stAlign.ty}px) scale(${stAlign.scale})`,
                      transformOrigin: 'top left',
                    }
                  : {}),
              };
            })()}
          >
            {/* Header Block */}
            <header
              className="flex items-center justify-between gap-3 shrink-0 pb-2"
              style={{
                height: headerH,
                borderBottom: `1px solid ${palette.divider}`,
              }}
            >
              <div className="flex items-center gap-3 min-w-0">
                {config.leagueLogo ? (
                  <img
                    src={ensureProxiedUrl(config.leagueLogo)}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="object-contain shrink-0"
                    style={{
                      width: isSquare ? 44 : 52,
                      height: isSquare ? 44 : 52,
                    }}
                  />
                ) : null}

                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className="inline-block w-1.5 h-4 rounded-xs shrink-0"
                      style={{ backgroundColor: palette.accent }}
                    />
                    <span
                      className="font-display font-bold truncate"
                      style={{
                        fontSize: isSquare ? 11 : 12,
                        color: palette.accent,
                      }}
                    >
                      {subtitleParts.join(' · ')}
                    </span>
                  </div>
                  <h1
                    className="font-display font-black truncate leading-tight"
                    style={{
                      fontSize: isSquare ? 20 : 23,
                      color: palette.textPrimary,
                    }}
                  >
                    {config.tournamentTitle}
                  </h1>
                </div>
              </div>

              {(config.brandName.trim() || config.socialHandle.trim()) && (
                <div className="flex flex-col items-end shrink-0">
                  {config.brandName.trim() && (
                    <span
                      className="font-display font-extrabold text-xs"
                      style={{ color: palette.textPrimary }}
                    >
                      {config.brandName.trim()}
                    </span>
                  )}
                  {config.socialHandle.trim() && (
                    <span
                      className="font-mono-tabular text-[11px] font-bold"
                      style={{ color: palette.accent }}
                      dir="ltr"
                    >
                      @{config.socialHandle.trim()}
                    </span>
                  )}
                </div>
              )}
            </header>

            {/* Standings Table Stack (Header strip anchored directly above first row) */}
            <main
              className="mt-2 flex-1 flex flex-col justify-center overflow-hidden"
              style={{ gap: rowGap }}
            >
              {/* Column Header Strip */}
              <div
                className="grid grid-cols-[28px_1fr_26px_24px_24px_24px_30px_36px] items-center gap-1 px-2 rounded-lg shrink-0 text-center font-display font-extrabold"
                style={{
                  height: thH,
                  backgroundColor: isTransparent
                    ? 'rgba(10, 18, 36, 0.90)'
                    : palette.isLight
                    ? 'rgba(20, 18, 16, 0.08)'
                    : 'rgba(255, 255, 255, 0.10)',
                  border: `1px solid ${palette.cardBorder}`,
                  color: palette.textSecondary,
                  fontSize: isSquare ? 10 : 11,
                }}
              >
                <span>#</span>
                <span className={isFr ? 'text-left pl-1' : 'text-right pr-1'}>
                  {isFr ? 'Équipe' : 'الفريق'}
                </span>
                <span>{isFr ? 'J' : 'ل'}</span>
                <span>{isFr ? 'G' : 'ف'}</span>
                <span>{isFr ? 'N' : 'ت'}</span>
                <span>{isFr ? 'P' : 'خ'}</span>
                <span>+/-</span>
                <span style={{ color: palette.accent }}>{isFr ? 'Pts' : 'ن'}</span>
              </div>

              {n === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center px-6">
                  <p
                    className="font-display font-bold text-sm"
                    style={{ color: palette.textPrimary }}
                  >
                    {isFr
                      ? 'Aucun classement sélectionné'
                      : 'لم يتم تحديد جدول ترتيب بعد'}
                  </p>
                  <p
                    className="font-body text-xs mt-1"
                    style={{ color: palette.textMuted }}
                  >
                    {isFr
                      ? 'Appuyez sur « Classement » à côté d’une ligue dans Matchs'
                      : 'اضغط على زر «تحديد الترتيب» بجانب أي دوري في قسم المباريات'}
                  </p>
                </div>
              ) : (
                rows.map((r, idx) => {
                  const zoneColor = getStandingZoneHex(r.zoneType);
                  const isEven = idx % 2 === 0;
                  const rowBg = isTransparent
                    ? isEven
                      ? 'rgba(10, 18, 36, 0.86)'
                      : 'rgba(10, 18, 36, 0.72)'
                    : palette.isLight
                    ? isEven
                      ? 'rgba(255, 255, 255, 0.85)'
                      : 'rgba(255, 255, 255, 0.62)'
                    : isEven
                    ? 'rgba(255, 255, 255, 0.075)'
                    : 'rgba(255, 255, 255, 0.04)';
                  return (
                    <div
                      key={`${r.teamId || r.teamName}-${r.rank}`}
                      className="relative grid grid-cols-[28px_1fr_26px_24px_24px_24px_30px_36px] items-center gap-1 px-2 rounded-lg text-center overflow-hidden shrink-0"
                      style={{
                        height: rowH,
                        backgroundColor: rowBg,
                        border: `1px solid ${palette.cardBorder}`,
                      }}
                    >
                      {/* Zone strip on start edge */}
                      {zoneColor !== 'transparent' && (
                        <span
                          className={`absolute top-[15%] bottom-[15%] w-[3.5px] ${
                            isFr ? 'left-0 rounded-r-full' : 'right-0 rounded-l-full'
                          }`}
                          style={{ backgroundColor: zoneColor }}
                        />
                      )}

                      <span
                        className={`font-numeric font-extrabold leading-none ${
                          isFr ? 'pl-1' : 'pr-1'
                        }`}
                        style={{
                          fontSize: numFont,
                          color:
                            r.rank <= 3
                              ? palette.accent
                              : palette.textSecondary,
                        }}
                      >
                        {r.rank}
                      </span>

                      <div
                        className={`flex items-center gap-1.5 min-w-0 ${
                          isFr ? 'pl-0.5 text-left' : 'pr-0.5 text-right'
                        }`}
                      >
                        {config.showFlags && (
                          <div
                            className={`shrink-0 flex items-center justify-center ${
                              !r.teamLogo || isCircularFlagUrl(r.teamLogo)
                                ? 'rounded-full overflow-hidden'
                                : ''
                            }`}
                            style={{
                              width: crestSize,
                              height: crestSize,
                              border:
                                !r.teamLogo || isCircularFlagUrl(r.teamLogo)
                                  ? `1px solid ${palette.flagRing}`
                                  : undefined,
                            }}
                          >
                            {r.teamLogo ? (
                              <img
                                src={ensureProxiedUrl(r.teamLogo)}
                                alt=""
                                referrerPolicy="no-referrer"
                                className={
                                  isCircularFlagUrl(r.teamLogo)
                                    ? 'w-full h-full rounded-full object-cover'
                                    : 'w-full h-full object-contain'
                                }
                              />
                            ) : (
                              <TeamFlagSvg
                                flag="neutral"
                                className="w-full h-full"
                              />
                            )}
                          </div>
                        )}
                        <span
                          className="font-display font-bold truncate leading-none"
                          style={{
                            fontSize: teamFont,
                            color: palette.textPrimary,
                          }}
                        >
                          {formatPosterTeamName(
                            isFr ? r.teamNameEn || r.teamName : r.teamName
                          )}
                        </span>
                      </div>

                      <span
                        className="font-numeric font-semibold leading-none"
                        style={{ fontSize: numFont, color: palette.textSecondary }}
                      >
                        {r.played}
                      </span>
                      <span
                        className="font-numeric font-semibold leading-none"
                        style={{
                          fontSize: numFont,
                          color: palette.isLight ? '#047857' : '#34D399',
                        }}
                      >
                        {r.won}
                      </span>
                      <span
                        className="font-numeric font-semibold leading-none"
                        style={{ fontSize: numFont, color: palette.textMuted }}
                      >
                        {r.drawn}
                      </span>
                      <span
                        className="font-numeric font-semibold leading-none"
                        style={{
                          fontSize: numFont,
                          color: palette.isLight ? '#BE123C' : '#FB7185',
                        }}
                      >
                        {r.lost}
                      </span>
                      <span
                        dir="ltr"
                        className="font-numeric font-semibold leading-none"
                        style={{ fontSize: numFont, color: palette.textSecondary }}
                      >
                        {r.goalDiff > 0 ? `+${r.goalDiff}` : r.goalDiff}
                      </span>
                      <div
                        className="h-[76%] rounded flex items-center justify-center font-numeric font-black leading-none"
                        style={{
                          fontSize: numFont + 1,
                          backgroundColor: `${palette.accent}22`,
                          color: palette.accent,
                        }}
                      >
                        {r.points}
                      </div>
                    </div>
                  );
                })
              )}
            </main>

            {/* Footer: Zone Legend & Social Handle */}
            <footer
              className="flex items-center justify-between gap-2 pt-1.5 shrink-0"
              style={{
                height: footerH,
                borderTop: `1px solid ${palette.divider}`,
              }}
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 min-w-0 overflow-hidden">
                {zoneLegend.slice(0, 4).map((z) => (
                  <div
                    key={z.label}
                    className="inline-flex items-center gap-1 min-w-0"
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: z.color }}
                    />
                    <span
                      className="font-body text-[9.5px] truncate"
                      style={{ color: palette.textMuted }}
                    >
                      {z.label}
                    </span>
                  </div>
                ))}
              </div>
              {config.socialHandle.trim() && (
                <span
                  className="font-mono-tabular font-bold text-[11px] shrink-0"
                  style={{ color: palette.accent }}
                  dir="ltr"
                >
                  @{config.socialHandle.trim()}
                </span>
              )}
            </footer>
          </div>
        </div>
      </div>
    );
  }

  if (config.template === 'standings-yellow-overlay') {
    const { rows, groupRows, activeGroupName } = getStandingsRenderData(config);
    const n = rows.length;
    const isFr = config.lang === 'fr';
    const matchBar = resolveStandingsMatchBar(config);
    const yellowBg = palette.accent;
    const headerGray = '#6D6D6D';
    const borderGray = '#A0A0A0';
    const pointsLime = '#D4FF00';
    const borderW = n > 12 ? 2 : 3;
    const padX = 18;
    const padBottom = isStory ? 44 : isSquare ? 22 : 34;
    const headerH = n <= 6 ? (isSquare ? 34 : 38) : n <= 10 ? 32 : 26;
    const scoreBarH = matchBar
      ? n <= 6
        ? isSquare
          ? 44
          : 52
        : n <= 10
        ? 42
        : 34
      : 0;
    const scoreBarGap = matchBar ? (n <= 6 ? 16 : 10) : 0;
    const topReserve =
      n <= 6
        ? isStory
          ? 240
          : isSquare
          ? 120
          : 230
        : n <= 10
        ? isStory
          ? 120
          : isSquare
          ? 30
          : 70
        : isStory
        ? 44
        : 18;
    const maxAvailForRows =
      logicalH -
      topReserve -
      scoreBarH -
      scoreBarGap -
      headerH -
      borderW * (n + 2) -
      padBottom;
    const idealRowH = n <= 5 ? (isSquare ? 44 : 50) : n <= 8 ? 42 : 34;
    const rowH = Math.max(
      18,
      Math.min(
        idealRowH,
        Math.floor(maxAvailForRows / Math.max(1, n))
      )
    );
    const tableTotalH = headerH + n * rowH + borderW * (n + 2);
    const blockTotalH = scoreBarH + scoreBarGap + tableTotalH;
    // Anchor comfortably in the lower-middle zone like the reference broadcast overlay
    const minTopY = isStory ? 30 : 14;
    const desiredTopY =
      n <= 6
        ? Math.max(minTopY, logicalH - blockTotalH - (isStory ? 110 : isSquare ? 54 : 86))
        : Math.max(minTopY, Math.floor((logicalH - blockTotalH) / 2));

    const crestSize = Math.max(12, Math.min(Math.round(rowH * 0.92), Math.round(Math.max(15, Math.min(30, Math.round(rowH * 0.62))) * logoScale)));
    const headerFont = Math.max(11, Math.min(18, Math.round(headerH * 0.46)));
    const rankFont = Math.max(11, Math.min(20, Math.round(rowH * 0.42)));
    const teamFont = Math.max(11, Math.min(19, Math.round(rowH * 0.4)));
    const numFont = Math.max(11, Math.min(19, Math.round(rowH * 0.4)));
    const ptsFont = Math.max(13, Math.min(26, Math.round(rowH * 0.56)));

    const rawCustomTitle = (config.standingsTitle || '').trim();
    const isDefaultStandingsTitle =
      !rawCustomTitle ||
      rawCustomTitle === 'جدول الترتيب' ||
      rawCustomTitle === 'Classement';
    const tourneyName = (config.tournamentTitle || '').trim();
    const tableHeadline = !isDefaultStandingsTitle
      ? rawCustomTitle
      : isFr
      ? tourneyName
        ? `Classement ${tourneyName}`
        : 'Classement'
      : tourneyName
      ? tourneyName.startsWith('ترتيب')
        ? tourneyName
        : `ترتيب ${tourneyName}`
      : 'ترتيب الدوري';
    const fullHeadline = activeGroupName
      ? `${tableHeadline} · ${activeGroupName}`
      : tableHeadline;

    const leagueLogoUrl = ensureProxiedUrl(config.leagueLogo);
    const colTemplate = isFr
      ? '10% 41.5% 15.5% 16.5% 16.5%'
      : '16.5% 16.5% 15.5% 41.5% 10%';

    return (
      <div
        ref={containerRef}
        dir="ltr"
        className={`relative w-full overflow-hidden select-none ${className}`}
        style={{
          aspectRatio: cssAspectRatio,
          backgroundColor: palette.bgBase,
        }}
      >
        <div
          style={{
            width: logicalW,
            height: logicalH,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            background: palette.bgGradient,
            filter: toneFilter,
          }}
          className="relative overflow-hidden"
        >
          {isTransparent && (
            <TransparentCheckerboardSvg
              width={logicalW}
              height={logicalH}
              isLight={palette.isLight}
            />
          )}

          {shouldShowBackdrop && palette.backdropImage && (
            <img
              src={palette.backdropImage}
              alt=""
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover pointer-events-none"
              style={{ opacity: palette.backdropOpacity }}
            />
          )}

          {/* Main Broadcast Overlay Block */}
          <div
            className="absolute flex flex-col items-center"
            style={(() => {
              const syAlign = getInnerAlignTransform(
                config.contentAlign,
                logicalW,
                logicalH,
                0.85,
                10
              );
              return {
                left: syAlign.tx,
                top: Math.round(desiredTopY * syAlign.scale + syAlign.ty),
                width: logicalW,
                paddingLeft: padX,
                paddingRight: padX,
                ...(syAlign.scale !== 1
                  ? {
                      transform: `scale(${syAlign.scale})`,
                      transformOrigin: 'top left',
                    }
                  : {}),
              };
            })()}
          >
            {/* Optional Featured Match Result Bar Above Table */}
            {matchBar && (
              <div
                className="flex items-center justify-center shrink-0"
                style={{
                  height: scoreBarH,
                  marginBottom: scoreBarGap,
                  gap: Math.round(scoreBarH * 0.2),
                }}
              >
                {/* Left Crest (Away in RTL, Home in FR) */}
                {(() => {
                  const leftLogo = ensureProxiedUrl(
                    isFr ? matchBar.homeLogo : matchBar.awayLogo
                  );
                  const rightLogo = ensureProxiedUrl(
                    isFr ? matchBar.awayLogo : matchBar.homeLogo
                  );
                  const logoBox = Math.round(scoreBarH * 0.92);
                  const scoreBoxW = Math.round(scoreBarH * 1.48);
                  const scoreFont = Math.round(scoreBarH * 0.68);
                  return (
                    <>
                      {leftLogo && (
                        <img
                          src={leftLogo}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="object-contain shrink-0"
                          style={{
                            width: logoBox,
                            height: logoBox,
                            filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.22))',
                          }}
                        />
                      )}
                      <div
                        dir="ltr"
                        className="flex items-center justify-center font-numeric font-black leading-none shrink-0"
                        style={{
                          minWidth: scoreBoxW,
                          height: scoreBarH,
                          paddingLeft: 10,
                          paddingRight: 10,
                          backgroundColor: yellowBg,
                          color: '#000000',
                          fontSize: scoreFont,
                          letterSpacing: '0.02em',
                        }}
                      >
                        {isFr
                          ? `${matchBar.homeScore} - ${matchBar.awayScore}`
                          : `${matchBar.awayScore} - ${matchBar.homeScore}`}
                      </div>
                      {rightLogo && (
                        <img
                          src={rightLogo}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="object-contain shrink-0"
                          style={{
                            width: logoBox,
                            height: logoBox,
                            filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.22))',
                          }}
                        />
                      )}
                    </>
                  );
                })()}
              </div>
            )}

            {/* Sharp Gray-Bordered Broadcast Table (border-only gridlines preserve true alpha in translucent rank boxes) */}
            {(() => {
              const cellBorderStyle: React.CSSProperties = {
                borderRight: `${borderW}px solid ${borderGray}`,
                borderBottom: `${borderW}px solid ${borderGray}`,
              };
              return (
                <div
                  className="w-full"
                  style={{
                    borderTop: `${borderW}px solid ${borderGray}`,
                    borderLeft: `${borderW}px solid ${borderGray}`,
                    display: 'flex',
                    flexDirection: 'column',
                  }}
                >
                  {/* Header Row */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: colTemplate,
                      height: headerH + borderW,
                    }}
                  >
                    {isFr ? (
                      <>
                        <div
                          className="flex items-center justify-center overflow-hidden"
                          style={{ backgroundColor: yellowBg, ...cellBorderStyle }}
                        >
                          {leagueLogoUrl ? (
                            <img
                              src={leagueLogoUrl}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="object-contain"
                              style={{
                                width: Math.round(headerH * 0.78),
                                height: Math.round(headerH * 0.78),
                              }}
                            />
                          ) : (
                            <span
                              className="font-numeric font-black text-black leading-none"
                              style={{ fontSize: Math.round(headerFont * 0.85) }}
                            >
                              #
                            </span>
                          )}
                        </div>
                        <div
                          className="flex items-center justify-center px-2 overflow-hidden"
                          style={{ backgroundColor: yellowBg, ...cellBorderStyle }}
                        >
                          <span
                            className="font-display font-black text-black truncate leading-none"
                            style={{ fontSize: headerFont }}
                          >
                            {fullHeadline}
                          </span>
                        </div>
                        <div
                          className="flex items-center justify-center"
                          style={{ backgroundColor: headerGray, ...cellBorderStyle }}
                        >
                          <span
                            className="font-display font-extrabold text-white leading-none"
                            style={{ fontSize: headerFont - 1 }}
                          >
                            J
                          </span>
                        </div>
                        <div
                          className="flex items-center justify-center"
                          style={{ backgroundColor: headerGray, ...cellBorderStyle }}
                        >
                          <span
                            className="font-display font-extrabold text-white leading-none"
                            style={{ fontSize: headerFont - 1 }}
                          >
                            Diff
                          </span>
                        </div>
                        <div
                          className="flex items-center justify-center"
                          style={{ backgroundColor: headerGray, ...cellBorderStyle }}
                        >
                          <span
                            className="font-display font-extrabold text-white leading-none"
                            style={{ fontSize: headerFont - 1 }}
                          >
                            Pts
                          </span>
                        </div>
                      </>
                    ) : (
                      <>
                        <div
                          className="flex items-center justify-center"
                          style={{ backgroundColor: headerGray, ...cellBorderStyle }}
                        >
                          <span
                            className="font-display font-extrabold text-white leading-none"
                            style={{ fontSize: headerFont - 1 }}
                          >
                            النقاط
                          </span>
                        </div>
                        <div
                          className="flex items-center justify-center"
                          style={{ backgroundColor: headerGray, ...cellBorderStyle }}
                        >
                          <span
                            className="font-display font-extrabold text-white leading-none"
                            style={{ fontSize: headerFont - 1 }}
                          >
                            فارق
                          </span>
                        </div>
                        <div
                          className="flex items-center justify-center"
                          style={{ backgroundColor: headerGray, ...cellBorderStyle }}
                        >
                          <span
                            className="font-display font-extrabold text-white leading-none"
                            style={{ fontSize: headerFont - 1 }}
                          >
                            لعب
                          </span>
                        </div>
                        <div
                          dir="rtl"
                          className="flex items-center justify-center px-2 overflow-hidden"
                          style={{ backgroundColor: yellowBg, ...cellBorderStyle }}
                        >
                          <span
                            className="font-display font-black text-black truncate leading-none"
                            style={{ fontSize: headerFont }}
                          >
                            {fullHeadline}
                          </span>
                        </div>
                        <div
                          className="flex items-center justify-center overflow-hidden"
                          style={{ backgroundColor: yellowBg, ...cellBorderStyle }}
                        >
                          {leagueLogoUrl ? (
                            <img
                              src={leagueLogoUrl}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="object-contain"
                              style={{
                                width: Math.round(headerH * 0.78),
                                height: Math.round(headerH * 0.78),
                              }}
                            />
                          ) : (
                            <span
                              className="font-numeric font-black text-black leading-none"
                              style={{ fontSize: Math.round(headerFont * 0.85) }}
                            >
                              #
                            </span>
                          )}
                        </div>
                      </>
                    )}
                  </div>

                  {/* Data Rows */}
                  {rows.length === 0 ? (
                    <div
                      className="flex items-center justify-center py-8 bg-black text-zinc-400 font-display text-sm"
                      style={cellBorderStyle}
                    >
                      {isFr
                        ? 'Aucune donnée de classement'
                        : 'اختر بطولة لجلب جدول الترتيب'}
                    </div>
                  ) : (
                    rows.map((r) => {
                      const rankStyle = getStandingsOverlayRankStyle(r, {
                        groupRows,
                        activeGroupName,
                        tournamentTitle: config.tournamentTitle,
                      });
                      const teamLogoUrl = ensureProxiedUrl(r.teamLogo);
                      const gdText = isFr
                        ? r.goalDiff > 0
                          ? `+${r.goalDiff}`
                          : String(r.goalDiff)
                        : r.goalDiff > 0
                        ? `${r.goalDiff}+`
                        : r.goalDiff < 0
                        ? `${Math.abs(r.goalDiff)}-`
                        : '0';

                      const rankCell = (
                        <div
                          className="flex items-center justify-center font-numeric font-black leading-none"
                          style={{
                            backgroundColor: rankStyle.bg,
                            color: rankStyle.text,
                            fontSize: rankFont,
                            textShadow:
                              rankStyle.text === '#FFFFFF'
                                ? '0 1px 2px rgba(0, 0, 0, 0.45)'
                                : undefined,
                            ...cellBorderStyle,
                          }}
                        >
                          {r.rank}
                        </div>
                      );

                      const clubCell = (
                        <div
                          dir={isFr ? 'ltr' : 'rtl'}
                          className="flex items-center gap-2.5 px-2.5 overflow-hidden bg-black"
                          style={cellBorderStyle}
                        >
                          {config.showFlags && teamLogoUrl && (
                            <img
                              src={teamLogoUrl}
                              alt=""
                              referrerPolicy="no-referrer"
                              className={`shrink-0 ${
                                isCircularFlagUrl(r.teamLogo)
                                  ? 'rounded-full object-cover'
                                  : 'object-contain'
                              }`}
                              style={{
                                width: crestSize,
                                height: crestSize,
                              }}
                            />
                          )}
                          <span
                            className="font-display font-extrabold text-white truncate leading-tight flex-1"
                            style={{
                              fontSize: teamFont,
                              textAlign: isFr ? 'left' : 'right',
                            }}
                          >
                            {formatPosterTeamName(
                              isFr ? r.teamNameEn || r.teamName : r.teamName
                            )}
                          </span>
                        </div>
                      );

                      const playedCell = (
                        <div
                          className="flex items-center justify-center bg-black font-numeric font-extrabold text-white leading-none"
                          style={{ fontSize: numFont, ...cellBorderStyle }}
                        >
                          {r.played}
                        </div>
                      );

                      const gdCell = (
                        <div
                          dir="ltr"
                          className="flex items-center justify-center bg-black font-numeric font-extrabold text-white leading-none"
                          style={{ fontSize: numFont, ...cellBorderStyle }}
                        >
                          {gdText}
                        </div>
                      );

                      const ptsCell = (
                        <div
                          dir="ltr"
                          className="flex items-center justify-center bg-black font-numeric font-black italic leading-none"
                          style={{
                            fontSize: ptsFont,
                            color: pointsLime,
                            ...cellBorderStyle,
                          }}
                        >
                          {r.points}
                        </div>
                      );

                      return (
                        <div
                          key={`${r.teamId}-${r.rank}`}
                          style={{
                            display: 'grid',
                            gridTemplateColumns: colTemplate,
                            height: rowH + borderW,
                          }}
                        >
                          {isFr ? (
                            <>
                              {rankCell}
                              {clubCell}
                              {playedCell}
                              {gdCell}
                              {ptsCell}
                            </>
                          ) : (
                            <>
                              {ptsCell}
                              {gdCell}
                              {playedCell}
                              {clubCell}
                              {rankCell}
                            </>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              );
            })()}

            {/* Subtle Optional Social/Brand Footer */}
            {(config.brandName.trim() || config.socialHandle.trim()) && (
              <div className="w-full flex items-center justify-between pt-2 px-1">
                <span
                  className="font-display font-bold text-[11px]"
                  style={{
                    color: palette.isLight ? '#374151' : '#D1D5DB',
                  }}
                >
                  {config.brandName.trim()}
                </span>
                {config.socialHandle.trim() && (
                  <span
                    dir="ltr"
                    className="font-mono-tabular font-bold text-[11px]"
                    style={{
                      color: palette.isLight ? '#111827' : yellowBg,
                    }}
                  >
                    @{config.socialHandle.trim()}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (config.template === 'standings-orange-pills') {
    const { rows, activeGroupName } = getStandingsRenderData(config);
    const n = rows.length;
    const isFr = config.lang === 'fr';
    const padX = 6;
    const padTop = isStory ? 24 : isSquare ? 5 : 6;
    const padBottom = isStory ? 22 : isSquare ? 6 : 8;
    const rowGap =
      n >= 16 ? (isSquare ? 1.8 : isStory ? 3 : 2) : n >= 11 ? 3.5 : 4.5;
    const headerGap = rowGap + 1.5;
    const titleGap = isStory ? 8 : isSquare ? 4 : 5;
    const colGap = 3;
    const tableW = logicalW - padX * 2;
    const innerW = tableW - colGap * 3;
    const ptsW = Math.round(innerW * 0.175);
    const gdW = Math.round(innerW * 0.195);
    const playedW = Math.round(innerW * 0.165);
    const teamW = innerW - ptsW - gdW - playedW;

    const availH = logicalH - padTop - padBottom;
    const titleH = isStory
      ? n >= 16
        ? 48
        : 54
      : isSquare
      ? n >= 16
        ? 30
        : 36
      : n >= 16
      ? 36
      : 44;
    const headerH = Math.max(
      20,
      Math.min(
        isStory ? 34 : isSquare ? 22 : 26,
        Math.round(((availH - titleH - titleGap) / (Math.max(1, n) + 1.15)) * 0.98)
      )
    );
    const rawRowH = Math.floor(
      (availH -
        titleH -
        titleGap -
        headerH -
        headerGap -
        Math.max(0, n - 1) * rowGap) /
        Math.max(1, n)
    );
    const maxRowH = isStory ? 46 : isSquare ? 36 : 42;
    const rowH = Math.max(17, Math.min(maxRowH, rawRowH));
    const totalGridH =
      titleH +
      titleGap +
      headerH +
      (n > 0 ? headerGap + n * rowH + Math.max(0, n - 1) * rowGap : 0);
    const startY =
      n <= 12
        ? Math.max(padTop, Math.round((logicalH - totalGridH) / 2))
        : padTop + Math.max(0, Math.round((availH - totalGridH) / 2));

    const pillR = Math.max(4, Math.min(10, Math.round(rowH * 0.22)));
    const headerPillR = Math.max(4, Math.min(10, Math.round(headerH * 0.24)));
    const titlePillR = Math.max(6, Math.min(12, Math.round(titleH * 0.26)));
    const rankSlotW = Math.max(24, Math.min(40, Math.round(rowH * 1.18)));
    const crestSize = Math.max(10, Math.min(Math.round(rowH * 0.98), Math.round(Math.max(13, Math.min(30, Math.round(rowH * 0.8))) * logoScale)));
    const numFont = Math.max(10, Math.min(19, Math.round(rowH * 0.52)));
    const teamFont = Math.max(9.5, Math.min(17, Math.round(rowH * 0.46)));
    const headerFont = Math.max(10, Math.min(15, Math.round(headerH * 0.46)));
    const titleFont = Math.max(14, Math.min(25, Math.round(titleH * 0.52)));
    const titleLogoSize = Math.max(18, Math.min(34, Math.round(titleH * 0.68)));
    const inkColor = '#0A0A0C';

    const rawCustomTitle = (config.standingsTitle || '').trim();
    const isDefaultStandingsTitle =
      !rawCustomTitle ||
      rawCustomTitle === 'جدول الترتيب' ||
      rawCustomTitle === 'Classement';
    const tourneyName = (config.tournamentTitle || '').trim();
    const tableHeadline = !isDefaultStandingsTitle
      ? rawCustomTitle
      : isFr
      ? tourneyName
        ? `Classement ${tourneyName}`
        : 'Classement La Liga'
      : tourneyName
      ? tourneyName.startsWith('ترتيب')
        ? tourneyName
        : `ترتيب ${tourneyName}`
      : 'ترتيب الدوري الإسباني';
    const fullHeadline = activeGroupName
      ? `${tableHeadline} · ${activeGroupName}`
      : tableHeadline;
    const leagueLogoUrl = ensureProxiedUrl(config.leagueLogo);

    const getEdgeZoneColor = (
      zoneType?: GoalApiStandingRow['zoneType'],
      zoneLabel?: string
    ): string | null => {
      if (zoneType === 'relegation') return '#EF4444';
      if (zoneType === 'champions' || zoneType === 'promotion') return '#16A34A';
      if (zoneType === 'europa' || zoneType === 'conference' || zoneType === 'playoff') {
        return '#0EA5E9';
      }
      if (!zoneLabel) return null;
      const z = zoneLabel.toLowerCase();
      if (z.includes('relegat') || z.includes('هبوط')) return '#EF4444';
      if (z.includes('champions') || z.includes('أبطال') || z.includes('promot')) {
        return '#16A34A';
      }
      if (z.includes('europa') || z.includes('أوروبي') || z.includes('conf')) {
        return '#0EA5E9';
      }
      return null;
    };

    const pillBaseStyle: React.CSSProperties = {
      height: rowH,
      borderRadius: pillR,
      backgroundColor: '#FFFFFF',
      color: inkColor,
    };

    const headerPillBaseStyle: React.CSSProperties = {
      height: headerH,
      borderRadius: headerPillR,
      backgroundColor: '#111114',
      border: '1.5px solid rgba(255, 255, 255, 0.92)',
      color: '#FFFFFF',
      fontSize: headerFont,
      boxShadow: '0 2px 6px rgba(0, 0, 0, 0.18)',
    };

    const headerLabels = {
      team: isFr ? 'ÉQUIPE' : 'الفريق',
      played: isFr ? 'MJ' : 'لعب',
      gd: isFr ? 'DIFF' : 'الفارق',
      pts: isFr ? 'PTS' : 'النقاط',
    };

    const headerPtsPill = (
      <div
        className="flex items-center justify-center font-display font-black leading-none shrink-0"
        style={{ ...headerPillBaseStyle, width: ptsW }}
      >
        {headerLabels.pts}
      </div>
    );
    const headerGdPill = (
      <div
        className="flex items-center justify-center font-display font-black leading-none shrink-0"
        style={{ ...headerPillBaseStyle, width: gdW }}
      >
        {headerLabels.gd}
      </div>
    );
    const headerPlayedPill = (
      <div
        className="flex items-center justify-center font-display font-black leading-none shrink-0"
        style={{ ...headerPillBaseStyle, width: playedW }}
      >
        {headerLabels.played}
      </div>
    );
    const headerTeamPill = (
      <div
        className="flex items-center justify-center font-display font-black leading-none shrink-0"
        style={{ ...headerPillBaseStyle, width: teamW }}
      >
        {headerLabels.team}
      </div>
    );

    return (
      <div
        ref={containerRef}
        dir="ltr"
        className={`relative w-full overflow-hidden select-none ${className}`}
        style={{
          aspectRatio: cssAspectRatio,
          backgroundColor: palette.bgBase,
        }}
      >
        <div
          style={{
            width: logicalW,
            height: logicalH,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            background: isTransparent
              ? 'transparent'
              : config.accentColorOverride && isDefaultColor
              ? `linear-gradient(180deg, ${adjustHexBrightness(
                  config.accentColorOverride,
                  18
                )} 0%, ${config.accentColorOverride} 52%, ${adjustHexBrightness(
                  config.accentColorOverride,
                  -20
                )} 100%)`
              : palette.bgGradient,
            filter: toneFilter,
          }}
          className="relative overflow-hidden"
        >
          {isTransparent && (
            <TransparentCheckerboardSvg
              width={logicalW}
              height={logicalH}
              isLight={false}
            />
          )}

          {shouldShowBackdrop && palette.backdropImage && (
            <img
              src={palette.backdropImage}
              alt=""
              referrerPolicy="no-referrer"
              className={`absolute inset-0 w-full h-full object-cover pointer-events-none ${
                isCustomBackdrop ? '' : 'scale-115'
              }`}
              style={{
                opacity: palette.backdropOpacity,
                mixBlendMode: isCustomBackdrop ? 'normal' : 'multiply',
              }}
            />
          )}

          {/* Stacked Title Banner + 4-Pill Standings Header + Rows */}
          <div
            className="absolute flex flex-col"
            style={(() => {
              const soAlign = getInnerAlignTransform(
                config.contentAlign,
                logicalW,
                logicalH,
                0.85,
                10
              );
              return {
                left: Math.round(padX * soAlign.scale + soAlign.tx),
                top: Math.round(startY * soAlign.scale + soAlign.ty),
                width: tableW,
                gap: rowGap,
                zIndex: 10,
                ...(soAlign.scale !== 1
                  ? {
                      transform: `scale(${soAlign.scale})`,
                      transformOrigin: 'top left',
                    }
                  : {}),
              };
            })()}
          >
            {/* Top League Title Banner */}
            <div
              dir={isFr ? 'ltr' : 'rtl'}
              className="w-full flex items-center justify-center gap-2.5 px-3 overflow-hidden"
              style={{
                height: titleH,
                marginBottom: titleGap - rowGap,
                borderRadius: titlePillR,
                backgroundColor:
                  isTransparent || palette.isLight
                    ? '#111114'
                    : 'rgba(0, 0, 0, 0.2)',
                border:
                  isTransparent || palette.isLight
                    ? '1.5px solid rgba(255, 255, 255, 0.92)'
                    : '1.5px solid rgba(255, 255, 255, 0.42)',
                boxShadow: '0 2px 8px rgba(0, 0, 0, 0.16)',
              }}
            >
              {leagueLogoUrl && (
                <div
                  className="flex items-center justify-center bg-white rounded-md shrink-0 p-0.5"
                  style={{
                    width: titleLogoSize,
                    height: titleLogoSize,
                  }}
                >
                  <img
                    src={leagueLogoUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                </div>
              )}
              <span
                className="font-display font-black text-white truncate leading-tight"
                style={{
                  fontSize: titleFont,
                  textShadow: '0 2px 6px rgba(0, 0, 0, 0.3)',
                }}
              >
                {fullHeadline}
              </span>
            </div>

            {/* Column Header Frames */}
            <div
              className="flex items-center"
              style={{
                height: headerH,
                gap: colGap,
                marginBottom: headerGap - rowGap,
              }}
            >
              {isFr ? (
                <>
                  {headerTeamPill}
                  {headerPlayedPill}
                  {headerGdPill}
                  {headerPtsPill}
                </>
              ) : (
                <>
                  {headerPtsPill}
                  {headerGdPill}
                  {headerPlayedPill}
                  {headerTeamPill}
                </>
              )}
            </div>

            {n === 0 ? (
              <div
                className="w-full flex items-center justify-center rounded-xl bg-white font-display font-bold text-zinc-900"
                style={{ height: 76, fontSize: 14 }}
              >
                {isFr
                  ? 'Importez le classement pour afficher le tableau'
                  : 'اجلب جدول الترتيب لعرض الفرق هنا'}
              </div>
            ) : (
              rows.map((r) => {
                const proxiedLogo = r.teamLogo
                  ? ensureProxiedUrl(r.teamLogo) || r.teamLogo
                  : '';
                const isCirc = isCircularFlagUrl(r.teamLogo);
                const displayName = formatPosterTeamName(
                  isFr ? r.teamNameEn || r.teamName : r.teamName
                );
                const gdText =
                  r.goalDiff > 0 ? `+${r.goalDiff}` : String(r.goalDiff);
                const edgeColor = getEdgeZoneColor(r.zoneType, r.zoneLabelAr);
                const nameLen = displayName.length;
                const fittedTeamFont =
                  nameLen > 18
                    ? Math.max(9.5, teamFont * 0.82)
                    : nameLen > 14
                    ? Math.max(10, teamFont * 0.9)
                    : teamFont;

                const ptsPill = (
                  <div
                    dir="ltr"
                    className="flex items-center justify-center font-numeric font-extrabold leading-none shrink-0"
                    style={{
                      ...pillBaseStyle,
                      width: ptsW,
                      fontSize: numFont,
                    }}
                  >
                    {r.points}
                  </div>
                );

                const gdPill = (
                  <div
                    dir="ltr"
                    className="flex items-center justify-center font-numeric font-extrabold leading-none shrink-0"
                    style={{
                      ...pillBaseStyle,
                      width: gdW,
                      fontSize: numFont,
                    }}
                  >
                    {gdText}
                  </div>
                );

                const playedPill = (
                  <div
                    dir="ltr"
                    className="flex items-center justify-center font-numeric font-extrabold leading-none shrink-0"
                    style={{
                      ...pillBaseStyle,
                      width: playedW,
                      fontSize: numFont,
                    }}
                  >
                    {r.played}
                  </div>
                );

                const crestNode =
                  config.showFlags && proxiedLogo ? (
                    <img
                      src={proxiedLogo}
                      alt=""
                      referrerPolicy="no-referrer"
                      className={
                        isCirc
                          ? 'rounded-full object-cover shrink-0'
                          : 'object-contain shrink-0'
                      }
                      style={{
                        width: crestSize,
                        height: crestSize,
                      }}
                    />
                  ) : config.showFlags ? (
                    <div
                      className="rounded-full bg-zinc-200 flex items-center justify-center shrink-0 font-numeric font-bold text-zinc-700"
                      style={{
                        width: crestSize,
                        height: crestSize,
                        fontSize: Math.max(8, Math.round(crestSize * 0.42)),
                      }}
                    >
                      {displayName.slice(0, 2)}
                    </div>
                  ) : null;

                const teamRankPill = (
                  <div
                    className="relative flex items-center overflow-hidden shrink-0"
                    style={{
                      ...pillBaseStyle,
                      width: teamW,
                      paddingLeft: isFr ? 2 : 8,
                      paddingRight: isFr ? 8 : 2,
                      gap: 5,
                    }}
                  >
                    {isFr ? (
                      <>
                        <span
                          dir="ltr"
                          className="font-numeric font-extrabold leading-none flex items-center justify-center shrink-0"
                          style={{ width: rankSlotW, fontSize: numFont }}
                        >
                          {r.rank}
                        </span>
                        {crestNode}
                        <span
                          dir="ltr"
                          className="flex-1 min-w-0 font-display font-extrabold truncate text-left leading-tight"
                          style={{ fontSize: fittedTeamFont }}
                        >
                          {displayName}
                        </span>
                      </>
                    ) : (
                      <>
                        <span
                          dir="rtl"
                          className="flex-1 min-w-0 font-display font-extrabold truncate text-right leading-tight"
                          style={{ fontSize: fittedTeamFont }}
                        >
                          {displayName}
                        </span>
                        {crestNode}
                        <span
                          dir="ltr"
                          className="font-numeric font-extrabold leading-none flex items-center justify-center shrink-0"
                          style={{ width: rankSlotW, fontSize: numFont }}
                        >
                          {r.rank}
                        </span>
                      </>
                    )}
                  </div>
                );

                return (
                  <div
                    key={`${r.teamId}-${r.rank}`}
                    className="relative flex items-center"
                    style={{ height: rowH, gap: colGap }}
                  >
                    {isFr ? (
                      <>
                        {teamRankPill}
                        {playedPill}
                        {gdPill}
                        {ptsPill}
                      </>
                    ) : (
                      <>
                        {ptsPill}
                        {gdPill}
                        {playedPill}
                        {teamRankPill}
                      </>
                    )}

                    {/* Tiny outer-edge zone tick matching the subtle right-edge markers in reference */}
                    {edgeColor && (
                      <div
                        className="absolute rounded-full pointer-events-none"
                        style={{
                          right: -4.5,
                          top: Math.round(rowH * 0.16),
                          width: 3,
                          height: Math.round(rowH * 0.68),
                          backgroundColor: edgeColor,
                        }}
                      />
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Optional quiet social handle */}
          {config.socialHandle.trim() && (
            <div
              className="absolute font-mono-tabular font-bold tracking-wider pointer-events-none"
              style={{
                right: 10,
                bottom: 2,
                zIndex: 25,
                fontSize: 9.5,
                color: 'rgba(255, 255, 255, 0.82)',
              }}
              dir="ltr"
            >
              @{config.socialHandle.trim()}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (config.template === 'league-top-scorers') {
    const isFr = config.lang === 'fr';
    const maxCount = Math.max(3, Math.min(15, config.topScorersLimit ?? 10));
    const showAssists = config.topScorersShowAssists !== false;
    const rows = (config.topScorers || []).slice(0, maxCount);
    const n = rows.length;
    const padX = 22;
    const padTop = isStory ? 28 : isSquare ? 16 : 20;
    const padBottom = isStory ? 22 : isSquare ? 12 : 16;
    const headerH = isSquare ? 58 : 66;
    const thH = isSquare ? 24 : 26;
    const footerH = isSquare ? 20 : 24;
    const rowGap = n > 11 ? 3 : n > 8 ? 5 : 7;
    const leaderBonus = n > 11 ? 6 : 12;
    const availH =
      logicalH - padTop - headerH - 8 - thH - rowGap - footerH - padBottom;
    const rawRowH = Math.floor(
      (availH - Math.max(0, n - 1) * rowGap - (n > 0 ? leaderBonus : 0)) /
        Math.max(1, n)
    );
    const maxRowH = isStory ? 66 : isSquare ? 48 : 56;
    const baseRowH = Math.max(26, Math.min(maxRowH, rawRowH));
    const subtitleParts = [
      config.topScorersTitle?.trim() ||
        (isFr ? 'Classement des buteurs' : 'ترتيب الهدافين'),
      toLatinDigits(config.dateHeading),
    ].filter(Boolean);

    return (
      <div
        ref={containerRef}
        dir="ltr"
        className={`relative w-full overflow-hidden select-none ${className}`}
        style={{
          aspectRatio: cssAspectRatio,
          backgroundColor: palette.bgBase,
        }}
      >
        <div
          style={{
            width: logicalW,
            height: logicalH,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            background: palette.bgGradient,
            filter: toneFilter,
          }}
          className="relative overflow-hidden"
        >
          {isTransparent && (
            <TransparentCheckerboardSvg
              width={logicalW}
              height={logicalH}
              isLight={palette.isLight}
            />
          )}
          {shouldShowBackdrop && palette.backdropImage && (
            <img
              src={palette.backdropImage}
              alt=""
              referrerPolicy="no-referrer"
              className={`absolute inset-0 w-full h-full object-cover pointer-events-none ${
                isCustomBackdrop ? '' : 'scale-115'
              }`}
              style={{
                opacity: palette.backdropOpacity,
                mixBlendMode: isCustomBackdrop
                  ? 'normal'
                  : palette.isLight
                  ? 'multiply'
                  : 'screen',
              }}
            />
          )}

          {config.showWatermark &&
            (config.brandName || config.leagueBadgeText).trim() && (
              <div
                className="absolute inset-0 pointer-events-none flex items-center justify-center overflow-hidden"
                style={{ opacity: palette.isLight ? 0.03 : 0.035 }}
              >
                <div
                  className="font-numeric font-extrabold tracking-widest uppercase -rotate-12 whitespace-nowrap"
                  style={{ fontSize: 120, color: palette.textPrimary }}
                >
                  {(config.brandName || config.leagueBadgeText).trim()}
                </div>
              </div>
            )}

          <div
            dir={isFr ? 'ltr' : 'rtl'}
            className="relative z-10 flex flex-col h-full"
            style={(() => {
              const tsAlign = getInnerAlignTransform(
                config.contentAlign,
                logicalW,
                logicalH,
                0.85,
                10
              );
              return {
                padding: `${padTop}px ${padX}px ${padBottom}px`,
                ...(tsAlign.scale !== 1
                  ? {
                      transform: `translate(${tsAlign.tx}px, ${tsAlign.ty}px) scale(${tsAlign.scale})`,
                      transformOrigin: 'top left',
                    }
                  : {}),
              };
            })()}
          >
            {/* Header Block */}
            <header
              className="flex items-center justify-between gap-3 shrink-0 pb-2"
              style={{
                height: headerH,
                borderBottom: `1px solid ${palette.divider}`,
              }}
            >
              <div className="flex items-center gap-3 min-w-0">
                {config.leagueLogo ? (
                  <img
                    src={ensureProxiedUrl(config.leagueLogo)}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="object-contain shrink-0"
                    style={{
                      width: isSquare ? 44 : 52,
                      height: isSquare ? 44 : 52,
                    }}
                  />
                ) : null}

                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className="inline-block w-1.5 h-4 rounded-xs shrink-0"
                      style={{ backgroundColor: palette.accent }}
                    />
                    <span
                      className="font-display font-bold truncate"
                      style={{
                        fontSize: isSquare ? 11 : 12,
                        color: palette.accent,
                      }}
                    >
                      {subtitleParts.join(' · ')}
                    </span>
                  </div>
                  <h1
                    className="font-display font-black truncate leading-tight"
                    style={{
                      fontSize: isSquare ? 20 : 23,
                      color: palette.textPrimary,
                    }}
                  >
                    {config.tournamentTitle}
                  </h1>
                </div>
              </div>

              {(config.brandName.trim() || config.socialHandle.trim()) && (
                <div className="flex flex-col items-end shrink-0">
                  {config.brandName.trim() && (
                    <span
                      className="font-display font-extrabold text-xs"
                      style={{ color: palette.textPrimary }}
                    >
                      {config.brandName.trim()}
                    </span>
                  )}
                  {config.socialHandle.trim() && (
                    <span
                      className="font-mono-tabular text-[11px] font-bold"
                      style={{ color: palette.accent }}
                      dir="ltr"
                    >
                      @{config.socialHandle.trim()}
                    </span>
                  )}
                </div>
              )}
            </header>

            {/* Table Column Header */}
            <div
              className={`grid items-center rounded-lg px-2.5 mt-2 shrink-0 font-display font-bold text-[10.5px] ${
                showAssists
                  ? 'grid-cols-[30px_1fr_46px_54px]'
                  : 'grid-cols-[30px_1fr_56px]'
              }`}
              style={{
                height: thH,
                backgroundColor: palette.isLight
                  ? 'rgba(15, 23, 42, 0.08)'
                  : 'rgba(15, 23, 42, 0.72)',
                border: `1px solid ${palette.cardBorder}`,
                color: palette.textMuted,
              }}
            >
              <span className="text-center">#</span>
              <span className={isFr ? 'text-left' : 'text-right'}>
                {isFr ? 'Joueur & Club' : 'اللاعب والفريق'}
              </span>
              {showAssists && (
                <span className="text-center">
                  {isFr ? 'Passes' : 'صناعة'}
                </span>
              )}
              <span
                className="text-center font-extrabold"
                style={{ color: palette.accent }}
              >
                {isFr ? 'Buts' : 'الأهداف'}
              </span>
            </div>

            {/* Scorers Rows */}
            <div
              className="flex-1 flex flex-col min-h-0"
              style={{ gap: rowGap, marginTop: rowGap }}
            >
              {n === 0 ? (
                <div
                  className="flex-1 rounded-2xl flex flex-col items-center justify-center text-center px-6"
                  style={{
                    backgroundColor: palette.cardBg,
                    border: `1px dashed ${palette.cardBorder}`,
                  }}
                >
                  <p
                    className="font-display font-bold text-sm"
                    style={{ color: palette.textPrimary }}
                  >
                    {isFr
                      ? 'Aucun buteur chargé pour le moment'
                      : 'لا توجد بيانات هدافين محمّلة حالياً'}
                  </p>
                  <p
                    className="font-body text-xs mt-1"
                    style={{ color: palette.textMuted }}
                  >
                    {isFr
                      ? 'Choisissez un championnat depuis Matchs > Buteurs'
                      : 'اختر بطولة من قسم المباريات ثم اضغط تصميم الهدافين'}
                  </p>
                </div>
              ) : (
                rows.map((sc, idx) => {
                  const isLeader = idx === 0;
                  const isPodium = idx < 3;
                  const rowH = isLeader ? baseRowH + leaderBonus : baseRowH;
                  const photoSize = Math.max(
                    22,
                    Math.min(isLeader ? 48 : 38, Math.round(rowH * 0.8))
                  );
                  const miniCrestSize = Math.max(
                    10,
                    Math.min(26, Math.round(Math.max(12, Math.min(18, Math.round(photoSize * 0.42))) * logoScale))
                  );
                  const nameFont = Math.max(
                    10.5,
                    Math.min(isLeader ? 15.5 : 13.5, Math.round(rowH * 0.32))
                  );
                  const clubFont = Math.max(
                    8.5,
                    Math.min(isLeader ? 11 : 10, Math.round(rowH * 0.22))
                  );
                  const goalsFont = Math.max(
                    13,
                    Math.min(isLeader ? 21 : 17, Math.round(rowH * 0.44))
                  );
                  const assistsFont = Math.max(
                    11,
                    Math.min(isLeader ? 15.5 : 13.5, Math.round(rowH * 0.34))
                  );
                  const rankBg =
                    idx === 0
                      ? palette.accent
                      : idx === 1
                      ? palette.isLight
                        ? 'rgba(100,116,139,0.22)'
                        : 'rgba(226,232,240,0.2)'
                      : idx === 2
                      ? 'rgba(217,119,6,0.26)'
                      : palette.isLight
                      ? 'rgba(15,23,42,0.08)'
                      : 'rgba(148,163,184,0.14)';
                  const rankColor =
                    idx === 0
                      ? palette.accentTextOnFill
                      : idx === 1
                      ? palette.textPrimary
                      : idx === 2
                      ? '#FBBF24'
                      : palette.textMuted;

                  const proxiedPhoto = sc.playerPhoto
                    ? ensureProxiedUrl(sc.playerPhoto)
                    : '';
                  const proxiedTeamLogo = sc.teamLogo
                    ? ensureProxiedUrl(sc.teamLogo)
                    : '';
                  const isFlagLogo = isCircularFlagUrl(sc.teamLogo);
                  const penNote =
                    sc.penalties && sc.penalties > 0
                      ? isFr
                        ? ` · Pén: ${sc.penalties}`
                        : ` · جزاء: ${sc.penalties}`
                      : '';

                  return (
                    <div
                      key={`${sc.playerId}-${idx}`}
                      className={`grid items-center px-2.5 rounded-xl shrink-0 ${
                        showAssists
                          ? 'grid-cols-[30px_1fr_46px_54px]'
                          : 'grid-cols-[30px_1fr_56px]'
                      }`}
                      style={{
                        height: rowH,
                        background: isLeader
                          ? `linear-gradient(${isFr ? '90deg' : '270deg'}, ${palette.accent}33 0%, ${palette.accent}14 60%, ${palette.accent}24 100%)`
                          : idx % 2 === 1
                          ? palette.cardBg
                          : palette.isLight
                          ? 'rgba(15, 23, 42, 0.03)'
                          : 'rgba(15, 23, 42, 0.42)',
                        border: isLeader
                          ? `1.2px solid ${palette.accent}88`
                          : `1px solid ${
                              isPodium ? `${palette.textMuted}38` : palette.cardBorder
                            }`,
                      }}
                    >
                      {/* Rank Circle */}
                      <div className="flex items-center justify-center">
                        <span
                          className="inline-flex items-center justify-center rounded-full font-numeric font-extrabold leading-none"
                          style={{
                            width: isLeader ? 24 : 21,
                            height: isLeader ? 24 : 21,
                            fontSize: isLeader ? 13 : 11.5,
                            backgroundColor: rankBg,
                            color: rankColor,
                          }}
                        >
                          {sc.rank}
                        </span>
                      </div>

                      {/* Player Portrait + Mini Club Crest + Name & Team */}
                      <div className="flex items-center gap-2.5 min-w-0 px-1">
                        <div
                          className="relative shrink-0"
                          style={{ width: photoSize, height: photoSize }}
                        >
                          {proxiedPhoto ? (
                            <img
                              src={proxiedPhoto}
                              alt={sc.playerName}
                              referrerPolicy="no-referrer"
                              className="w-full h-full rounded-full object-cover object-top"
                              style={{
                                backgroundColor: palette.isLight
                                  ? '#E2E8F0'
                                  : '#0F172A',
                                border: isLeader
                                  ? `1.8px solid ${palette.accent}`
                                  : `1.2px solid ${palette.flagRing}`,
                              }}
                            />
                          ) : proxiedTeamLogo ? (
                            <div
                              className="w-full h-full rounded-full overflow-hidden flex items-center justify-center"
                              style={{
                                backgroundColor: isFlagLogo ? '#0F172A' : '#FFFFFF',
                                padding: isFlagLogo ? 0 : 2,
                                border: isLeader
                                  ? `1.8px solid ${palette.accent}`
                                  : `1.2px solid ${palette.flagRing}`,
                              }}
                            >
                              <img
                                src={proxiedTeamLogo}
                                alt=""
                                referrerPolicy="no-referrer"
                                className={
                                  isFlagLogo
                                    ? 'w-full h-full object-cover rounded-full'
                                    : 'w-full h-full object-contain'
                                }
                              />
                            </div>
                          ) : (
                            <div
                              className="w-full h-full rounded-full flex items-center justify-center font-display font-black"
                              style={{
                                backgroundColor: palette.isLight
                                  ? '#CBD5E1'
                                  : '#1E293B',
                                color: palette.textPrimary,
                                fontSize: Math.max(10, Math.round(photoSize * 0.36)),
                                border: `1.2px solid ${palette.flagRing}`,
                              }}
                            >
                              {sc.playerName.trim().slice(0, 2)}
                            </div>
                          )}

                          {/* Mini Club Crest Overlay when showing player portrait */}
                          {proxiedPhoto && config.showFlags && proxiedTeamLogo && (
                            <div
                              className="absolute -bottom-0.5 rounded-full overflow-hidden flex items-center justify-center shadow"
                              style={{
                                width: miniCrestSize,
                                height: miniCrestSize,
                                ...(isFr ? { right: -2 } : { left: -2 }),
                                backgroundColor: isFlagLogo ? '#0F172A' : '#FFFFFF',
                                padding: isFlagLogo ? 0 : 1.5,
                                border: `1px solid ${palette.bgBase}`,
                              }}
                            >
                              <img
                                src={proxiedTeamLogo}
                                alt=""
                                referrerPolicy="no-referrer"
                                className={
                                  isFlagLogo
                                    ? 'w-full h-full object-cover rounded-full'
                                    : 'w-full h-full object-contain'
                                }
                              />
                            </div>
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div
                            className="font-display font-extrabold truncate leading-tight"
                            style={{
                              fontSize: nameFont,
                              color: palette.textPrimary,
                            }}
                          >
                            {sc.playerName}
                          </div>
                          <div
                            className="font-body truncate leading-tight mt-0.5"
                            style={{
                              fontSize: clubFont,
                              color: isLeader ? palette.accent : palette.textMuted,
                            }}
                          >
                            {sc.teamName}
                            {penNote}
                          </div>
                        </div>
                      </div>

                      {/* Assists */}
                      {showAssists && (
                        <span
                          className="text-center font-numeric font-bold leading-none"
                          style={{
                            fontSize: assistsFont,
                            color:
                              sc.assists > 0
                                ? palette.textSecondary
                                : palette.textMuted,
                          }}
                        >
                          {sc.assists}
                        </span>
                      )}

                      {/* Goals Pill */}
                      <div className="flex items-center justify-center">
                        <span
                          className="inline-flex items-center justify-center font-numeric font-black leading-none rounded-lg"
                          style={{
                            minWidth: isLeader ? 40 : 35,
                            height: Math.max(20, Math.min(isLeader ? 30 : 25, Math.round(rowH * 0.62))),
                            fontSize: goalsFont,
                            backgroundColor: isLeader
                              ? palette.accent
                              : `${palette.accent}24`,
                            color: isLeader
                              ? palette.accentTextOnFill
                              : palette.accent,
                            border: isLeader
                              ? 'none'
                              : `1px solid ${palette.accent}55`,
                          }}
                        >
                          {sc.goals}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer */}
            <footer
              className="flex items-center justify-between gap-2 pt-1.5 mt-1 shrink-0"
              style={{
                height: footerH,
                borderTop: `1px solid ${palette.divider}`,
              }}
            >
              <span
                className="font-body text-[9.5px] truncate"
                style={{ color: palette.textMuted }}
              >
                {isFr
                  ? 'Départage : Buts · Passes décisives · Moins de pénaltys'
                  : 'كسر التعادل: الأهداف · صناعة الأهداف · الأقل من ركلات الجزاء'}
              </span>
              {config.socialHandle.trim() && (
                <span
                  className="font-mono-tabular font-bold text-[11px] shrink-0"
                  style={{ color: palette.accent }}
                  dir="ltr"
                >
                  @{config.socialHandle.trim()}
                </span>
              )}
            </footer>
          </div>
        </div>
      </div>
    );
  }

  if (config.template === 'top-scorers-gold-cards') {
    const isFr = config.lang === 'fr';
    const maxCount = Math.max(3, Math.min(10, config.topScorersLimit ?? 5));
    const rows = (config.topScorers || []).slice(0, maxCount);
    const n = rows.length;
    const padX = 32;
    const padTop = isStory ? 34 : isSquare ? 16 : 22;
    const padBottom = isStory ? 28 : isSquare ? 14 : 18;
    const headerH = isStory ? 124 : isSquare ? 84 : 104;
    const hasFooterText = Boolean(
      config.brandName.trim() || config.socialHandle.trim()
    );
    const footerH = hasFooterText ? (isSquare ? 24 : 28) : 10;
    const topCardGap = isSquare ? 14 : isStory ? 24 : 18;
    const rowGap = n <= 5 ? (isSquare ? 12 : 16) : n <= 7 ? 11 : 8;
    const availH =
      logicalH - padTop - headerH - topCardGap - footerH - padBottom;
    const rawRowH = Math.floor(
      (availH - Math.max(0, n - 1) * rowGap) / Math.max(1, n)
    );
    const maxRowH = isStory ? 112 : isSquare ? 72 : 88;
    const rowH = Math.max(40, Math.min(maxRowH, rawRowH));

    const goldAccent = palette.accent;
    const goldBorder = palette.isLight ? '#B88920' : '#D4B46A';
    const headlineText =
      config.topScorersTitle?.trim() ||
      (isFr ? 'MEILLEURS BUTEURS' : 'ترتيب هدافي');
    const competitionSubtitle =
      config.tournamentTitle?.trim() ||
      toLatinDigits(config.dateHeading) ||
      (isFr ? 'Saison 2026' : 'موسم 2026');
    const cardR = Math.min(26, Math.round(rowH * 0.32));
    const goalInset = Math.max(5, Math.round(rowH * 0.085));
    const goalBoxW = Math.round(Math.max(54, Math.min(92, rowH * 1.06)));
    const goalBoxH = Math.max(28, rowH - goalInset * 2);
    const goalInnerR = Math.max(10, cardR - goalInset);
    const goalFont = Math.round(Math.max(24, Math.min(54, rowH * 0.64)));
    const bustW = Math.round(Math.max(66, Math.min(118, rowH * 1.24)));
    const bustH = Math.round(Math.max(54, Math.min(112, rowH * 1.18)));
    const nameFont = Math.round(Math.max(13, Math.min(24, rowH * 0.285)));
    const teamFont = Math.round(Math.max(10, Math.min(15.5, rowH * 0.19)));
    const flagW = Math.round(Math.max(18, Math.min(27, rowH * 0.33)) * logoScale);
    const flagH = Math.round(Math.max(13, Math.min(19, rowH * 0.23)) * logoScale);
    const contourTopY = padTop + headerH - 8;

    return (
      <div
        ref={containerRef}
        dir="ltr"
        className={`relative w-full overflow-hidden select-none ${className}`}
        style={{
          aspectRatio: cssAspectRatio,
          backgroundColor: palette.bgBase,
        }}
      >
        <div
          style={{
            width: logicalW,
            height: logicalH,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            background: palette.bgGradient,
            filter: toneFilter,
          }}
          className="relative overflow-hidden"
        >
          {isTransparent && (
            <TransparentCheckerboardSvg
              width={logicalW}
              height={logicalH}
              isLight={palette.isLight}
            />
          )}

          {shouldShowBackdrop && palette.backdropImage && (
            <img
              src={palette.backdropImage}
              alt=""
              referrerPolicy="no-referrer"
              className={`absolute inset-0 w-full h-full object-cover pointer-events-none ${
                isCustomBackdrop ? '' : 'scale-115'
              }`}
              style={{
                opacity: palette.backdropOpacity,
                mixBlendMode: isCustomBackdrop
                  ? 'normal'
                  : palette.isLight
                  ? 'multiply'
                  : 'screen',
              }}
            />
          )}

          {/* Subtle Golden Geometric Contour Frame Lines */}
          {!isTransparent && (
            <svg
              width={logicalW}
              height={logicalH}
              viewBox={`0 0 ${logicalW} ${logicalH}`}
              className="absolute inset-0 pointer-events-none"
              aria-hidden="true"
            >
              {/* Left-to-top-center outer architectural curve */}
              <path
                d={`M ${padX + 2} ${logicalH - padBottom - 8} L ${padX + 2} ${
                  contourTopY + 54
                } Q ${padX + 2} ${contourTopY} ${padX + 64} ${contourTopY} L ${
                  logicalW * 0.31
                } ${contourTopY}`}
                fill="none"
                stroke={goldBorder}
                strokeOpacity="0.34"
                strokeWidth="1.15"
              />
              {/* Right outer vertical gold accent line */}
              <path
                d={`M ${logicalW - padX - 4} ${contourTopY + 50} L ${
                  logicalW - padX - 4
                } ${logicalH - padBottom - 8}`}
                fill="none"
                stroke={goldBorder}
                strokeOpacity="0.24"
                strokeWidth="1"
              />
              {/* Top-right subtle decorative corner arc */}
              <path
                d={`M ${logicalW - 58} 0 Q ${logicalW - 58} 54 ${logicalW} 54`}
                fill="none"
                stroke={goldBorder}
                strokeOpacity="0.36"
                strokeWidth="1"
              />
            </svg>
          )}

          {config.showWatermark &&
            (config.brandName || config.leagueBadgeText).trim() && (
              <div
                className="absolute inset-0 pointer-events-none flex items-center justify-center overflow-hidden"
                style={{ opacity: palette.isLight ? 0.03 : 0.03 }}
              >
                <div
                  className="font-numeric font-extrabold tracking-widest uppercase -rotate-12 whitespace-nowrap"
                  style={{ fontSize: 120, color: goldAccent }}
                >
                  {(config.brandName || config.leagueBadgeText).trim()}
                </div>
              </div>
            )}

          <div
            dir="ltr"
            className="relative z-10 flex flex-col h-full"
            style={(() => {
              const tgAlign = getInnerAlignTransform(
                config.contentAlign,
                logicalW,
                logicalH,
                0.85,
                10
              );
              return {
                padding: `${padTop}px ${padX}px ${padBottom}px`,
                ...(tgAlign.scale !== 1
                  ? {
                      transform: `translate(${tgAlign.tx}px, ${tgAlign.ty}px) scale(${tgAlign.scale})`,
                      transformOrigin: 'top left',
                    }
                  : {}),
              };
            })()}
          >
            {/* Header Block */}
            <header
              className="relative flex flex-col items-center justify-center text-center shrink-0"
              style={{ height: headerH }}
            >
              {/* Top-Right Competition Crest */}
              {config.leagueLogo && (
                <div
                  className="absolute top-0 right-0 flex items-center justify-center"
                  style={{
                    width: isSquare ? 38 : 46,
                    height: isSquare ? 38 : 46,
                  }}
                >
                  <img
                    src={ensureProxiedUrl(config.leagueLogo)}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain drop-shadow-[0_2px_10px_rgba(0,0,0,0.65)]"
                  />
                </div>
              )}

              {/* Giant Metallic Gold Headline */}
              <h1
                dir={isFr ? 'ltr' : 'rtl'}
                className="font-display font-black leading-[1.08] tracking-tight max-w-[82%] truncate"
                style={{
                  fontSize: isSquare ? 34 : isStory ? 46 : 42,
                  color: goldAccent,
                  textShadow: palette.isLight
                    ? 'none'
                    : '0 4px 20px rgba(244, 190, 44, 0.22)',
                }}
              >
                {headlineText}
              </h1>

              {/* Crisp White Competition Subtitle */}
              <div
                dir={isFr ? 'ltr' : 'rtl'}
                className="font-display font-extrabold leading-tight mt-1 px-3 max-w-[86%] truncate"
                style={{
                  fontSize: isSquare ? 17 : isStory ? 23 : 20,
                  color: palette.textPrimary,
                }}
              >
                {competitionSubtitle}
              </div>
            </header>

            {/* Stacked Gold-Framed Cards */}
            <div
              className="flex-1 flex flex-col justify-center min-h-0"
              style={{ gap: rowGap, marginTop: topCardGap }}
            >
              {n === 0 ? (
                <div
                  className="flex-1 flex flex-col items-center justify-center text-center px-6"
                  style={{
                    borderRadius: `${cardR}px 0px ${cardR}px 0px`,
                    background: palette.isLight
                      ? 'rgba(15, 23, 42, 0.05)'
                      : 'rgba(16, 15, 13, 0.85)',
                    border: `1.4px dashed ${goldBorder}`,
                  }}
                >
                  <p
                    className="font-display font-bold text-sm"
                    style={{ color: palette.textPrimary }}
                  >
                    {isFr
                      ? 'Aucun buteur chargé pour le moment'
                      : 'لا توجد بيانات هدافين محمّلة حالياً'}
                  </p>
                  <p
                    className="font-body text-xs mt-1"
                    style={{ color: palette.textMuted }}
                  >
                    {isFr
                      ? 'Choisissez un championnat depuis Matchs > Buteurs'
                      : 'اختر بطولة من قسم المباريات ثم اضغط تصميم الهدافين'}
                  </p>
                </div>
              ) : (
                rows.map((sc, idx) => {
                  const proxiedPhoto = sc.playerPhoto
                    ? ensureProxiedUrl(sc.playerPhoto)
                    : '';
                  const proxiedTeamLogo = sc.teamLogo
                    ? ensureProxiedUrl(sc.teamLogo)
                    : '';
                  const isFlagLogo = isCircularFlagUrl(sc.teamLogo);

                  return (
                    <div
                      key={`${sc.playerId}-${idx}`}
                      className="relative flex items-center shrink-0"
                      style={{
                        height: rowH,
                        borderRadius: `${cardR}px 0px ${cardR}px 0px`,
                        background: palette.isLight
                          ? 'rgba(255, 255, 255, 0.92)'
                          : 'linear-gradient(90deg, rgba(10,10,10,0.96) 0%, rgba(23,22,20,0.94) 52%, rgba(12,11,10,0.96) 100%)',
                        border: `1.4px solid ${goldBorder}`,
                        boxShadow: palette.isLight
                          ? '0 4px 12px rgba(0,0,0,0.08)'
                          : '0 8px 22px rgba(0, 0, 0, 0.55)',
                      }}
                    >
                      {/* Left Solid Golden Goals Block */}
                      <div
                        className="shrink-0 flex items-center justify-center"
                        style={{
                          marginLeft: goalInset,
                          width: goalBoxW,
                          height: goalBoxH,
                          borderRadius: `${goalInnerR}px 0px 0px 0px`,
                          background: `linear-gradient(180deg, #F6DA75 0%, ${goldAccent} 100%)`,
                        }}
                      >
                        <span
                          className="font-numeric font-black leading-none"
                          style={{
                            fontSize: goalFont,
                            color: palette.accentTextOnFill,
                            letterSpacing: '-0.02em',
                          }}
                        >
                          {sc.goals}
                        </span>
                      </div>

                      {/* Center Player Name + Gold Team Name & Flag/Crest */}
                      <div
                        dir="rtl"
                        className="flex-1 min-w-0 flex flex-col justify-center px-3.5 text-right"
                        style={{ paddingRight: bustW + 14 }}
                      >
                        <div
                          className="font-display font-black truncate leading-[1.15]"
                          style={{
                            fontSize: nameFont,
                            color: palette.textPrimary,
                          }}
                        >
                          {sc.playerName}
                        </div>

                        <div className="flex items-center justify-start gap-2 mt-1 min-w-0">
                          {config.showFlags && proxiedTeamLogo && (
                            <div
                              className="shrink-0 overflow-hidden flex items-center justify-center"
                              style={{
                                width: isFlagLogo ? flagW : flagH + 3,
                                height: isFlagLogo ? flagH : flagH + 3,
                                borderRadius: isFlagLogo ? 3 : 999,
                                backgroundColor: isFlagLogo
                                  ? 'transparent'
                                  : '#FFFFFF',
                                padding: isFlagLogo ? 0 : 1.5,
                                border: isFlagLogo
                                  ? '0.6px solid rgba(255,255,255,0.28)'
                                  : '0.8px solid rgba(212,180,106,0.55)',
                              }}
                            >
                              <img
                                src={proxiedTeamLogo}
                                alt=""
                                referrerPolicy="no-referrer"
                                className={
                                  isFlagLogo
                                    ? 'w-full h-full object-cover'
                                    : 'w-full h-full object-contain'
                                }
                              />
                            </div>
                          )}

                          <span
                            className="font-display font-bold truncate leading-tight"
                            style={{
                              fontSize: teamFont,
                              color: goldAccent,
                            }}
                          >
                            {sc.teamName}
                          </span>

                          {/* Iconic thin gold horizontal accent rule extending left of team name */}
                          <span
                            className="h-[1px] flex-1 min-w-[16px] max-w-[44px] opacity-65"
                            style={{
                              background: `linear-gradient(270deg, ${goldBorder} 0%, transparent 100%)`,
                            }}
                          />
                        </div>
                      </div>

                      {/* Right Side Player Bust Portrait Rising Above Top Border */}
                      <div
                        className="absolute right-3 bottom-0 pointer-events-none flex items-end justify-center"
                        style={{
                          width: bustW,
                          height: bustH,
                          borderBottomRightRadius: Math.max(0, cardR - 2),
                          overflow: 'hidden',
                        }}
                      >
                        {proxiedPhoto ? (
                          <img
                            src={proxiedPhoto}
                            alt={sc.playerName}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-contain object-bottom"
                            style={{
                              filter:
                                'drop-shadow(0 4px 10px rgba(0, 0, 0, 0.72))',
                            }}
                          />
                        ) : proxiedTeamLogo ? (
                          <div
                            className="mb-2 rounded-full overflow-hidden flex items-center justify-center"
                            style={{
                              width: Math.round(rowH * 0.72),
                              height: Math.round(rowH * 0.72),
                              backgroundColor: isFlagLogo ? '#111111' : '#FFFFFF',
                              padding: isFlagLogo ? 0 : 4,
                              border: `1.5px solid ${goldBorder}`,
                            }}
                          >
                            <img
                              src={proxiedTeamLogo}
                              alt=""
                              referrerPolicy="no-referrer"
                              className={
                                isFlagLogo
                                  ? 'w-full h-full object-cover rounded-full'
                                  : 'w-full h-full object-contain'
                              }
                            />
                          </div>
                        ) : (
                          <div
                            className="mb-2 rounded-full flex items-center justify-center font-display font-black"
                            style={{
                              width: Math.round(rowH * 0.72),
                              height: Math.round(rowH * 0.72),
                              backgroundColor: '#1E1C18',
                              color: goldAccent,
                              fontSize: Math.round(rowH * 0.28),
                              border: `1.5px solid ${goldBorder}`,
                            }}
                          >
                            {sc.playerName.trim().slice(0, 2)}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Clean Minimal Luxury Footer (only if user configured brand or handle) */}
            {hasFooterText && (
              <footer
                dir={isFr ? 'ltr' : 'rtl'}
                className="flex items-center justify-between gap-2 pt-2 mt-1 shrink-0"
                style={{
                  height: footerH,
                  borderTop: `1px solid ${palette.divider}`,
                }}
              >
                <span
                  className="font-display font-bold text-[11px] truncate"
                  style={{ color: palette.textSecondary }}
                >
                  {config.brandName.trim()}
                </span>
                {config.socialHandle.trim() && (
                  <span
                    className="font-mono-tabular font-bold text-[11px] shrink-0"
                    style={{ color: goldAccent }}
                    dir="ltr"
                  >
                    @{config.socialHandle.trim()}
                  </span>
                )}
              </footer>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Design #1 (afcon-emerald): Black & Gold Dual-Player Broadcast Matchup Poster
  const heroMatch = config.matches[0];
  const isFr = config.lang === 'fr';
  const textMain = palette.isLight ? '#090A0D' : '#FFFFFF';
  const dividerColor = palette.isLight ? '#0F172A' : '#FFFFFF';
  const goldTitleColor = config.accentColorOverride || '#F5C400';
  const datePillBg = '#E2F400';

  const headerH = isStory ? 74 : isSquare ? 58 : 64;
  const footerH = isStory ? 92 : isSquare ? 76 : 82;
  const headerLogoSize = Math.min(
    headerH - 8,
    Math.max(34, Math.round(46 * logoScale))
  );
  const centerLogoSize = Math.min(
    118,
    Math.max(54, Math.round((isSquare ? 88 : isStory ? 106 : 96) * logoScale))
  );
  const flagSize = Math.min(
    126,
    Math.max(66, Math.round((isSquare ? 96 : isStory ? 112 : 104) * logoScale))
  );

  const tournamentHeading = (
    config.tournamentTitle ||
    heroMatch?.leagueName ||
    (isFr ? 'COUPE DU MONDE' : 'كأس العالم دور المجموعات')
  ).trim();
  const roundTitle = (
    heroMatch?.roundLabel ||
    config.roundHeading ||
    (isFr ? 'Journée 1' : 'الجولة الأولى')
  ).trim();
  const dateLabel = toLatinDigits(
    (heroMatch?.matchDate || config.dateHeading || (isFr ? "Aujourd'hui" : 'اليوم')).trim()
  );
  const leagueLogoUrl = config.leagueLogo || heroMatch?.leagueLogo || '';

  const hasScore =
    heroMatch &&
    typeof heroMatch.homeScore === 'number' &&
    typeof heroMatch.awayScore === 'number';
  const dualTimes = heroMatch
    ? computeSelectedAndMakkahTimes(
        heroMatch,
        config.timezoneId,
        'morocco',
        isFr,
        false
      )
    : {
        primaryTime: '20:00',
        primaryLabel: isFr ? 'Heure Maroc' : 'توقيت المغرب',
        makkahTime: '22:00',
        makkahLabel: isFr ? 'La Mecque' : 'مكة المكرمة',
      };

  const leftPlayerUrl =
    heroMatch?.homePlayerUrl ||
    (heroMatch?.portraitSource === 'custom' && heroMatch.customPortraitUrl
      ? heroMatch.customPortraitUrl
      : '');
  const rightPlayerUrl = heroMatch?.awayPlayerUrl || '';

  const leftPt = {
    scale: heroMatch?.homePlayerTransform?.scale ?? 1,
    x: heroMatch?.homePlayerTransform?.x ?? 0,
    y: heroMatch?.homePlayerTransform?.y ?? 0,
    flipX: Boolean(heroMatch?.homePlayerTransform?.flipX),
  };
  const rightPt = {
    scale: heroMatch?.awayPlayerTransform?.scale ?? 1,
    x: heroMatch?.awayPlayerTransform?.x ?? 0,
    y: heroMatch?.awayPlayerTransform?.y ?? 0,
    flipX: Boolean(heroMatch?.awayPlayerTransform?.flipX),
  };

  const broadcasterRaw = isChannelBadgeEnabled(config)
    ? (heroMatch?.broadcaster || '').trim()
    : '';
  const channelNum = (heroMatch?.channelNumber || '').trim();
  const isBein = /bein/i.test(broadcasterRaw);
  const beinSubLabel = 'MAX';
  const commentatorText = isCommentatorBadgeEnabled(config)
    ? (heroMatch?.commentatorName || '').trim()
    : '';

  const renderDesign1TeamBadge = (
    customLogo: string | undefined,
    flag: MatchItem['homeFlag']
  ) => {
    if (customLogo && !isCircularFlagUrl(customLogo)) {
      return (
        <div
          className="flex items-center justify-center shrink-0"
          style={{ width: flagSize, height: flagSize }}
        >
          <img
            src={ensureProxiedUrl(customLogo)}
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-full object-contain drop-shadow-[0_6px_14px_rgba(0,0,0,0.55)]"
          />
        </div>
      );
    }
    return (
      <div
        className="rounded-full overflow-hidden shrink-0"
        style={{
          width: flagSize,
          height: flagSize,
          border: `1.5px solid ${dividerColor}`,
          boxShadow: '0 6px 16px rgba(0, 0, 0, 0.5)',
        }}
      >
        <TeamFlagSvg
          flag={flag}
          customUrl={ensureProxiedUrl(customLogo)}
          className="w-full h-full"
        />
      </div>
    );
  };

  return (
    <div
      ref={containerRef}
      dir="ltr"
      className={`relative w-full overflow-hidden select-none ${className}`}
      style={{
        aspectRatio: cssAspectRatio,
        backgroundColor: palette.bgBase,
      }}
    >
      <div
        style={{
          width: logicalW,
          height: logicalH,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          background: palette.bgGradient,
          filter: toneFilter,
        }}
        className="relative overflow-hidden flex flex-col justify-between"
      >
        {isTransparent && (
          <TransparentCheckerboardSvg
            width={logicalW}
            height={logicalH}
            isLight={palette.isLight}
          />
        )}

        {shouldShowBackdrop && palette.backdropImage && (
          <img
            src={palette.backdropImage}
            alt=""
            referrerPolicy="no-referrer"
            className={`absolute inset-0 w-full h-full object-cover pointer-events-none ${
              isCustomBackdrop ? '' : 'scale-110'
            }`}
            style={{
              opacity: palette.backdropOpacity,
              mixBlendMode: isCustomBackdrop
                ? 'normal'
                : palette.isLight
                ? 'multiply'
                : 'screen',
            }}
          />
        )}

        {config.showWatermark && config.brandName.trim() && (
          <div
            className="absolute inset-0 pointer-events-none flex items-center justify-center overflow-hidden"
            style={{ opacity: palette.isLight ? 0.03 : 0.03 }}
          >
            <div
              className="font-numeric font-extrabold tracking-widest uppercase -rotate-12 whitespace-nowrap"
              style={{ fontSize: 120, color: textMain }}
            >
              {config.brandName.trim()}
            </div>
          </div>
        )}

        {/* TOP HEADER BAR WITH FULL-WIDTH CRISP WHITE BOTTOM LINE */}
        <header
          dir="ltr"
          className="relative z-20 flex items-center justify-between px-4 shrink-0"
          style={{
            height: headerH,
            borderBottom: `3px solid ${dividerColor}`,
          }}
        >
          {/* Tournament Title in Bold Gold */}
          <div className="flex-1 flex items-center justify-center min-w-0 pr-2 pl-2">
            <h1
              dir={isFr ? 'ltr' : 'rtl'}
              className="font-display font-black text-center leading-tight truncate max-w-full"
              style={{
                fontSize: isStory ? 30 : isSquare ? 28 : 29,
                color: goldTitleColor,
              }}
            >
              {tournamentHeading}
            </h1>
          </div>

          {/* Top-Right Competition Logo */}
          <div
            className="flex items-center justify-center shrink-0"
            style={{
              width: Math.max(46, headerLogoSize),
              height: Math.max(46, headerLogoSize),
            }}
          >
            {leagueLogoUrl ? (
              <img
                src={ensureProxiedUrl(leagueLogoUrl)}
                alt=""
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            ) : config.leagueBadgeText.trim() ? (
              <span
                className="font-numeric font-black text-xs tracking-wider uppercase"
                style={{ color: textMain }}
              >
                {config.leagueBadgeText.trim()}
              </span>
            ) : null}
          </div>
        </header>

        {/* MAIN STAGE BETWEEN TOP AND BOTTOM WHITE LINES */}
        <main className="relative z-10 flex-1 overflow-hidden flex flex-col items-center justify-between">
          {/* Left Player Cutout (flush to bottom divider line) */}
          {leftPlayerUrl && (
            <div
              className="absolute left-0 bottom-0 pointer-events-none overflow-hidden flex items-end justify-start z-10"
              style={{
                width: isStory ? 215 : isSquare ? 182 : 196,
                height: isStory ? 540 : isSquare ? 368 : 445,
              }}
            >
              <img
                src={ensureProxiedUrl(leftPlayerUrl)}
                alt=""
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain object-bottom"
                style={{
                  transform: `translate(${leftPt.x}px, ${leftPt.y}px) scale(${
                    leftPt.flipX ? -leftPt.scale : leftPt.scale
                  }, ${leftPt.scale})`,
                  transformOrigin: 'bottom center',
                }}
              />
            </div>
          )}

          {/* Right Player Cutout (flush to bottom divider line) */}
          {rightPlayerUrl && (
            <div
              className="absolute right-0 bottom-0 pointer-events-none overflow-hidden flex items-end justify-end z-10"
              style={{
                width: isStory ? 215 : isSquare ? 182 : 196,
                height: isStory ? 540 : isSquare ? 368 : 445,
              }}
            >
              <img
                src={ensureProxiedUrl(rightPlayerUrl)}
                alt=""
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain object-bottom"
                style={{
                  transform: `translate(${rightPt.x}px, ${rightPt.y}px) scale(${
                    rightPt.flipX ? -rightPt.scale : rightPt.scale
                  }, ${rightPt.scale})`,
                  transformOrigin: 'bottom center',
                }}
              />
            </div>
          )}

          {/* Top-Center Bold White Round Label */}
          <div
            dir={isFr ? 'ltr' : 'rtl'}
            className="relative z-20 font-display font-black text-center leading-tight px-4 max-w-[85%] truncate"
            style={{
              marginTop: isStory ? 34 : isSquare ? 16 : 24,
              fontSize: isStory ? 29 : isSquare ? 23 : 26,
              color: textMain,
              transform: resolveCenteredBlockShiftX(config.contentAlign, 62)
                ? `translateX(${resolveCenteredBlockShiftX(config.contentAlign, 62)}px)`
                : undefined,
            }}
          >
            {roundTitle}
          </div>

          {/* Center Matchup Flags/Crests + Team Names + Center Competition Logo */}
          {heroMatch && (
            <div
              className="relative z-20 flex-1 flex flex-col items-center justify-center w-full px-4"
              style={{
                transform: resolveCenteredBlockShiftX(config.contentAlign, 62)
                  ? `translateX(${resolveCenteredBlockShiftX(config.contentAlign, 62)}px)`
                  : undefined,
              }}
            >
              {/* Two Circular Flags / Crests Side-by-Side */}
              <div
                dir="ltr"
                className="flex items-start justify-center"
                style={{ gap: isStory ? 46 : isSquare ? 34 : 40 }}
              >
                {/* Left Team (Home) */}
                <div className="flex flex-col items-center">
                  {renderDesign1TeamBadge(
                    heroMatch.homeCustomLogo,
                    heroMatch.homeFlag
                  )}
                  <div className="relative mt-2 flex flex-col items-center">
                    <span
                      dir="rtl"
                      className="font-display font-medium text-center leading-tight whitespace-nowrap"
                      style={{
                        fontSize: isStory ? 28 : isSquare ? 24 : 26,
                        color: textMain,
                        maxWidth: 145,
                      }}
                    >
                      {formatPosterTeamName(heroMatch.homeTeam)}
                    </span>
                    <div
                      className="w-[105px] h-[3px] -mt-0.5 rounded-full pointer-events-none"
                      style={{
                        background:
                          'radial-gradient(ellipse at center, rgba(220,38,38,0.55) 0%, rgba(220,38,38,0) 75%)',
                      }}
                    />
                  </div>
                </div>

                {/* Right Team (Away) */}
                <div className="flex flex-col items-center">
                  {renderDesign1TeamBadge(
                    heroMatch.awayCustomLogo,
                    heroMatch.awayFlag
                  )}
                  <div className="relative mt-2 flex flex-col items-center">
                    <span
                      dir="rtl"
                      className="font-display font-medium text-center leading-tight whitespace-nowrap"
                      style={{
                        fontSize: isStory ? 28 : isSquare ? 24 : 26,
                        color: textMain,
                        maxWidth: 145,
                      }}
                    >
                      {formatPosterTeamName(heroMatch.awayTeam)}
                    </span>
                    <div
                      className="w-[105px] h-[3px] -mt-0.5 rounded-full pointer-events-none"
                      style={{
                        background:
                          'radial-gradient(ellipse at center, rgba(148,197,255,0.52) 0%, rgba(148,197,255,0) 75%)',
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Optional Live/Final Score Badge if match already has a score */}
              {hasScore && (
                <div
                  dir="ltr"
                  className="mt-1.5 px-3 py-0.5 rounded-md font-display font-black tabular-nums leading-none"
                  style={{
                    backgroundColor: 'rgba(255,255,255,0.12)',
                    color: goldTitleColor,
                    fontSize: isStory ? 24 : 20,
                  }}
                >
                  {heroMatch.homeScore} - {heroMatch.awayScore}
                </div>
              )}

              {/* Center Competition Logo between players */}
              <div
                className="flex items-center justify-center shrink-0"
                style={{
                  marginTop: isStory ? 22 : isSquare ? 10 : 16,
                  width: centerLogoSize,
                  height: centerLogoSize,
                }}
              >
                {leagueLogoUrl ? (
                  <img
                    src={ensureProxiedUrl(leagueLogoUrl)}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain drop-shadow-[0_4px_14px_rgba(0,0,0,0.6)]"
                  />
                ) : config.leagueBadgeText.trim() ? (
                  <span
                    className="font-numeric font-black tracking-wider uppercase text-center"
                    style={{
                      fontSize: isStory ? 28 : 24,
                      color: textMain,
                    }}
                  >
                    {config.leagueBadgeText.trim()}
                  </span>
                ) : null}
              </div>
            </div>
          )}

          {/* Vivid Chartreuse-Yellow Date Banner */}
          <div
            className="relative z-30 flex items-center justify-center shrink-0"
            style={{
              marginBottom: isStory ? 24 : isSquare ? 14 : 18,
              transform: resolveCenteredBlockShiftX(config.contentAlign, 62)
                ? `translateX(${resolveCenteredBlockShiftX(config.contentAlign, 62)}px)`
                : undefined,
            }}
          >
            <div
              dir={isFr ? 'ltr' : 'rtl'}
              className="inline-flex items-center justify-center rounded-[9px]"
              style={{
                backgroundColor: datePillBg,
                padding: isStory ? '7px 26px' : '5px 22px',
                boxShadow: '0 4px 16px rgba(0, 0, 0, 0.55)',
              }}
            >
              <span
                className="font-display font-black leading-tight whitespace-nowrap"
                style={{
                  color: '#000000',
                  fontSize: isStory ? 24 : isSquare ? 20.5 : 22,
                }}
              >
                {dateLabel}
              </span>
            </div>
          </div>
        </main>

        {/* BOTTOM FOOTER BAR WITH FULL-WIDTH CRISP WHITE TOP LINE */}
        <footer
          dir="ltr"
          className="relative z-20 flex items-center justify-end shrink-0 px-4"
          style={{
            height: footerH,
            borderTop: `3px solid ${dividerColor}`,
            gap: isStory ? 26 : 22,
          }}
        >
          {/* Optional Brand Handle on Far Left if User Set It */}
          {(config.socialHandle.trim() || config.brandName.trim()) && (
            <div className="mr-auto min-w-0 max-w-[110px]">
              <span
                className="font-numeric italic font-black tracking-tight truncate block leading-none"
                style={{
                  fontSize: isStory ? 15 : 13,
                  color: palette.textMuted,
                }}
              >
                {config.socialHandle.trim() || config.brandName.trim()}
              </span>
            </div>
          )}

          {/* Time Block #1: Morocco Time */}
          <div className="flex flex-col items-center justify-center shrink-0 min-w-[92px]">
            <span
              className="font-display font-black tabular-nums leading-none"
              style={{
                fontSize: isStory ? 34 : 29,
                color: textMain,
              }}
            >
              {dualTimes.primaryTime}
            </span>
            <span
              dir="rtl"
              className="font-display font-bold leading-tight mt-1 whitespace-nowrap"
              style={{
                fontSize: isStory ? 14 : 12.5,
                color: textMain,
              }}
            >
              {dualTimes.primaryLabel}
            </span>
          </div>

          {/* Time Block #2: Makkah Time */}
          <div className="flex flex-col items-center justify-center shrink-0 min-w-[92px]">
            <span
              className="font-display font-black tabular-nums leading-none"
              style={{
                fontSize: isStory ? 34 : 29,
                color: textMain,
              }}
            >
              {dualTimes.makkahTime}
            </span>
            <span
              dir="rtl"
              className="font-display font-bold leading-tight mt-1 whitespace-nowrap"
              style={{
                fontSize: isStory ? 14 : 12.5,
                color: textMain,
              }}
            >
              {dualTimes.makkahLabel}
            </span>
          </div>

          {/* Far Right: Optional Broadcast Channel Logo Badge + Commentator Name */}
          <div className="flex flex-col items-center justify-center shrink-0 min-w-[106px]">
            {broadcasterRaw && (
              <BroadcastChannelLogo
                broadcaster={broadcasterRaw}
                channelNumber={channelNum}
                height={isStory ? 24 : 22}
              />
            )}
            {commentatorText && (
              <div
                dir="rtl"
                className={`inline-flex items-center justify-center gap-1 max-w-[126px] ${
                  broadcasterRaw ? 'mt-1' : ''
                }`}
              >
                <Mic
                  className="shrink-0"
                  style={{
                    width: 11,
                    height: 11,
                    color: broadcasterRaw
                      ? resolveBroadcastChannelBrand(broadcasterRaw, channelNum).accent
                      : '#FBBF24',
                  }}
                />
                <span
                  className="font-display font-black leading-tight truncate text-center"
                  style={{
                    fontSize: isStory ? 14.5 : 13.5,
                    color: textMain,
                  }}
                >
                  {commentatorText}
                </span>
              </div>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
};

export const BroadcastPoster: React.FC<BroadcastPosterProps> = ({
  config,
  portraits,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  const logicalW = 540;
  const logicalH =
    config.aspect === '9:16' ? 960 : config.aspect === '1:1' ? 540 : 675;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 0) setScale(w / logicalW);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [logicalW, config.template, config.aspect]);

  const badge = getOptional433BadgeMetrics(config);
  const cornerBadge = resolveCornerBrandBadge(config);
  const showOverlayBroadcast = shouldShowBroadcastOverlay(config);

  return (
    <div className={`relative w-full overflow-hidden ${className}`}>
      <BroadcastPosterCore
        config={config}
        portraits={portraits}
        containerRef={containerRef}
        scale={scale}
      />
      {(cornerBadge !== 'none' || showOverlayBroadcast) && (
        <div
          dir="ltr"
          className="absolute inset-0 pointer-events-none overflow-hidden"
          style={{ zIndex: 80 }}
        >
          <div
            style={{
              width: logicalW,
              height: logicalH,
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
            }}
            className="relative"
          >
            {cornerBadge === '433' ? (
              <div
                className="absolute flex flex-col items-center justify-center rounded-full"
                style={{
                  left: badge.left,
                  top: badge.top,
                  width: badge.size,
                  height: badge.size,
                  backgroundColor: '#E2FA1C',
                  boxShadow: '0 3px 12px rgba(0,0,0,0.55)',
                }}
              >
                <span
                  className="font-display font-black italic leading-none tracking-tighter"
                  style={{
                    fontSize: Math.round(badge.size * 0.36),
                    color: '#07090C',
                    marginTop: 1,
                  }}
                >
                  433
                </span>
                <span
                  className="font-display font-black uppercase leading-none tracking-tight"
                  style={{
                    fontSize: Math.max(5, Math.round(badge.size * 0.16)),
                    color: '#07090C',
                    marginTop: 0.5,
                  }}
                >
                  SCORES
                </span>
              </div>
            ) : cornerBadge === 'lkooora-one' ? (
              <div
                className="absolute rounded-full overflow-hidden"
                style={{
                  left: badge.left,
                  top: badge.top,
                  width: badge.size,
                  height: badge.size,
                  backgroundColor: '#040507',
                  border: '1.5px solid rgba(255,255,255,0.28)',
                  boxShadow: '0 3px 12px rgba(0,0,0,0.62)',
                }}
              >
                <img
                  src={LKOOORA_ONE_BADGE_URL}
                  alt="Lkooora-one"
                  referrerPolicy="no-referrer"
                  className="absolute max-w-none pointer-events-none"
                  style={{
                    width: `${LKOOORA_ONE_BADGE_CROP.widthPct}%`,
                    height: `${LKOOORA_ONE_BADGE_CROP.heightPct}%`,
                    left: `${LKOOORA_ONE_BADGE_CROP.leftPct}%`,
                    top: `${LKOOORA_ONE_BADGE_CROP.topPct}%`,
                  }}
                />
              </div>
            ) : null}

            {showOverlayBroadcast && <BroadcastOverlayBadge config={config} />}
          </div>
        </div>
      )}
    </div>
  );
};
