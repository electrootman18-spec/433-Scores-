import fs from 'node:fs';
import path from 'node:path';
import type { WikiLookupItem } from './wikipediaTranslator.ts';

const SCORES365_BASE = 'https://webws.365scores.com';
const SCORES365_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json',
  Origin: 'https://www.365scores.com',
  Referer: 'https://www.365scores.com/',
};

const CACHE_FILE = path.join(process.cwd(), 'server', '.365-ar-cache.json');
const SQUAD_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_PLAYER_CACHE = 20000;
const MAX_TEAM_CACHE = 4000;
const MAX_SQUAD_CACHE = 600;

interface SquadNameEntry {
  id: number;
  enName: string;
  enShortName: string;
  arName: string;
}

interface DiskCacheShape {
  players: Record<string, string>;
  teams: Record<string, number>;
  squads: Record<string, { ts: number; entries: SquadNameEntry[] }>;
}

const playerCache = new Map<string, string>();
const teamIdCache = new Map<string, number>();
const squadCache = new Map<string, { ts: number; entries: SquadNameEntry[] }>();
let cacheLoaded = false;
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function loadDiskCache(): void {
  if (cacheLoaded) return;
  cacheLoaded = true;
  try {
    if (!fs.existsSync(CACHE_FILE)) return;
    const raw = fs.readFileSync(CACHE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<DiskCacheShape>;
    if (parsed.players && typeof parsed.players === 'object') {
      for (const [k, v] of Object.entries(parsed.players)) {
        if (typeof v === 'string' && v.trim()) playerCache.set(k, v.trim());
      }
    }
    if (parsed.teams && typeof parsed.teams === 'object') {
      for (const [k, v] of Object.entries(parsed.teams)) {
        if (typeof v === 'number' && Number.isFinite(v) && v > 0) teamIdCache.set(k, v);
      }
    }
    if (parsed.squads && typeof parsed.squads === 'object') {
      const now = Date.now();
      for (const [k, v] of Object.entries(parsed.squads)) {
        if (v && typeof v.ts === 'number' && Array.isArray(v.entries) && now - v.ts < SQUAD_TTL_MS) {
          squadCache.set(k, v);
        }
      }
    }
  } catch {
    // Ignore corrupted disk cache
  }
}

function scheduleFlush(): void {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    try {
      const payload: DiskCacheShape = {
        players: Object.fromEntries(playerCache.entries()),
        teams: Object.fromEntries(teamIdCache.entries()),
        squads: Object.fromEntries(squadCache.entries()),
      };
      fs.writeFileSync(CACHE_FILE, JSON.stringify(payload), 'utf8');
    } catch {
      // Non-fatal
    }
  }, 900);
}

function hasArabicLetters(str: string): boolean {
  return /[\u0600-\u06FF]/.test(str);
}

function hasLatinLetters(str: string): boolean {
  return /[A-Za-z]/.test(str);
}

function isCleanFullArabicPlayerName(name: string): boolean {
  const s = name.trim().replace(/\s+/g, ' ');
  if (!s || !hasArabicLetters(s) || hasLatinLetters(s)) return false;
  if (/\d/.test(s)) return false;
  const words = s.split(/\s+/).filter(Boolean);
  return words.length >= 2;
}

function isInitialedPlayerName(raw: string): boolean {
  return /^(?:[A-Za-z]\.(?:\s*[A-Za-z]\.)*|[A-Za-z])\s+\S+/.test(raw.trim());
}

function isSingleWordName(raw: string): boolean {
  return raw.trim().split(/\s+/).filter(Boolean).length === 1;
}

