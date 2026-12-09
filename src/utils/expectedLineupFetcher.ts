import {
  LINEUP_FORMATIONS,
  normalizeFormationId,
} from '../data/lineupFormations';
import { AppLang } from '../i18n';
import {
  GoalApiMatchCenterData,
  GoalApiSquadPlayer,
  LineupFormationId,
  LineupPlayerSlot,
} from '../types/poster';

export interface ExpectedLineupApiStarter {
  id: string;
  name: string;
  number: string;
  positionAr: string;
  photo?: string;
  isCaptain?: boolean;
  rating?: string;
  inSquad?: boolean;
}

export type ExpectedLineupSourceKind =
  | 'goalapi-official'
  | '365scores-expected'
  | '365scores-official'
  | 'previous-match-and-squad'
  | 'previous-match-only'
  | 'squad-only';

export interface ExpectedLineupApiResponse {
  ok: boolean;
  message?: string;
  expectedLineup?: {
    teamId: string;
    teamName: string;
    teamLogo?: string;
    coach?: string;
    formation?: string;
    source: ExpectedLineupSourceKind;
    sourceMatch?: {
      id: string;
      opponentName: string;
      date?: string;
      scoreText?: string;
    } | null;
    starting: ExpectedLineupApiStarter[];
    squad: GoalApiSquadPlayer[];
  };
}

export interface ResolvedTeamExpectedLineup {
  teamId: string;
  teamName: string;
  teamLogo?: string;
  coach: string;
  formation: LineupFormationId;
  players: LineupPlayerSlot[];
  squad: GoalApiSquadPlayer[];
  sourceLabel: string;
  source: ExpectedLineupSourceKind;
  isOfficial: boolean;
}

export function proxyLineupPhoto(rawUrl?: string): string | undefined {
  if (!rawUrl) return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/api/image-proxy') || trimmed.startsWith('data:')) {
    return trimmed;
  }
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return `/api/image-proxy?url=${encodeURIComponent(trimmed)}`;
  }
  return trimmed;
}