function normalizeTeamKey(teamHint?: string): string {
  return (teamHint || '')
    .trim()
    .toLowerCase()
    .replace(/\b(fc|f\.c\.|cf|c\.f\.|sc|s\.c\.|ac|a\.c\.|afc)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function make365PlayerCacheKey(term: string, teamHint?: string): string {
  const normTerm = term.trim().toLowerCase();
  const normTeam = normalizeTeamKey(teamHint);
  if (normTeam && (isInitialedPlayerName(term) || isSingleWordName(term))) {
    return `${normTeam}::${normTerm}`;
  }
  return normTerm;
}

export function getCached365PlayerTranslation(term: string, teamHint?: string): string | null {
  loadDiskCache();
  const exact = playerCache.get(make365PlayerCacheKey(term, teamHint));
  if (exact && isCleanFullArabicPlayerName(exact)) return exact;
  if (teamHint && !isInitialedPlayerName(term)) {
    const unscoped = playerCache.get(term.trim().toLowerCase());
    if (unscoped && isCleanFullArabicPlayerName(unscoped)) return unscoped;
  }
  return null;
}

function save365Player(term: string, arName: string, teamHint?: string): void {
  loadDiskCache();
  const clean = arName.trim().replace(/\s+/g, ' ');
  if (!isCleanFullArabicPlayerName(clean)) return;
  if (playerCache.size >= MAX_PLAYER_CACHE) {
    const oldest = playerCache.keys().next().value;
    if (oldest) playerCache.delete(oldest);
  }
  playerCache.set(make365PlayerCacheKey(term, teamHint), clean);
  scheduleFlush();
}

function normalizeLatin(str: string): string {
  return str
    .replace(/[øØ]/g, 'o')
    .replace(/[łŁ]/g, 'l')
    .replace(/[đĐðÐ]/g, 'd')
    .replace(/ß/g, 'ss')
    .replace(/[æÆ]/g, 'ae')
    .replace(/[œŒ]/g, 'oe')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\bjr\b\.?/g, 'junior')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function collapseArabicPrefixTokens(tokens: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if ((tokens[i] === 'al' || tokens[i] === 'el' || tokens[i] === 'en') && i + 1 < tokens.length) {
      out.push(`${tokens[i]}${tokens[i + 1]}`);
      out.push(tokens[i + 1]);
      i++;
    } else if (/^(al|el|en)[a-z]{3,}$/.test(tokens[i])) {
      out.push(tokens[i]);
      out.push(tokens[i].slice(2));
    } else {
      out.push(tokens[i]);
    }
  }
  return out;
}

function consonantSkeleton(tok: string): string {
  return tok.replace(/[aeiouy]+/g, '');
}

function tokensLooselyMatch(a: string, b: string): boolean {
  if (a === b) return true;
  // Never confuse distinct Arab compound names sharing "abdul"/"abdel" prefix (e.g. Abdullah vs Abdulrahman vs Abdulelah)
  const isCompoundAbdul = /^(abdul|abdel)/i.test(a) || /^(abdul|abdel)/i.test(b);
  if (isCompoundAbdul) {
    const ca = consonantSkeleton(a);
    const cb = consonantSkeleton(b);
    return ca.length >= 4 && ca === cb;
  }
  if (a.length >= 4 && b.length >= 4) {
    if (a.startsWith(b) || b.startsWith(a)) return true;
    // Handle Arab/Latin vowel romanization variants: salim/salem, naji/najei, ziyad/ziad, mohamed/mohammed, youssef/youssouf
    if (a[0] === b[0]) {
      const ca = consonantSkeleton(a);
      const cb = consonantSkeleton(b);
      if (ca.length >= 3 && ca === cb) return true;
    }
  }
  if (a.length >= 5 && b.length >= 5 && a.slice(0, 5) === b.slice(0, 5)) {
    return true;
  }
  return false;
}

const NAME_PARTICLES = new Set([
  'de', 'da', 'do', 'dos', 'das', 'del', 'della', 'van', 'von', 'der', 'den',
  'el', 'al', 'en', 'ben', 'bin', 'ibn', 'la', 'le', 'di', 'du', 'st', 'saint', 'san',
]);

function scorePlayerNameMatch(queryTerm: string, candidateEnName: string, candidateShortName = ''): number {
  const qNorm = normalizeLatin(queryTerm);
  const cNorm = normalizeLatin(candidateEnName);
  const sNorm = normalizeLatin(candidateShortName);
  if (!qNorm || !cNorm) return 0;

  if (qNorm === cNorm) return 100;
  if (sNorm && qNorm === sNorm) return 92;

  const qRawTokens = qNorm.split(/\s+/).filter(Boolean);
  const cRawTokens = cNorm.split(/\s+/).filter(Boolean);
  const sRawTokens = sNorm ? sNorm.split(/\s+/).filter(Boolean) : [];
  if (qRawTokens.length === 0 || cRawTokens.length === 0) return 0;

  const cExpanded = Array.from(new Set([...cRawTokens, ...collapseArabicPrefixTokens(cRawTokens), ...sRawTokens]));

  // Case 1: Initialed query e.g. "B. Fernandes", "A. Aman", "Z. Al Johani", "C. Dotor"
  if (qRawTokens[0].length === 1 && qRawTokens.length >= 2) {
    const init = qRawTokens[0];
    let surStart = 1;
    while (surStart < qRawTokens.length - 1 && qRawTokens[surStart].length === 1) {
      surStart++;
    }
    const rawSur = qRawTokens.slice(surStart);
    const sigSur = rawSur.filter((t) => t.length >= 2 && !NAME_PARTICLES.has(t));
    const surTargets = sigSur.length > 0 ? sigSur : rawSur;
    const surJoined = rawSur.join('');

    const surnameMatched =
      surTargets.every((st) => cExpanded.some((ct) => tokensLooselyMatch(st, ct))) ||
      (surJoined.length >= 4 && cExpanded.some((ct) => tokensLooselyMatch(surJoined, ct)));
    if (!surnameMatched) return 0;

    // Confirm first token (or another token different from surname) starts with initial
    const primarySur = [...surTargets].sort((a, b) => b.length - a.length)[0];
    const hasInitial = cRawTokens.some(
      (ct) => ct.startsWith(init) && !tokensLooselyMatch(primarySur, ct)
    );
    if (!hasInitial) return 0;
    return 88;
  }

  // Case 2: Single-word query e.g. "Bento", "Galeno", "Ibanez", "Pedri", "Rodri"
  if (qRawTokens.length === 1) {
    const tok = qRawTokens[0];
    if (sNorm === tok) return 90;
    if (cRawTokens.some((ct) => ct === tok)) return 82;
    if (tok.length >= 5 && cRawTokens.some((ct) => tokensLooselyMatch(tok, ct))) return 70;
    return 0;
  }

  // Case 3: Multi-word full name e.g. "Salim Al-Najdi", "Abdullah Al-Khaibari", "Saeed Baattia", "Hugo Rincon"
  const qExpandedRaw = collapseArabicPrefixTokens(qRawTokens);
  const qSig = qRawTokens.filter((t) => t.length >= 2 && !NAME_PARTICLES.has(t));
  const qTargets = qSig.length > 0 ? qSig : qRawTokens;

  let hits = 0;
  for (const qt of qTargets) {
    if (cExpanded.some((ct) => tokensLooselyMatch(qt, ct))) {
      hits++;
    }
  }

  if (hits === qTargets.length && qTargets.length >= 2) return 95;
  if (hits >= 2) return 84;

  // Check joined Al-prefix fallback (e.g. "Abdullah Al-Khaibari" vs "Abdullah Alkhaibari")
  let expHits = 0;
  for (const qt of qExpandedRaw.filter((t) => t.length >= 3 && !NAME_PARTICLES.has(t))) {
    if (cExpanded.some((ct) => tokensLooselyMatch(qt, ct))) expHits++;
  }
  if (expHits >= 2) return 82;

  // Allow 1 exact surname hit + matching first-name initial (e.g. "Mohammed Sulaiman Bakor" vs "Mohammed Sulaiman" or "Sami Al Naji" vs "Sami Al-Najei")
  if (hits === 1 && qTargets.length >= 2) {
    const first = qTargets[0];
    const last = qTargets[qTargets.length - 1];
    const lastHit = cExpanded.some((ct) => tokensLooselyMatch(last, ct));
    const firstHit = cExpanded.some((ct) => tokensLooselyMatch(first, ct));
    if (lastHit && cRawTokens.some((ct) => ct[0] === first[0] && !tokensLooselyMatch(last, ct))) {
      return 74;
    }
    if (firstHit && cRawTokens.some((ct) => ct[0] === last[0] && !tokensLooselyMatch(first, ct))) {
      return 72;
    }
  }

  return 0;
}

async function fetchJsonSafe<T>(url: string, timeoutMs = 4500): Promise<T | null> {
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: SCORES365_HEADERS,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

function expandClubQuery(rawClub: string): string {
  return rawClub
    .trim()
    .replace(/\bAth\b\.?/gi, 'Athletic')
    .replace(/\bUtd\b\.?/gi, 'United')
    .replace(/\bAtl\.\s*/gi, 'Atletico ')
    .replace(/\bDep\.\s*/gi, 'Deportivo ')
    .replace(/\bSp\.\s*/gi, 'Sporting ')
    .replace(/\bOl\.\s*/gi, 'Olympique ')
    .replace(/\bSt\.\s*/gi, 'Saint ')
    .replace(/\b(FC|F\.C\.|SC|S\.C\.|CF|C\.F\.|AC|A\.C\.|AFC)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

interface Search365Response {
  competitors?: Array<{
    id: number;
    name?: string;
    longName?: string;
    sportId?: number;
    countryId?: number;
    popularityRank?: number;
  }>;
  countries?: Array<{ id: number; name?: string }>;
  athletes?: Array<{
    id: number;
    name?: string;
    shortName?: string;
    sportId?: number;
    clubName?: string;
    competitionName?: string;
    competitorId?: number;
  }>;
}

interface Squad365Response {
  squads?: Array<{
    competitorId?: number;
    athletes?: Array<{
      id: number;
      name?: string;
      shortName?: string;
    }>;
  }>;
}

function isYouthOrWomenClubName(name: string): boolean {
  return /\b(u17|u18|u19|u20|u21|u22|u23|under-\d+|women|woman|\(w\)|reserves|b|ii)\b/i.test(name);
}

async function find365CompetitorId(teamHint: string, countryHint?: string): Promise<number | null> {
  loadDiskCache();
  const normTeam = normalizeTeamKey(teamHint);
  const normCountry = (countryHint || '').trim().toLowerCase();
  if (!normTeam) return null;

  const cacheKey = `${normTeam}|${normCountry}`;
  const cached = teamIdCache.get(cacheKey);
  if (cached) return cached;

  const wantsYouthOrWomen = isYouthOrWomenClubName(teamHint);
  const cleanQuery = expandClubQuery(teamHint);
  const queries = [cleanQuery];
  // If club has 3+ words (e.g. "Deportivo La Coruna"), also try shorter fallback if first returns only youth teams
  const qWords = cleanQuery.split(/\s+/).filter(Boolean);
  if (qWords.length >= 3) {
    queries.push(qWords.slice(0, 2).join(' '));
  }

  let bestId: number | null = null;
  let bestScore = -999;

  for (const q of queries) {
    const url = `${SCORES365_BASE}/web/search/?appTypeId=5&langId=1&timezoneName=UTC&userCountryId=1&query=${encodeURIComponent(
      q
    )}`;
    const data = await fetchJsonSafe<Search365Response>(url, 4000);
    if (!data?.competitors || data.competitors.length === 0) continue;

    const countryNameById = new Map<number, string>();
    for (const c of data.countries || []) {
      if (c.id && c.name) countryNameById.set(c.id, c.name.toLowerCase());
    }

    const qNorm = normalizeLatin(cleanQuery);
    const qTokens = qNorm.split(/\s+/).filter((t) => t.length >= 3 && !NAME_PARTICLES.has(t));

    for (const comp of data.competitors) {
      if (comp.sportId !== 1 || !comp.id || !comp.name) continue;
      const compNorm = normalizeLatin(comp.name);
      const compIsYouthOrWomen = isYouthOrWomenClubName(comp.name);

      let score = 0;
      if (compNorm === qNorm) score += 70;
      else if (compNorm.includes(qNorm) || qNorm.includes(compNorm)) score += 45;
      else {
        let matchedToks = 0;
        for (const qt of qTokens) {
          if (compNorm.includes(qt)) matchedToks++;
        }
        if (matchedToks === 0) continue;
        score += matchedToks * 20;
      }

      if (normCountry) {
        const compCountry = comp.countryId ? countryNameById.get(comp.countryId) || '' : '';
        if (compCountry && (compCountry === normCountry || compCountry.includes(normCountry) || normCountry.includes(compCountry))) {
          score += 80;
        } else if (compCountry) {
          score -= 35;
        }
      }

      if (!wantsYouthOrWomen && compIsYouthOrWomen) {
        score -= 90;
      } else if (wantsYouthOrWomen && compIsYouthOrWomen) {
        score += 30;
      }

      if (score > bestScore) {
        bestScore = score;
        bestId = comp.id;
      }
    }

    // Stop early if we found a confident senior team match
    if (bestId && bestScore >= 40) break;
  }

  if (bestId && bestScore >= 0) {
    if (teamIdCache.size >= MAX_TEAM_CACHE) {
      const oldest = teamIdCache.keys().next().value;
      if (oldest) teamIdCache.delete(oldest);
    }
    teamIdCache.set(cacheKey, bestId);
    scheduleFlush();
    return bestId;
  }
  return null;
}

async function fetch365TeamSquad(competitorId: number): Promise<SquadNameEntry[]> {
  loadDiskCache();
  const key = String(competitorId);
  const cached = squadCache.get(key);
  if (cached && Date.now() - cached.ts < SQUAD_TTL_MS) {
    return cached.entries;
  }

  const enUrl = `${SCORES365_BASE}/web/squads/?appTypeId=5&langId=1&timezoneName=UTC&userCountryId=1&competitors=${competitorId}`;
  const arUrl = `${SCORES365_BASE}/web/squads/?appTypeId=5&langId=27&timezoneName=UTC&userCountryId=1&competitors=${competitorId}`;

  const [enData, arData] = await Promise.all([
    fetchJsonSafe<Squad365Response>(enUrl, 4500),
    fetchJsonSafe<Squad365Response>(arUrl, 4500),
  ]);

  const enAthletes = enData?.squads?.[0]?.athletes || [];
  const arAthletes = arData?.squads?.[0]?.athletes || [];
  if (enAthletes.length === 0 || arAthletes.length === 0) return [];

  const arById = new Map<number, string>();
  for (const a of arAthletes) {
    if (a.id && a.name) arById.set(a.id, a.name.trim());
  }

  const entries: SquadNameEntry[] = [];
  for (const a of enAthletes) {
    if (!a.id || !a.name) continue;
    const arName = arById.get(a.id);
    if (!arName || !isCleanFullArabicPlayerName(arName)) continue;
    entries.push({
      id: a.id,
      enName: a.name.trim(),
      enShortName: (a.shortName || '').trim(),
      arName,
    });
  }

  if (entries.length > 0) {
    if (squadCache.size >= MAX_SQUAD_CACHE) {
      const oldest = squadCache.keys().next().value;
      if (oldest) squadCache.delete(oldest);
    }
    squadCache.set(key, { ts: Date.now(), entries });
    scheduleFlush();
  }
  return entries;
}

function matchPlayerInSquad(term: string, squad: SquadNameEntry[]): string | null {
  let bestName: string | null = null;
  let bestScore = 0;

  for (const entry of squad) {
    const score = scorePlayerNameMatch(term, entry.enName, entry.enShortName);
    if (score > bestScore) {
      bestScore = score;
      bestName = entry.arName;
    }
  }

  return bestScore >= 70 ? bestName : null;
}

async function search365IndividualPlayer(item: WikiLookupItem): Promise<string | null> {
  const cleanTerm = item.term.trim();
  if (!cleanTerm || !hasLatinLetters(cleanTerm)) return null;

  const query = isInitialedPlayerName(cleanTerm)
    ? cleanTerm.replace(/^(?:[A-Za-z]\.(?:\s*[A-Za-z]\.)*|[A-Za-z])\s+/, '').trim()
    : cleanTerm;
  if (!query || query.length < 3) return null;

  const enUrl = `${SCORES365_BASE}/web/search/?appTypeId=5&langId=1&timezoneName=UTC&userCountryId=1&query=${encodeURIComponent(
    query
  )}`;
  const arUrl = `${SCORES365_BASE}/web/search/?appTypeId=5&langId=27&timezoneName=UTC&userCountryId=1&query=${encodeURIComponent(
    query
  )}`;

  const [enData, arData] = await Promise.all([
    fetchJsonSafe<Search365Response>(enUrl, 3800),
    fetchJsonSafe<Search365Response>(arUrl, 3800),
  ]);

  const enAthletes = (enData?.athletes || []).filter((a) => a.sportId === 1 && a.id && a.name);
  const arById = new Map<number, string>();
  for (const a of arData?.athletes || []) {
    if (a.sportId === 1 && a.id && a.name) {
      arById.set(a.id, a.name.trim());
    }
  }
  if (enAthletes.length === 0 || arById.size === 0) return null;

  const cleanTeamNorm = item.teamHint ? normalizeLatin(expandClubQuery(item.teamHint)) : '';
  const teamTokens = cleanTeamNorm.split(/\s+/).filter((t) => t.length >= 3 && !NAME_PARTICLES.has(t));

  let bestAr: string | null = null;
  let bestScore = 0;

  for (const enA of enAthletes) {
    const arName = arById.get(enA.id);
    if (!arName || !isCleanFullArabicPlayerName(arName)) continue;

    const nameScore = scorePlayerNameMatch(cleanTerm, enA.name || '', enA.shortName || '');
    if (nameScore < 72) continue;

    let totalScore = nameScore;
    if (cleanTeamNorm && enA.clubName) {
      const clubNorm = normalizeLatin(enA.clubName);
      if (clubNorm.includes(cleanTeamNorm) || cleanTeamNorm.includes(clubNorm)) {
        totalScore += 60;
      } else if (teamTokens.length > 0 && teamTokens.every((t) => clubNorm.includes(t))) {
        totalScore += 45;
      }
    }

    if (totalScore > bestScore) {
      bestScore = totalScore;
      bestAr = arName;
    }
  }

  // For initialed names without a team match, require a strong score or unique candidate to avoid wrong-player matches
  if (isInitialedPlayerName(cleanTerm) && cleanTeamNorm && bestScore < 115 && enAthletes.length > 1) {
    return null;
  }

  return bestAr;
}

export async function resolvePlayersFrom365Scores(
  items: WikiLookupItem[],
  options: { maxTeamLookups?: number; maxIndividualSearches?: number } = {}
): Promise<Map<string, string>> {
  loadDiskCache();
  const out = new Map<string, string>();
  const unresolved: Array<{ item: WikiLookupItem; key: string }> = [];
  const seenKeys = new Set<string>();

  for (const item of items) {
    if (item.kind !== 'player') continue;
    const cleanTerm = item.term.trim();
    if (!cleanTerm || !hasLatinLetters(cleanTerm)) continue;

    const key = make365PlayerCacheKey(cleanTerm, item.teamHint);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    const cached = getCached365PlayerTranslation(cleanTerm, item.teamHint);
    if (cached) {
      out.set(key, cached);
      continue;
    }
    unresolved.push({ item: { ...item, term: cleanTerm }, key });
  }

  if (unresolved.length === 0) return out;

  // Phase 1: Batch team bilingual squads (2 HTTP calls per team resolves 30-40 players at once!)
  const teamBuckets = new Map<string, { teamHint: string; countryHint?: string; entries: Array<{ item: WikiLookupItem; key: string }> }>();
  const noTeamEntries: Array<{ item: WikiLookupItem; key: string }> = [];

  for (const entry of unresolved) {
    const normTeam = normalizeTeamKey(entry.item.teamHint);
    if (normTeam) {
      const bucketKey = `${normTeam}|${(entry.item.countryHint || '').trim().toLowerCase()}`;
      const existing = teamBuckets.get(bucketKey);
      if (existing) {
        existing.entries.push(entry);
      } else {
        teamBuckets.set(bucketKey, {
          teamHint: entry.item.teamHint!.trim(),
          countryHint: entry.item.countryHint,
          entries: [entry],
        });
      }
    } else {
      noTeamEntries.push(entry);
    }
  }

  const stillMissing: Array<{ item: WikiLookupItem; key: string }> = [...noTeamEntries];
  const teamList = Array.from(teamBuckets.values()).slice(0, options.maxTeamLookups ?? 14);
  const skippedTeamBuckets = Array.from(teamBuckets.values()).slice(options.maxTeamLookups ?? 14);
  for (const b of skippedTeamBuckets) stillMissing.push(...b.entries);

  const TEAM_CONCURRENCY = 4;
  for (let i = 0; i < teamList.length; i += TEAM_CONCURRENCY) {
    const slice = teamList.slice(i, i + TEAM_CONCURRENCY);
    await Promise.allSettled(
      slice.map(async (bucket) => {
        const compId = await find365CompetitorId(bucket.teamHint, bucket.countryHint);
        const squad = compId ? await fetch365TeamSquad(compId) : [];
        for (const entry of bucket.entries) {
          const hit = squad.length > 0 ? matchPlayerInSquad(entry.item.term, squad) : null;
          if (hit) {
            out.set(entry.key, hit);
            save365Player(entry.item.term, hit, entry.item.teamHint);
          } else {
            stillMissing.push(entry);
          }
        }
      })
    );
  }

  // Phase 2: Bilingual individual 365Scores search for remaining players (loans, transfers, top scorers, referees)
  const searchCap = options.maxIndividualSearches ?? 32;
  const searchQueue = stillMissing.slice(0, searchCap);
  const SEARCH_CONCURRENCY = 5;
  for (let i = 0; i < searchQueue.length; i += SEARCH_CONCURRENCY) {
    const slice = searchQueue.slice(i, i + SEARCH_CONCURRENCY);
    await Promise.allSettled(
      slice.map(async ({ item, key }) => {
        const hit = await search365IndividualPlayer(item);
        if (hit) {
          out.set(key, hit);
          save365Player(item.term, hit, item.teamHint);
        }
      })
    );
  }

  return out;
}

export function get365PlayerResult(
  map: Map<string, string>,
  term: string,
  teamHint?: string
): string | null {
  const key = make365PlayerCacheKey(term, teamHint);
  const direct = map.get(key) || getCached365PlayerTranslation(term, teamHint);
  if (direct) return direct;
  if (teamHint && !isInitialedPlayerName(term)) {
    const unscoped = map.get(term.trim().toLowerCase());
    if (unscoped) return unscoped;
  }
  return null;
}