export function normalizePlayerCompareKey(name: string): string {
  return String(name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function classifySquadPosition(
  positionAr?: string
): 'gk' | 'def' | 'mid' | 'fwd' {
  const p = String(positionAr || '').toLowerCase();
  if (/حارس|goalkeeper|\bgk\b|gardien/.test(p)) return 'gk';
  if (/دفاع|مدافع|ظهير|defender|\bdef\b|défenseur/.test(p)) return 'def';
  if (/وسط|محور|ارتكاز|midfield|\bmid\b|milieu/.test(p)) return 'mid';
  if (/هجوم|مهاجم|جناح|forward|striker|attacker|\bfwd\b|attaquant/.test(p)) {
    return 'fwd';
  }
  return 'mid';
}

export function enrichLineupPlayersWithSquad(
  players: LineupPlayerSlot[],
  squad: GoalApiSquadPlayer[]
): LineupPlayerSlot[] {
  if (!squad.length) return players;

  const byId = new Map<string, GoalApiSquadPlayer>();
  const byNum = new Map<string, GoalApiSquadPlayer[]>();
  const byName = new Map<string, GoalApiSquadPlayer>();

  for (const sp of squad) {
    if (sp.id) byId.set(String(sp.id), sp);
    const numKey = String(sp.number || '').trim();
    if (numKey) {
      const list = byNum.get(numKey) || [];
      list.push(sp);
      byNum.set(numKey, list);
    }
    const nameKey = normalizePlayerCompareKey(sp.name);
    if (nameKey) byName.set(nameKey, sp);
  }

  return players.map((player) => {
    if (player.photoUrl && player.number) return player;
    let matched: GoalApiSquadPlayer | undefined;

    if (player.id && byId.has(String(player.id))) {
      matched = byId.get(String(player.id));
    }
    if (!matched && player.name) {
      const key = normalizePlayerCompareKey(player.name);
      if (key && byName.has(key)) {
        matched = byName.get(key);
      } else if (key) {
        const tokens = key.split(' ').filter((t) => t.length >= 2);
        const lastToken = tokens[tokens.length - 1];
        if (lastToken) {
          matched = squad.find((sp) =>
            normalizePlayerCompareKey(sp.name).includes(lastToken)
          );
        }
      }
    }
    if (!matched && player.number) {
      const candidates = byNum.get(String(player.number).trim()) || [];
      if (candidates.length === 1) {
        matched = candidates[0];
      }
    }

    if (!matched) return player;
    return {
      ...player,
      photoUrl: player.photoUrl || proxyLineupPhoto(matched.photo),
      number: player.number || matched.number || '',
    };
  });
}

export async function fetchTeamExpectedLineup(
  teamId: string,
  options: {
    excludeFixtureId?: string;
    teamNameEn?: string;
    teamNameAr?: string;
    opponentNameEn?: string;
    opponentNameAr?: string;
    matchDate?: string;
    matchId?: string;
    side?: 'home' | 'away';
    lang?: AppLang;
  } = {}
): Promise<ResolvedTeamExpectedLineup | null> {
  const cleanId = String(teamId || '').trim();
  if (!cleanId) return null;

  const lang = options.lang || 'ar';
  const params = new URLSearchParams();
  if (options.excludeFixtureId) {
    params.set('excludeFixtureId', options.excludeFixtureId);
  }
  if (options.teamNameEn) params.set('teamNameEn', options.teamNameEn);
  if (options.teamNameAr) params.set('teamNameAr', options.teamNameAr);
  if (options.opponentNameEn) params.set('opponentNameEn', options.opponentNameEn);
  if (options.opponentNameAr) params.set('opponentNameAr', options.opponentNameAr);
  if (options.matchDate) params.set('matchDate', options.matchDate);

  const qs = params.toString();
  const url = `/api/goalapi/team/${encodeURIComponent(cleanId)}/expected-lineup${
    qs ? `?${qs}` : ''
  }`;

  const matchCenterPromise: Promise<GoalApiMatchCenterData | null> =
    options.matchId
      ? fetch(`/api/goalapi/match/${encodeURIComponent(options.matchId)}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((j: { ok?: boolean; matchCenter?: GoalApiMatchCenterData } | null) =>
            j?.ok && j.matchCenter ? j.matchCenter : null
          )
          .catch(() => null)
      : Promise.resolve(null);

  const [res, matchCenter] = await Promise.all([fetch(url), matchCenterPromise]);
  const json = (await res.json()) as ExpectedLineupApiResponse;
  const el = res.ok && json?.ok && json.expectedLineup ? json.expectedLineup : null;

  let officialTeamLineup:
    | {
        formation?: string;
        coach?: string;
        starting: Array<{
          id: string;
          name: string;
          number: string;
          positionAr: string;
          isCaptain?: boolean;
        }>;
      }
    | null = null;

  if (matchCenter?.lineups) {
    const resolvedSide: 'home' | 'away' | null =
      options.side ||
      (matchCenter.fixture?.homeTeamId &&
      String(matchCenter.fixture.homeTeamId) === cleanId
        ? 'home'
        : matchCenter.fixture?.awayTeamId &&
          String(matchCenter.fixture.awayTeamId) === cleanId
        ? 'away'
        : null);
    const candidate =
      resolvedSide === 'home'
        ? matchCenter.lineups.home
        : resolvedSide === 'away'
        ? matchCenter.lineups.away
        : null;
    if (candidate && Array.isArray(candidate.starting) && candidate.starting.length > 0) {
      officialTeamLineup = candidate;
    }
  }

  if (!el && !officialTeamLineup) {
    return null;
  }

  const proxiedSquad: GoalApiSquadPlayer[] = (el?.squad || []).map((sp) => ({
    ...sp,
    photo: proxyLineupPhoto(sp.photo) || '',
  }));

  const formation = normalizeFormationId(
    (officialTeamLineup?.formation || el?.formation || '4-3-3')
  );
  const defSlots = LINEUP_FORMATIONS[formation].slots;

  const players: LineupPlayerSlot[] = officialTeamLineup
    ? defSlots.map((slot, idx) => {
        const sp = officialTeamLineup!.starting[idx];
        return {
          id: sp?.id || `official-p-${idx + 1}`,
          name: sp?.name || `${lang === 'fr' ? 'Joueur' : 'لاعب'} ${idx + 1}`,
          number: sp?.number || String(idx + 1),
          positionCode: slot.positionCode,
          isCaptain: Boolean(sp?.isCaptain),
        };
      })
    : defSlots.map((slot, idx) => {
        const sp = el?.starting?.[idx];
        return {
          id: sp?.id || `prev-p-${idx + 1}`,
          name: sp?.name || `${lang === 'fr' ? 'Joueur' : 'لاعب'} ${idx + 1}`,
          number: sp?.number || String(idx + 1),
          positionCode: slot.positionCode,
          photoUrl: proxyLineupPhoto(sp?.photo),
          isCaptain: Boolean(sp?.isCaptain),
          rating: sp?.rating,
        };
      });

  let enrichedPlayers = enrichLineupPlayersWithSquad(players, proxiedSquad);
  const stillMissingPhotos = enrichedPlayers.filter(
    (p) =>
      !p.photoUrl &&
      p.name.trim().length >= 2 &&
      !/^(لاعب|Joueur)\s+\d+$/i.test(p.name.trim())
  );
  if (stillMissingPhotos.length > 0) {
    try {
      const resolvedPhotos = await fetchLineupPlayerPhotos(stillMissingPhotos, {
        teamId: el?.teamId || cleanId,
        teamName: el?.teamName || options.teamNameAr,
        teamNameEn: options.teamNameEn,
      });
      if (Object.keys(resolvedPhotos).length > 0) {
        enrichedPlayers = enrichedPlayers.map((p) =>
          p.photoUrl
            ? p
            : resolvedPhotos[p.id]
            ? { ...p, photoUrl: resolvedPhotos[p.id] }
            : p
        );
      }
    } catch {
      // Non-fatal; keep existing lineup players
    }
  }

  const resolvedSource: ExpectedLineupSourceKind = officialTeamLineup
    ? 'goalapi-official'
    : el?.source || 'squad-only';
  const isOfficial =
    resolvedSource === 'goalapi-official' ||
    resolvedSource === '365scores-official';

  let sourceLabel = '';
  if (resolvedSource === 'goalapi-official') {
    sourceLabel =
      lang === 'fr'
        ? proxiedSquad.length > 0
          ? 'Compo officielle · Effectif prêt'
          : 'Composition officielle du match'
        : proxiedSquad.length > 0
        ? 'التشكيلة الرسمية · قائمة الفريق متاحة للتبديل'
        : 'التشكيلة الرسمية للمباراة';
  } else if (resolvedSource === '365scores-expected') {
    const opp = el?.sourceMatch?.opponentName;
    sourceLabel =
      lang === 'fr'
        ? opp
          ? `Compo probable 365Scores vs ${opp}`
          : 'Compo probable depuis 365Scores'
        : opp
        ? `التشكيلة المتوقعة من 365Scores ضد ${opp}`
        : 'التشكيلة المتوقعة من 365Scores';
  } else if (resolvedSource === '365scores-official') {
    const opp = el?.sourceMatch?.opponentName;
    sourceLabel =
      lang === 'fr'
        ? opp
          ? `Compo confirmée 365Scores vs ${opp}`
          : 'Compo confirmée depuis 365Scores'
        : opp
        ? `التشكيلة الرسمية المؤكدة من 365Scores ضد ${opp}`
        : 'التشكيلة الرسمية المؤكدة من 365Scores';
  } else if (
    resolvedSource === 'previous-match-and-squad' &&
    el?.sourceMatch?.opponentName
  ) {
    sourceLabel =
      lang === 'fr'
        ? `Dernier 11 vs ${el.sourceMatch.opponentName} · Effectif actuel`
        : `التشكيلة السابقة ضد ${el.sourceMatch.opponentName} · معتمدة من قائمة الفريق`;
  } else if (
    resolvedSource === 'previous-match-only' &&
    el?.sourceMatch?.opponentName
  ) {
    sourceLabel =
      lang === 'fr'
        ? `Dernier 11 vs ${el.sourceMatch.opponentName}`
        : `التشكيلة السابقة ضد ${el.sourceMatch.opponentName}`;
  } else if (proxiedSquad.length > 0) {
    sourceLabel =
      lang === 'fr'
        ? `Basée sur l'effectif actuel (${proxiedSquad.length} joueurs)`
        : `معتمدة من قائمة الفريق (${proxiedSquad.length} لاعبًا)`;
  }

  return {
    teamId: el?.teamId || cleanId,
    teamName: el?.teamName || options.teamNameAr || '',
    teamLogo: el?.teamLogo
      ? el.teamLogo.startsWith('https://')
        ? `/api/image-proxy?url=${encodeURIComponent(el.teamLogo)}&format=png`
        : el.teamLogo
      : undefined,
    coach: officialTeamLineup?.coach || el?.coach || '',
    formation,
    players: enrichedPlayers,
    squad: proxiedSquad,
    sourceLabel,
    source: resolvedSource,
    isOfficial,
  };
}

export async function fetchLineupPlayerPhotos(
  players: LineupPlayerSlot[],
  teamMeta?: {
    teamId?: string;
    teamName?: string;
    teamNameEn?: string;
  }
): Promise<Record<string, string>> {
  const candidates = players
    .filter(
      (p) =>
        p.name.trim().length >= 2 &&
        !/^(لاعب|Joueur)\s+\d+$/i.test(p.name.trim())
    )
    .slice(0, 15)
    .map((p) => ({
      id: p.id,
      name: p.name.trim(),
      number: p.number || '',
    }));

  if (candidates.length === 0) return {};

  const res = await fetch('/api/players/resolve-lineup-photos', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      teamId: teamMeta?.teamId,
      teamName: teamMeta?.teamName,
      teamNameEn: teamMeta?.teamNameEn,
      players: candidates,
    }),
  });

  if (!res.ok) return {};
  const json = (await res.json()) as {
    ok?: boolean;
    photos?: Record<string, string>;
  };

  if (!json?.ok || !json.photos) return {};

  const proxied: Record<string, string> = {};
  for (const [slotId, rawUrl] of Object.entries(json.photos)) {
    const safeUrl = proxyLineupPhoto(rawUrl);
    if (safeUrl) {
      proxied[slotId] = safeUrl;
    }
  }
  return proxied;
}

export interface LineupRatings365Result {
  source: '365scores';
  gameId: number;
  matchLabelAr: string;
  matchDate: string;
  teamNameAr: string;
  opponentNameAr: string;
  formation: LineupFormationId;
  coach: string;
  matchedRatings: Record<string, string>;
  matchedCount: number;
  starting: LineupPlayerSlot[];
}

export async function fetchLineupRatingsFrom365Scores(params: {
  teamNameAr?: string;
  teamNameEn?: string;
  opponentNameAr?: string;
  opponentNameEn?: string;
  matchDateIso?: string;
  players: LineupPlayerSlot[];
  lang?: AppLang;
}): Promise<{ ok: boolean; result?: LineupRatings365Result; message?: string }> {
  const lang = params.lang || 'ar';
  try {
    const res = await fetch('/api/365scores/lineup-ratings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        teamNameAr: params.teamNameAr,
        teamNameEn: params.teamNameEn,
        opponentNameAr: params.opponentNameAr,
        opponentNameEn: params.opponentNameEn,
        matchDateIso: params.matchDateIso,
        players: params.players.map((p) => ({
          id: p.id,
          name: p.name,
          number: p.number,
        })),
      }),
    });

    const json = (await res.json()) as {
      ok?: boolean;
      message?: string;
      ratingsResult?: {
        source: '365scores';
        gameId: number;
        matchLabelAr: string;
        matchDate: string;
        teamNameAr: string;
        opponentNameAr: string;
        formation: string;
        coach: string;
        matchedRatings: Record<string, string>;
        matchedCount: number;
        starting: Array<{
          id: string;
          name: string;
          nameEn?: string;
          number: string;
          positionAr: string;
          photo: string;
          isCaptain: boolean;
          rating?: string;
        }>;
      };
    };

    if (!res.ok || !json?.ok || !json.ratingsResult) {
      return {
        ok: false,
        message:
          json?.message ||
          (lang === 'fr'
            ? 'Aucune note trouvée sur 365Scores pour cette équipe.'
            : 'لم يتم العثور على تقييمات لاعبين لهذا الفريق على 365Scores.'),
      };
    }

    const rr = json.ratingsResult;
    const formation = normalizeFormationId(rr.formation || '4-3-3');
    const defSlots = LINEUP_FORMATIONS[formation].slots;
    const starting: LineupPlayerSlot[] = defSlots.map((slot, idx) => {
      const sp = rr.starting?.[idx];
      return {
        id: sp?.id || `365-rate-${idx + 1}`,
        name:
          lang === 'fr'
            ? sp?.nameEn || sp?.name || `Joueur ${idx + 1}`
            : sp?.name || `لاعب ${idx + 1}`,
        number: sp?.number || String(idx + 1),
        positionCode: slot.positionCode,
        photoUrl: proxyLineupPhoto(sp?.photo),
        isCaptain: Boolean(sp?.isCaptain),
        rating: sp?.rating,
      };
    });

    return {
      ok: true,
      result: {
        source: '365scores',
        gameId: rr.gameId,
        matchLabelAr: rr.matchLabelAr,
        matchDate: rr.matchDate,
        teamNameAr: rr.teamNameAr,
        opponentNameAr: rr.opponentNameAr,
        formation,
        coach: rr.coach,
        matchedRatings: rr.matchedRatings || {},
        matchedCount: rr.matchedCount || 0,
        starting,
      },
    };
  } catch {
    return {
      ok: false,
      message:
        lang === 'fr'
          ? 'Erreur réseau lors du chargement des notes 365Scores.'
          : 'حدث خطأ في الاتصال أثناء جلب التنقيط من 365Scores.',
    };
  }
}

