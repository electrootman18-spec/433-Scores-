import fs from 'node:fs';
import path from 'node:path';

export type WikiEntityKind = 'team' | 'league' | 'country' | 'player' | 'venue' | 'other';

export interface WikiLookupItem {
  term: string;
  kind: WikiEntityKind;
  countryHint?: string;
  teamHint?: string;
}

const WIKI_API = 'https://en.wikipedia.org/w/api.php';
const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';
const WIKI_HEADERS = {
  'User-Agent': 'Studio433ArabicSports/1.0 (https://goal-api.com)',
  Accept: 'application/json',
};

const CACHE_FILE = path.join(process.cwd(), 'server', '.wiki-ar-cache.json');
const MAX_CACHE_SIZE = 16000;

const wikiCache = new Map<string, string>();
let cacheLoaded = false;
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function isInitialedPlayerName(raw: string): boolean {
  const s = raw.trim();
  return /^(?:[A-Za-z]\.(?:\s*[A-Za-z]\.)*|[A-Za-z])\s+\S+/.test(s);
}

function isSingleWordName(raw: string): boolean {
  const tokens = raw.trim().split(/\s+/).filter(Boolean);
  return tokens.length === 1;
}

function normalizeTeamHintForKey(teamHint?: string): string {
  return (teamHint || '')
    .trim()
    .toLowerCase()
    .replace(/\b(fc|f\.c\.|cf|c\.f\.|sc|s\.c\.|ac|a\.c\.|afc)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function makeCacheKey(
  term: string,
  kind: WikiEntityKind,
  countryHint?: string,
  teamHint?: string
): string {
  const normTerm = term.trim().toLowerCase();
  const normCountry = (countryHint || '').trim().toLowerCase();
  if (kind === 'league' && normCountry) {
    return `${kind}:${normCountry}:${normTerm}`;
  }
  if (kind === 'player') {
    const normTeam = normalizeTeamHintForKey(teamHint);
    if (normTeam && (isInitialedPlayerName(term) || isSingleWordName(term))) {
      return `${kind}:${normTeam}:${normTerm}`;
    }
  }
  return `${kind}:${normTerm}`;
}

function loadDiskCache(): void {
  if (cacheLoaded) return;
  cacheLoaded = true;
  try {
    if (fs.existsSync(CACHE_FILE)) {
      const raw = fs.readFileSync(CACHE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, string>;
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'string' && v.trim()) {
            wikiCache.set(k, v.trim());
          }
        }
      }
    }
  } catch {
    // Ignore corrupted cache file; will overwrite cleanly on next save
  }
}

function scheduleCacheFlush(): void {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    try {
      const obj: Record<string, string> = {};
      for (const [k, v] of wikiCache.entries()) {
        obj[k] = v;
      }
      fs.writeFileSync(CACHE_FILE, JSON.stringify(obj, null, 2), 'utf8');
    } catch {
      // Non-fatal in read-only or restricted environments
    }
  }, 800);
}

const INTL_COUNTRY_HINTS = new Set([
  '',
  'world',
  'intl',
  'international',
  'europe',
  'eurocups',
  'africa',
  'asia',
  'south america',
  'south-america',
  'north america',
  'north-central-america',
  'concacaf',
  'conmebol',
  'caf',
  'afc',
  'uefa',
  'ofc',
]);

export function getCachedWikiTranslation(
  term: string,
  kind: WikiEntityKind,
  countryHint?: string,
  teamHint?: string
): string | null {
  loadDiskCache();
  const exactKey = makeCacheKey(term, kind, countryHint, teamHint);
  const direct = wikiCache.get(exactKey);
  if (direct) return direct;
  if (kind === 'league' && INTL_COUNTRY_HINTS.has((countryHint || '').trim().toLowerCase())) {
    const fallback = wikiCache.get(makeCacheKey(term, 'league'));
    if (fallback) return fallback;
  }
  if (kind === 'player' && teamHint && !isInitialedPlayerName(term)) {
    const unscoped = wikiCache.get(makeCacheKey(term, 'player'));
    if (unscoped) return unscoped;
  }
  return null;
}

function saveWikiTranslation(
  term: string,
  kind: WikiEntityKind,
  arabicValue: string,
  countryHint?: string,
  teamHint?: string
): void {
  loadDiskCache();
  const clean = arabicValue.trim();
  if (!clean) return;
  if (wikiCache.size >= MAX_CACHE_SIZE) {
    const oldest = wikiCache.keys().next().value;
    if (oldest) wikiCache.delete(oldest);
  }
  wikiCache.set(makeCacheKey(term, kind, countryHint, teamHint), clean);
  scheduleCacheFlush();
}

const COUNTRY_DEMONYMS: Record<string, string> = {
  england: 'English',
  spain: 'Spanish',
  italy: 'Italian',
  germany: 'German',
  france: 'French',
  portugal: 'Portuguese',
  netherlands: 'Dutch',
  belgium: 'Belgian',
  scotland: 'Scottish',
  turkey: 'Turkish',
  greece: 'Greek',
  russia: 'Russian',
  ukraine: 'Ukrainian',
  poland: 'Polish',
  switzerland: 'Swiss',
  austria: 'Austrian',
  denmark: 'Danish',
  sweden: 'Swedish',
  norway: 'Norwegian',
  croatia: 'Croatian',
  serbia: 'Serbian',
  romania: 'Romanian',
  egypt: 'Egyptian',
  'saudi arabia': 'Saudi',
  morocco: 'Moroccan',
  algeria: 'Algerian',
  tunisia: 'Tunisian',
  iraq: 'Iraqi',
  jordan: 'Jordanian',
  qatar: 'Qatari',
  uae: 'UAE',
  'united arab emirates': 'UAE',
  kuwait: 'Kuwaiti',
  bahrain: 'Bahraini',
  oman: 'Omani',
  brazil: 'Brazilian',
  argentina: 'Argentine',
  colombia: 'Colombian',
  chile: 'Chilean',
  uruguay: 'Uruguayan',
  mexico: 'Mexican',
  usa: 'American',
  'united states': 'American',
  japan: 'Japanese',
  'south korea': 'South Korean',
  china: 'Chinese',
  australia: 'Australian',
  iran: 'Iranian',
};

export const KNOWN_COUNTRIES_LOWER = new Set<string>([
  'algeria', 'morocco', 'tunisia', 'egypt', 'libya', 'mauritania', 'sudan', 'south sudan',
  'somalia', 'djibouti', 'comoros', 'saudi arabia', 'qatar', 'united arab emirates', 'uae',
  'kuwait', 'bahrain', 'oman', 'yemen', 'iraq', 'jordan', 'syria', 'lebanon', 'palestine',
  'iran', 'turkey', 'türkiye', 'senegal', 'nigeria', 'cameroon', 'ivory coast', "cote d'ivoire",
  "côte d'ivoire", 'ghana', 'mali', 'burkina faso', 'guinea', 'guinea-bissau',
  'equatorial guinea', 'dr congo', 'congo dr', 'congo', 'south africa', 'togo', 'niger',
  'benin', 'gabon', 'angola', 'zambia', 'zimbabwe', 'mozambique', 'cape verde', 'cabo verde',
  'tanzania', 'uganda', 'kenya', 'ethiopia', 'madagascar', 'namibia', 'botswana', 'malawi',
  'gambia', 'sierra leone', 'liberia', 'rwanda', 'burundi', 'france', 'spain', 'germany',
  'italy', 'england', 'portugal', 'netherlands', 'belgium', 'croatia', 'switzerland',
  'austria', 'denmark', 'sweden', 'norway', 'finland', 'iceland', 'poland', 'ukraine',
  'russia', 'greece', 'serbia', 'czech republic', 'czechia', 'slovakia', 'slovenia',
  'hungary', 'romania', 'bulgaria', 'scotland', 'wales', 'ireland', 'republic of ireland',
  'northern ireland', 'bosnia and herzegovina', 'montenegro', 'albania', 'north macedonia',
  'georgia', 'armenia', 'azerbaijan', 'kazakhstan', 'belarus', 'lithuania', 'latvia',
  'estonia', 'luxembourg', 'cyprus', 'malta', 'kosovo', 'moldova', 'brazil', 'argentina',
  'uruguay', 'colombia', 'chile', 'ecuador', 'bolivia', 'peru', 'paraguay', 'venezuela',
  'united states', 'usa', 'mexico', 'canada', 'costa rica', 'panama', 'honduras', 'jamaica',
  'dominican republic', 'el salvador', 'guatemala', 'haiti', 'trinidad and tobago', 'japan',
  'south korea', 'korea republic', 'north korea', 'china', 'australia', 'new zealand',
  'uzbekistan', 'tajikistan', 'kyrgyzstan', 'vietnam', 'thailand', 'indonesia', 'malaysia',
  'singapore', 'philippines', 'india',
]);

function expandAbbreviations(raw: string): string {
  return raw
    .trim()
    .replace(/\bUtd\b\.?/gi, 'United')
    .replace(/\bAtl\.\s*/gi, 'Atlético ')
    .replace(/\bDep\.\s*/gi, 'Deportivo ')
    .replace(/\bInd\.\s*/gi, 'Independiente ')
    .replace(/\bSp\.\s*/gi, 'Sporting ')
    .replace(/\bOl\.\s*/gi, 'Olympique ')
    .replace(/\bSt\.\s*/gi, 'Saint ')
    .replace(/\s+/g, ' ')
    .trim();
}

function expandPlayerName(raw: string): string {
  return raw
    .trim()
    .replace(/\bJr\.?$/i, 'Junior')
    .replace(/\bSr\.?$/i, 'Senior')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasArabicLetters(str: string): boolean {
  return /[\u0600-\u06FF]/.test(str);
}

function hasLatinLetters(str: string): boolean {
  return /[A-Za-z]/.test(str);
}

export function cleanArabicWikiTitle(rawAr: string, kind: WikiEntityKind): string {
  let s = rawAr.trim();
  if (!s) return '';

  // Reject disambiguation pages
  if (s.includes('(توضيح)')) return '';

  // Strip Wikipedia technical disambiguators (including footballer nationality & birth-year forms)
  s = s
    .replace(
      /\s*\([^)]*(?:توضيح|لاعب كرة قدم|لاعبة كرة قدم|مدرب كرة قدم|حكم كرة قدم|كرة قدم|كرة القدم|نادي كرة قدم|دوري كرة قدم|مواليد\s+\d{4})[^)]*\)\s*/g,
      ' '
    )
    .replace(/\s*\((?:دوري|مسابقة|بطولة|ملعب)\)\s*/g, ' ')
    .trim();

  if (kind === 'player') {
    // Strip any remaining trailing disambiguator parens on player names e.g. "(مواليد 2004)" or "(لاعب)"
    s = s.replace(/\s*\([^)]+\)\s*$/g, '').trim();
  }

  if (kind === 'team') {
    // Reject season articles like "أتلتيك بيلباو موسم 2014-15"
    if (/موسم\s+\d{4}/.test(s)) return '';
    // "منتخب المغرب لكرة القدم" -> "منتخب المغرب"
    // "منتخب البرازيل تحت 20 سنة لكرة القدم" -> "منتخب البرازيل تحت 20"
    s = s.replace(/\s+لكرة القدم$/u, '').trim();
    s = s.replace(/\s+سنة$/u, '').trim();
    // "نادي الرجاء الرياضي" -> "الرجاء الرياضي", "النادي الأهلي" -> "الأهلي"
    const withoutClub = s.replace(/^(?:ال)?نادي\s+/u, '').trim();
    if (withoutClub.length >= 2) {
      s = withoutClub;
    }
  }

  // Strip country parens from Arab clubs like "النصر (السعودية)" -> "النصر" only if not an ambiguous name like الأهلي/الاتحاد/الشباب/الوحدة
  const ambiguousRoots = ['الأهلي', 'الاتحاد', 'الشباب', 'الوحدة', 'الجزيرة', 'النصر', 'العروبة', 'التعاون'];
  const parenMatch = s.match(/^(.+?)\s*\(([^)]+)\)$/);
  if (parenMatch) {
    const basePart = parenMatch[1].trim();
    const isAmbiguous = kind !== 'player' && ambiguousRoots.some((root) => basePart.includes(root));
    if (!isAmbiguous) {
      s = basePart;
    }
  }

  if (kind === 'team') {
    const withoutClub = s.replace(/^(?:ال)?نادي\s+/u, '').trim();
    if (withoutClub.length >= 2) {
      s = withoutClub;
    }
  }

  s = s.replace(/\s+/g, ' ').trim();
  if (!hasArabicLetters(s) || hasLatinLetters(s)) {
    const latinWords = s.match(/[A-Za-z]{2,}/g) || [];
    if (latinWords.some((w) => !/^(VAR|AFC|CAF|UEFA|FIFA)$/i.test(w))) {
      return '';
    }
  }
  return s;
}

function isSportsDescription(desc: string | undefined, kind: WikiEntityKind): boolean {
  if (!desc) return kind !== 'player';
  const d = desc.toLowerCase();
  if (
    d.includes('disambiguation') ||
    d.includes('city in ') ||
    d.includes('town in ') ||
    d.includes('municipality') ||
    d.includes('province') ||
    d.includes('river in') ||
    d.includes('film') ||
    d.includes('album') ||
    d.includes('song by')
  ) {
    if (kind === 'country') return !d.includes('disambiguation');
    return false;
  }
  if (kind === 'team') {
    if (/\bseason\b/i.test(d)) return false;
    return (
      d.includes('football') ||
      d.includes('soccer') ||
      d.includes('club') ||
      d.includes('national') ||
      d.includes('sport') ||
      d.includes('team')
    );
  }
  if (kind === 'league') {
    if (d.includes('national') && d.includes('team') && !d.includes('competition') && !d.includes('tournament')) {
      return false;
    }
    return (
      d.includes('league') ||
      d.includes('cup') ||
      d.includes('tournament') ||
      d.includes('competition') ||
      d.includes('championship') ||
      d.includes('division') ||
      d.includes('tier')
    );
  }
  if (kind === 'player') {
    if (
      /\b(football club|soccer club|football team|national.*team|football league|football season|football stadium|association football club|list of|football match|football derby|football rivalry|football squad|football competition)\b/i.test(
        d
      )
    ) {
      return false;
    }
    return (
      d.includes('football') ||
      d.includes('soccer') ||
      d.includes('manager') ||
      d.includes('coach') ||
      d.includes('goalkeeper') ||
      d.includes('midfielder') ||
      d.includes('forward') ||
      d.includes('defender') ||
      d.includes('striker') ||
      d.includes('winger') ||
      d.includes('referee')
    );
  }
  return true;
}

function normalizeLatinForMatch(str: string): string {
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

const NAME_PARTICLES = new Set([
  'de', 'da', 'do', 'dos', 'das', 'del', 'della', 'van', 'von', 'der', 'den',
  'el', 'al', 'en', 'ben', 'bin', 'ibn', 'la', 'le', 'di', 'du', 'st', 'saint', 'san',
]);

function playerTokenMatches(srcTok: string, wikiTok: string): boolean {
  if (srcTok === wikiTok) return true;
  if (srcTok.length >= 5 && wikiTok.length >= 5) {
    if (wikiTok.startsWith(srcTok) || srcTok.startsWith(wikiTok)) return true;
    if (srcTok.slice(0, 5) === wikiTok.slice(0, 5)) return true;
  }
  return false;
}

function isMatchingTitleForSearch(
  sourceTerm: string,
  wikiPageTitle: string,
  kind: WikiEntityKind
): boolean {
  const stopWords = new Set([
    'fc', 'sc', 'cf', 'ac', 'afc', 'club', 'team', 'football', 'association',
    'soccer', 'the', 'and', 'of', 'de', 'la', 'le', 'el', 'al', 'league', 'cup',
    'championship', 'qualification', 'qualifiers', 'division', 'national',
  ]);

  if (kind === 'player') {
    const titleLower = wikiPageTitle.toLowerCase();
    if (
      titleLower.startsWith('list of ') ||
      /\b(f\.c\.|fc|national football team|season|squad|derby)\b/i.test(titleLower)
    ) {
      return false;
    }

    const wikiBase = wikiPageTitle.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
    const wikiNorm = normalizeLatinForMatch(wikiBase);
    const wikiTokens = wikiNorm.split(/\s+/).filter(Boolean);
    if (wikiTokens.length === 0) return false;

    const srcNorm = normalizeLatinForMatch(sourceTerm);
    const srcTokens = srcNorm.split(/\s+/).filter(Boolean);
    if (srcTokens.length === 0) return false;

    // Case A: Initialed player name e.g. "B. Fernandes", "K. Mbappe", "A. El Kaabi", "J. M. Gimenez"
    if (srcTokens[0].length === 1 && srcTokens.length >= 2) {
      const initial = srcTokens[0];
      let surnameStart = 1;
      while (surnameStart < srcTokens.length - 1 && srcTokens[surnameStart].length === 1) {
        surnameStart++;
      }
      const rawSurname = srcTokens.slice(surnameStart);
      const sigSurname = rawSurname.filter((t) => t.length >= 2 && !NAME_PARTICLES.has(t));
      const targetSurnameTokens = sigSurname.length > 0 ? sigSurname : rawSurname;

      const primarySurname = [...targetSurnameTokens].sort((a, b) => b.length - a.length)[0];
      const matchedSurnameIdx = wikiTokens.findIndex((wt) => playerTokenMatches(primarySurname, wt));
      if (matchedSurnameIdx === -1) return false;

      for (const st of targetSurnameTokens) {
        if (!wikiTokens.some((wt) => playerTokenMatches(st, wt))) return false;
      }

      const hasInitialMatch = wikiTokens.some(
        (wt, idx) => idx !== matchedSurnameIdx && wt.startsWith(initial)
      );
      return hasInitialMatch;
    }

    // Case B: Single-word player name / nickname e.g. "Pedri", "Gavi", "Rodri", "Raphinha", "Gabriel"
    if (srcTokens.length === 1) {
      const tok = srcTokens[0];
      if (wikiTokens.length === 1) {
        return playerTokenMatches(tok, wikiTokens[0]);
      }
      return (
        playerTokenMatches(tok, wikiTokens[0]) ||
        playerTokenMatches(tok, wikiTokens[wikiTokens.length - 1])
      );
    }

    // Case C: Multi-word full player name e.g. "Kylian Mbappe", "Brahim Diaz", "Youssef En-Nesyri", "Ez Abde"
    const sigSrc = srcTokens.filter((t) => t.length >= 2 && !NAME_PARTICLES.has(t));
    const effectiveSrc = sigSrc.length > 0 ? sigSrc : srcTokens;

    let matchCount = 0;
    for (const st of effectiveSrc) {
      if (wikiTokens.some((wt) => playerTokenMatches(st, wt))) {
        matchCount++;
      }
    }

    if (effectiveSrc.length === 1) {
      return matchCount >= 1;
    }

    if (matchCount >= 2) {
      return true;
    }

    // Allow 1 exact surname/primary match + matching first-name initial/prefix (handles spelling variants like Sofyan/Soufiane, Salim/Salem, Brahim/Ibrahim, Ez Abde/Abde Ezzalzouli)
    if (matchCount === 1) {
      const lastSrc = effectiveSrc[effectiveSrc.length - 1];
      const firstSrc = effectiveSrc[0];
      const lastMatches = wikiTokens.some((wt) => playerTokenMatches(lastSrc, wt));
      const firstMatches = wikiTokens.some((wt) => playerTokenMatches(firstSrc, wt));
      if (lastMatches) {
        return wikiTokens.some(
          (wt) => !playerTokenMatches(lastSrc, wt) && wt[0] === firstSrc[0]
        );
      }
      if (firstMatches && firstSrc.length >= 4) {
        return wikiTokens.some(
          (wt) => !playerTokenMatches(firstSrc, wt) && wt.startsWith(lastSrc.slice(0, Math.min(2, lastSrc.length)))
        );
      }
    }

    return false;
  }

  const srcTokens = normalizeLatinForMatch(sourceTerm)
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !stopWords.has(t));
  const titleNorm = normalizeLatinForMatch(wikiPageTitle);
  const titleTokens = new Set(titleNorm.split(/\s+/));

  if (srcTokens.length === 0) return false;

  if (kind === 'team') {
    const primary = [...srcTokens].sort((a, b) => b.length - a.length)[0];
    if (!titleNorm.includes(primary)) return false;
    return true;
  }

  if (kind === 'league') {
    let hits = 0;
    for (const tok of srcTokens) {
      if (titleTokens.has(tok) || titleNorm.includes(tok)) hits++;
    }
    const minNeeded = srcTokens.length >= 2 ? Math.ceil(srcTokens.length * 0.6) : 1;
    return hits >= minNeeded;
  }

  return true;
}

function buildCandidatesForItem(item: WikiLookupItem): string[] {
  if (item.kind === 'player') {
    const expanded = expandPlayerName(item.term);
    // Initialed names like "B. Fernandes" go straight to Phase 2 Wikipedia Search with teamHint
    if (isInitialedPlayerName(expanded)) return [];
    const candidates = [expanded, `${expanded} (footballer)`];
    if (expanded !== item.term.trim()) {
      candidates.unshift(item.term.trim());
    }
    return Array.from(new Set(candidates)).slice(0, 3);
  }

  const expanded = expandAbbreviations(item.term);
  const lower = expanded.toLowerCase();

  if (item.kind === 'country') {
    return [expanded];
  }

  if (item.kind === 'venue') {
    return [expanded, `${expanded} Stadium`].filter((v, i, a) => a.indexOf(v) === i);
  }

  if (item.kind === 'league') {
    const candidates: string[] = [];
    const country = item.countryHint ? expandAbbreviations(item.countryHint) : '';
    const demonym = country ? COUNTRY_DEMONYMS[country.toLowerCase()] : undefined;
    const isGenericLeagueName =
      /^(premier league|super league|pro league|super cup|league cup|coupe de la ligue|cup|league one|league two|first division|second division|division 1|division 2|championship|serie a|serie b|serie c|serie d|liga 1|liga 2|ligue 1|ligue 2|primera division|primera división|segunda division|segunda división|botola 2)$/i.test(
        lower
      );

    if (country && !INTL_COUNTRY_HINTS.has(country.toLowerCase())) {
      if (isGenericLeagueName) {
        if (demonym) candidates.push(`${demonym} ${expanded}`);
        candidates.push(`${country} ${expanded}`);
        candidates.push(`${expanded} (${country})`);
      } else {
        if (demonym) candidates.push(`${demonym} ${expanded}`);
        candidates.push(expanded);
        candidates.push(`${country} ${expanded}`);
      }
    } else {
      candidates.push(expanded);
    }
    return Array.from(new Set(candidates)).slice(0, 3);
  }

  // kind === 'team'
  const ageMatch = expanded.match(/^(.+?)\s+U-?(1[5-9]|2[0-3])$/i);
  if (ageMatch) {
    const base = ageMatch[1].trim();
    if (KNOWN_COUNTRIES_LOWER.has(base.toLowerCase())) {
      return [`${base} national under-${ageMatch[2]} football team`];
    }
  }
  const womenMatch = expanded.match(/^(.+?)\s+(?:women|woman|w)$/i);
  if (womenMatch) {
    const base = womenMatch[1].trim();
    if (KNOWN_COUNTRIES_LOWER.has(base.toLowerCase())) {
      return [`${base} women's national football team`];
    }
  }
  if (KNOWN_COUNTRIES_LOWER.has(lower)) {
    return [`${expanded} national football team`];
  }

  const hasClubSuffix = /\b(fc|f\.c\.|sc|s\.c\.|cf|c\.f\.|ac|a\.c\.|afc|a\.f\.c\.|united|city|town|rovers|albion|wanderers|athletic|sporting|club)\b/i.test(
    expanded
  );
  if (hasClubSuffix) {
    const dotFc = expanded.replace(/\bFC$/i, 'F.C.');
    return Array.from(new Set([dotFc, expanded, `${expanded} F.C.`])).slice(0, 3);
  }
  return [`${expanded} F.C.`, `${expanded} FC`, expanded].slice(0, 3);
}

interface WikiPageResult {
  title?: string;
  description?: string;
  extract?: string;
  langlinks?: Array<{ lang: string; '*': string }>;
  pageprops?: { wikibase_item?: string };
}

interface BatchHitEntry {
  arTitle?: string;
  description?: string;
  qid?: string;
  resolvedTitle?: string;
}

const AR_WIKI_API = 'https://ar.wikipedia.org/w/api.php';

async function fetchJsonSafe(url: string, timeoutMs: number): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: WIKI_HEADERS, signal: controller.signal });
    if (!res.ok) return null;
    const text = await res.text();
    if (!text.trim().startsWith('{')) return null;
    return JSON.parse(text);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchBatchLanglinks(
  titles: string[]
): Promise<Map<string, BatchHitEntry>> {
  const out = new Map<string, BatchHitEntry>();
  if (titles.length === 0) return out;

  const CHUNK_SIZE = 45;
  const chunks: string[][] = [];
  for (let i = 0; i < titles.length; i += CHUNK_SIZE) {
    chunks.push(titles.slice(i, i + CHUNK_SIZE));
  }

  const runChunk = async (chunk: string[]) => {
    const url = `${WIKI_API}?action=query&titles=${encodeURIComponent(
      chunk.join('|')
    )}&redirects=1&prop=langlinks|description|pageprops&ppprop=wikibase_item&lllang=ar&lllimit=500&format=json`;
    const json = (await fetchJsonSafe(url, 4200)) as {
      query?: {
        normalized?: Array<{ from: string; to: string }>;
        redirects?: Array<{ from: string; to: string }>;
        pages?: Record<string, WikiPageResult & { missing?: string }>;
      };
    } | null;
    if (!json?.query) return;

    const normMap = new Map<string, string>();
    for (const n of json.query.normalized || []) normMap.set(n.from, n.to);
    const redirMap = new Map<string, string>();
    for (const r of json.query.redirects || []) redirMap.set(r.from, r.to);

    const pagesByTitle = new Map<string, WikiPageResult & { missing?: string }>();
    for (const p of Object.values(json.query.pages || {})) {
      if (p.title) pagesByTitle.set(p.title, p);
    }

    for (const orig of chunk) {
      const afterNorm = normMap.get(orig) || orig;
      const resolved = redirMap.get(afterNorm) || afterNorm;
      const page = pagesByTitle.get(resolved) || pagesByTitle.get(afterNorm);
      if (!page || 'missing' in page) continue;
      const arLink = page.langlinks?.[0]?.['*'];
      const qid = page.pageprops?.wikibase_item;
      if (arLink || qid || page.title) {
        out.set(orig, {
          arTitle: arLink,
          description: page.description,
          qid,
          resolvedTitle: page.title || resolved,
        });
      }
    }
  };

  for (let i = 0; i < chunks.length; i += 4) {
    await Promise.allSettled(chunks.slice(i, i + 4).map(runChunk));
  }

  return out;
}

async function fetchWikidataArabicLabels(qids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const uniqueQids = Array.from(new Set(qids.filter((q) => /^Q\d+$/.test(q))));
  if (uniqueQids.length === 0) return out;

  const CHUNK_SIZE = 45;
  const chunks: string[][] = [];
  for (let i = 0; i < uniqueQids.length; i += CHUNK_SIZE) {
    chunks.push(uniqueQids.slice(i, i + CHUNK_SIZE));
  }

  const runChunk = async (chunk: string[]) => {
    const url = `${WIKIDATA_API}?action=wbgetentities&ids=${encodeURIComponent(
      chunk.join('|')
    )}&props=labels&languages=ar&format=json`;
    const json = (await fetchJsonSafe(url, 3800)) as {
      entities?: Record<string, { labels?: { ar?: { value?: string } } }>;
    } | null;
    if (!json?.entities) return;
    for (const [qid, entity] of Object.entries(json.entities)) {
      const arVal = entity?.labels?.ar?.value?.trim();
      if (arVal) {
        out.set(qid, arVal);
      }
    }
  };

  for (let i = 0; i < chunks.length; i += 3) {
    await Promise.allSettled(chunks.slice(i, i + 3).map(runChunk));
  }
  return out;
}

function cleanTeamHintText(teamHint?: string): string {
  if (!teamHint) return '';
  return expandAbbreviations(teamHint)
    .replace(/\b(FC|F\.C\.|CF|C\.F\.|SC|S\.C\.|AC|A\.C\.|AFC|U19|U20|U21|U23|Women|W)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractMentionsTeam(extract: string, cleanTeam: string): boolean {
  if (!extract || !cleanTeam) return false;
  const exNorm = normalizeLatinForMatch(extract);
  const teamNorm = normalizeLatinForMatch(cleanTeam);
  if (!teamNorm) return false;
  if (exNorm.includes(teamNorm)) return true;
  const teamTokens = teamNorm.split(/\s+/).filter((t) => t.length >= 4 && !NAME_PARTICLES.has(t));
  if (teamTokens.length === 0) return false;
  return teamTokens.every((tok) => exNorm.includes(tok));
}

async function fetchBatchExtracts(
  apiBase: string,
  titles: string[],
  exchars = 260
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const unique = Array.from(new Set(titles.map((t) => t.trim()).filter(Boolean)));
  if (unique.length === 0) return out;

  const CHUNK_SIZE = 18;
  for (let i = 0; i < unique.length; i += CHUNK_SIZE) {
    const chunk = unique.slice(i, i + CHUNK_SIZE);
    const url = `${apiBase}?action=query&titles=${encodeURIComponent(
      chunk.join('|')
    )}&redirects=1&prop=extracts&exintro=1&explaintext=1&exchars=${exchars}&format=json`;
    const json = (await fetchJsonSafe(url, 3800)) as {
      query?: {
        normalized?: Array<{ from: string; to: string }>;
        redirects?: Array<{ from: string; to: string }>;
        pages?: Record<string, { title?: string; extract?: string }>;
      };
    } | null;
    if (!json?.query) continue;

    const normMap = new Map<string, string>();
    for (const n of json.query.normalized || []) normMap.set(n.from, n.to);
    const redirMap = new Map<string, string>();
    for (const r of json.query.redirects || []) redirMap.set(r.from, r.to);
    const byTitle = new Map<string, string>();
    for (const p of Object.values(json.query.pages || {})) {
      if (p.title && p.extract) byTitle.set(p.title, p.extract);
    }

    for (const orig of chunk) {
      const afterNorm = normMap.get(orig) || orig;
      const resolved = redirMap.get(afterNorm) || afterNorm;
      const ex = byTitle.get(resolved) || byTitle.get(afterNorm);
      if (ex) out.set(orig, ex);
    }
  }
  return out;
}

function extractArabicFullNameFromLead(extract: string): string {
  if (!extract) return '';
  const firstLine = extract.split('\n')[0].trim();
  // Cut before parentheticals, Arabic commas, or biographical lead verbs ("هو لاعب", "هي لاعبة", "مواليد", "ولد")
  const lead = firstLine
    .split(/\s*(?:\(|،|,|\bهو\b|\bهي\b|\bمواليد\b|\bولد\b|\bوُلد\b|\bالمولود\b|\bالمعروف\b|\bلاعب\b|\bمدرب\b)/)[0]
    .replace(/[«»"'ـ\-–—:؛.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!lead || lead.length < 6 || lead.length > 58) return '';
  if (hasLatinLetters(lead) || /\d/.test(lead)) return '';
  const words = lead.split(/\s+/).filter(Boolean);
  if (words.length < 2 || words.length > 6) return '';
  return lead;
}

function extractEnglishFullNameFromLead(extract: string): string {
  if (!extract) return '';
  const firstLine = extract.split('\n')[0].trim();
  const lead = firstLine
    .split(/\s*(?:\(|,|;|\bis\b|\bwas\b|\bborn\b)/i)[0]
    .replace(/[""'–—:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!lead || lead.length < 5 || lead.length > 56) return '';
  if (/\d/.test(lead)) return '';
  const words = lead.split(/\s+/).filter(Boolean);
  if (words.length < 2 || words.length > 6) return '';
  return lead;
}

function stripWikiParens(title: string): string {
  return title.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
}

interface SearchHitResult {
  arTitle?: string;
  rawArTitle?: string;
  qid?: string;
  enTitle?: string;
  rawEnTitle?: string;
}

async function runSingleWikiSearchQuery(
  query: string,
  sourceTerm: string,
  kind: WikiEntityKind,
  limit: number,
  cleanTeam = ''
): Promise<SearchHitResult | null> {
  const url = `${WIKI_API}?action=query&generator=search&gsrsearch=${encodeURIComponent(
    query
  )}&gsrlimit=${limit}&prop=langlinks|description|pageprops&ppprop=wikibase_item&lllang=ar&format=json`;
  const json = (await fetchJsonSafe(url, 3200)) as {
    query?: {
      pages?: Record<string, WikiPageResult & { index?: number }>;
    };
  } | null;
  if (!json?.query?.pages) return null;

  const pages = Object.values(json.query.pages).sort(
    (a, b) => (a.index ?? 99) - (b.index ?? 99)
  );

  interface MatchedCandidate {
    page: WikiPageResult & { index?: number };
    cleanedAr?: string;
    rawAr?: string;
    qid?: string;
    enTitle: string;
    rawEnTitle: string;
    score: number;
  }

  const matched: MatchedCandidate[] = [];
  for (const page of pages) {
    if (!isSportsDescription(page.description, kind)) continue;
    if (page.title && !isMatchingTitleForSearch(sourceTerm, page.title, kind)) continue;
    const rawAr = page.langlinks?.[0]?.['*'];
    const cleanedAr = rawAr ? cleanArabicWikiTitle(rawAr, kind) : '';
    const qid = page.pageprops?.wikibase_item;
    const rawEnTitle = page.title || '';
    const enTitle = stripWikiParens(rawEnTitle);

    if (kind !== 'player' && !cleanedAr && !qid) continue;
    if (kind === 'player' && !cleanedAr && !qid && !enTitle) continue;

    matched.push({
      page,
      cleanedAr: cleanedAr || undefined,
      rawAr: rawAr || undefined,
      qid,
      enTitle,
      rawEnTitle,
      score: Math.max(0, 12 - (page.index ?? 12)) + (cleanedAr ? 12 : 0),
    });
  }

  if (matched.length === 0) return null;

  // Disambiguate multiple matching players (e.g. "Jobe Bellingham" vs "Jude Bellingham" for Real Madrid!)
  if (kind === 'player' && matched.length > 1 && cleanTeam) {
    const extracts = await fetchBatchExtracts(
      WIKI_API,
      matched.slice(0, 4).map((m) => m.rawEnTitle),
      300
    );
    for (const cand of matched) {
      const ex = extracts.get(cand.rawEnTitle) || '';
      if (extractMentionsTeam(ex, cleanTeam)) {
        cand.score += 65;
      }
    }
    matched.sort((a, b) => b.score - a.score);
  }

  const best = matched[0];
  return {
    arTitle: best.cleanedAr,
    rawArTitle: best.rawAr,
    qid: best.qid,
    enTitle: best.enTitle || undefined,
    rawEnTitle: best.rawEnTitle || undefined,
  };
}

async function searchSingleWikiEntity(
  item: WikiLookupItem
): Promise<SearchHitResult | null> {
  if (item.kind === 'player') {
    const expanded = expandPlayerName(item.term);
    const cleanTeam = cleanTeamHintText(item.teamHint);

    const queries: string[] = [];
    const tokens = expanded.split(/\s+/).filter(Boolean);
    if (isInitialedPlayerName(expanded)) {
      const surnamePart = expanded
        .replace(/^(?:[A-Za-z]\.(?:\s*[A-Za-z]\.)*|[A-Za-z])\s+/, '')
        .trim();
      if (cleanTeam && surnamePart) {
        queries.push(`${surnamePart} ${cleanTeam} footballer`);
      }
      if (surnamePart) {
        queries.push(`${surnamePart} footballer`);
      }
    } else {
      if (cleanTeam) {
        queries.push(`${expanded} ${cleanTeam} footballer`);
      }
      queries.push(`${expanded} footballer`);
      // Surname + club fallback handles transliteration spelling variants like "Salim Al-Najdi" -> "Salem Al-Najdi"
      if (cleanTeam && tokens.length >= 2) {
        const surnamePart = tokens.slice(1).join(' ');
        if (surnamePart.length >= 3) {
          queries.push(`${surnamePart} ${cleanTeam} footballer`);
        }
      }
    }

    let bestFallback: SearchHitResult | null = null;
    for (const q of queries) {
      const hit = await runSingleWikiSearchQuery(q, expanded, 'player', 6, cleanTeam);
      if (hit?.arTitle) return hit;
      if (hit && !bestFallback) bestFallback = hit;
    }
    return bestFallback;
  }

  const expanded = expandAbbreviations(item.term);
  const country = item.countryHint ? expandAbbreviations(item.countryHint) : '';
  let query = expanded;
  if (item.kind === 'team') {
    query = country ? `${expanded} ${country} football` : `${expanded} football club`;
  } else if (item.kind === 'league') {
    query = country ? `${country} ${expanded} football` : `${expanded} football league`;
  } else {
    return null;
  }

  return runSingleWikiSearchQuery(query, expanded, item.kind, 3);
}

export interface DetailedWikiResolution {
  arMap: Map<string, string>;
  /** Full English Wikipedia names for players who had an English article (or English full birth name) without a multi-word Arabic Wikipedia name */
  enFullMap: Map<string, string>;
}

export async function resolveBatchFromWikipediaDetailed(
  items: WikiLookupItem[],
  options: { maxSearchFallback?: number } = {}
): Promise<DetailedWikiResolution> {
  loadDiskCache();
  const results = new Map<string, string>();
  const enFullMap = new Map<string, string>();
  const unresolvedItems: Array<{ item: WikiLookupItem; key: string; candidates: string[] }> = [];
  const directSearchItems: Array<{ item: WikiLookupItem; key: string }> = [];
  const seenKeys = new Set<string>();

  for (const item of items) {
    const cleanTerm = item.term.trim();
    if (!cleanTerm || !hasLatinLetters(cleanTerm)) continue;
    const key = makeCacheKey(cleanTerm, item.kind, item.countryHint, item.teamHint);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    const cached = getCachedWikiTranslation(cleanTerm, item.kind, item.countryHint, item.teamHint);
    // Re-resolve cached single-word player nicknames so they expand to full names
    const isStaleSingleWordPlayer = item.kind === 'player' && Boolean(cached && !cached.includes(' '));
    if (cached && !isStaleSingleWordPlayer) {
      results.set(key, cached);
      continue;
    }

    const normalizedItem: WikiLookupItem = { ...item, term: cleanTerm };
    const candidates = buildCandidatesForItem(normalizedItem);
    if (candidates.length > 0) {
      unresolvedItems.push({ item: normalizedItem, key, candidates });
    } else if (normalizedItem.kind === 'player') {
      directSearchItems.push({ item: normalizedItem, key });
    }
  }

  if (unresolvedItems.length === 0 && directSearchItems.length === 0) {
    return { arMap: results, enFullMap };
  }

  // Phase 1: Batch Wikipedia titles -> langlinks|description|wikibase_item
  const allTitles = Array.from(
    new Set(unresolvedItems.flatMap((entry) => entry.candidates))
  );
  const batchHitMap = allTitles.length > 0 ? await fetchBatchLanglinks(allTitles) : new Map<string, BatchHitEntry>();

  const stillMissing: Array<{ item: WikiLookupItem; key: string }> = [...directSearchItems];
  const pendingWikidata: Array<{
    item: WikiLookupItem;
    key: string;
    qid: string;
    rawEnTitle?: string;
    enTitle?: string;
  }> = [];
  const singleWordArPlayers: Array<{
    item: WikiLookupItem;
    key: string;
    rawArTitle: string;
    cleanedAr: string;
    rawEnTitle?: string;
  }> = [];

  for (const entry of unresolvedItems) {
    let matchedAr = '';
    let matchedRawAr = '';
    let matchedQid = '';
    let matchedRawEn = '';
    let matchedEnTitle = '';

    for (const cand of entry.candidates) {
      const hit = batchHitMap.get(cand);
      if (!hit) continue;
      const descOk =
        entry.item.kind === 'player' && !hit.description
          ? cand.includes('(footballer)')
          : isSportsDescription(hit.description, entry.item.kind);
      if (!descOk) continue;

      // Reject false Phase 1 redirects on players (e.g. "Javier Hernández" -> "Chicharito") so Phase 2 searches with teamHint
      if (
        entry.item.kind === 'player' &&
        hit.resolvedTitle &&
        !isMatchingTitleForSearch(entry.item.term, hit.resolvedTitle, 'player')
      ) {
        continue;
      }

      const rawEn = hit.resolvedTitle || cand;
      const cleanEn = stripWikiParens(rawEn);

      if (hit.arTitle) {
        const cleaned = cleanArabicWikiTitle(hit.arTitle, entry.item.kind);
        if (cleaned) {
          matchedAr = cleaned;
          matchedRawAr = hit.arTitle;
          matchedRawEn = rawEn;
          matchedEnTitle = cleanEn;
          break;
        }
      }
      if (!matchedQid && hit.qid) {
        matchedQid = hit.qid;
        matchedRawEn = rawEn;
        matchedEnTitle = cleanEn;
      } else if (!matchedEnTitle && cleanEn) {
        matchedRawEn = rawEn;
        matchedEnTitle = cleanEn;
      }
    }

    if (matchedAr) {
      if (entry.item.kind === 'player' && !matchedAr.includes(' ')) {
        singleWordArPlayers.push({
          item: entry.item,
          key: entry.key,
          rawArTitle: matchedRawAr,
          cleanedAr: matchedAr,
          rawEnTitle: matchedRawEn,
        });
      } else {
        results.set(entry.key, matchedAr);
        saveWikiTranslation(
          entry.item.term,
          entry.item.kind,
          matchedAr,
          entry.item.countryHint,
          entry.item.teamHint
        );
      }
    } else if (matchedQid) {
      pendingWikidata.push({
        item: entry.item,
        key: entry.key,
        qid: matchedQid,
        rawEnTitle: matchedRawEn,
        enTitle: matchedEnTitle,
      });
    } else if (
      entry.item.kind === 'team' ||
      entry.item.kind === 'league' ||
      entry.item.kind === 'player'
    ) {
      stillMissing.push({ item: entry.item, key: entry.key });
    }
  }

  // Phase 2: Wikipedia Search fallback for remaining tricky clubs, leagues, and players
  const searchCap = options.maxSearchFallback ?? 18;
  const searchQueue = stillMissing.slice(0, searchCap);
  if (searchQueue.length > 0) {
    const CONCURRENCY = 4;
    for (let i = 0; i < searchQueue.length; i += CONCURRENCY) {
      const slice = searchQueue.slice(i, i + CONCURRENCY);
      const settled = await Promise.allSettled(
        slice.map(async ({ item, key }) => {
          const hit = await searchSingleWikiEntity(item);
          if (hit?.arTitle) {
            if (item.kind === 'player' && !hit.arTitle.includes(' ') && hit.rawArTitle) {
              singleWordArPlayers.push({
                item,
                key,
                rawArTitle: hit.rawArTitle,
                cleanedAr: hit.arTitle,
                rawEnTitle: hit.rawEnTitle,
              });
            } else {
              results.set(key, hit.arTitle);
              saveWikiTranslation(item.term, item.kind, hit.arTitle, item.countryHint, item.teamHint);
            }
          } else if (hit?.qid) {
            pendingWikidata.push({
              item,
              key,
              qid: hit.qid,
              rawEnTitle: hit.rawEnTitle,
              enTitle: hit.enTitle,
            });
          } else if (item.kind === 'player' && hit?.enTitle && hit.enTitle.includes(' ')) {
            enFullMap.set(key, hit.enTitle);
          }
        })
      );
      void settled;
    }
  }

  // Phase 3A: Batch Wikidata Arabic label fallback for English Wikipedia pages without an arwiki article yet
  if (pendingWikidata.length > 0) {
    const wikidataLabels = await fetchWikidataArabicLabels(pendingWikidata.map((p) => p.qid));
    for (const p of pendingWikidata) {
      const rawLabel = wikidataLabels.get(p.qid);
      const cleaned = rawLabel ? cleanArabicWikiTitle(rawLabel, p.item.kind) : '';
      if (cleaned) {
        if (p.item.kind === 'player' && !cleaned.includes(' ')) {
          singleWordArPlayers.push({
            item: p.item,
            key: p.key,
            rawArTitle: rawLabel || cleaned,
            cleanedAr: cleaned,
            rawEnTitle: p.rawEnTitle,
          });
        } else {
          results.set(p.key, cleaned);
          saveWikiTranslation(p.item.term, p.item.kind, cleaned, p.item.countryHint, p.item.teamHint);
        }
      } else if (p.item.kind === 'player' && p.enTitle && p.enTitle.includes(' ')) {
        // Keep English Wikipedia's full player name (e.g. "Carlos Dotor", "Bil Nsongo") so initialed names expand to full names!
        enFullMap.set(p.key, p.enTitle);
      }
    }
  }

  // Phase 3B: Expand single-word Arabic player nicknames (e.g. "بيدري", "جالينو", "رودري", "بينتو") to their full name from Wikipedia lead!
  if (singleWordArPlayers.length > 0) {
    const arExtracts = await fetchBatchExtracts(
      AR_WIKI_API,
      singleWordArPlayers.map((p) => p.rawArTitle),
      220
    );
    const needEnFullExtract: typeof singleWordArPlayers = [];

    for (const p of singleWordArPlayers) {
      const ex = arExtracts.get(p.rawArTitle) || '';
      const fullAr = extractArabicFullNameFromLead(ex);
      if (fullAr) {
        results.set(p.key, fullAr);
        saveWikiTranslation(p.item.term, p.item.kind, fullAr, p.item.countryHint, p.item.teamHint);
      } else if (p.rawEnTitle) {
        needEnFullExtract.push(p);
      } else {
        results.set(p.key, p.cleanedAr);
        saveWikiTranslation(p.item.term, p.item.kind, p.cleanedAr, p.item.countryHint, p.item.teamHint);
      }
    }

    if (needEnFullExtract.length > 0) {
      const enExtracts = await fetchBatchExtracts(
        WIKI_API,
        needEnFullExtract.map((p) => p.rawEnTitle || ''),
        200
      );
      for (const p of needEnFullExtract) {
        const enEx = p.rawEnTitle ? enExtracts.get(p.rawEnTitle) || '' : '';
        const fullEn = extractEnglishFullNameFromLead(enEx);
        if (fullEn && fullEn.includes(' ')) {
          enFullMap.set(p.key, fullEn);
        } else {
          results.set(p.key, p.cleanedAr);
          saveWikiTranslation(p.item.term, p.item.kind, p.cleanedAr, p.item.countryHint, p.item.teamHint);
        }
      }
    }
  }

  return { arMap: results, enFullMap };
}

export async function resolveBatchFromWikipedia(
  items: WikiLookupItem[],
  options: { maxSearchFallback?: number } = {}
): Promise<Map<string, string>> {
  const { arMap } = await resolveBatchFromWikipediaDetailed(items, options);
  return arMap;
}

export function getWikiResultForItem(
  map: Map<string, string>,
  term: string,
  kind: WikiEntityKind,
  countryHint?: string,
  teamHint?: string
): string | null {
  const key = makeCacheKey(term, kind, countryHint, teamHint);
  const v = map.get(key) || getCachedWikiTranslation(term, kind, countryHint, teamHint);
  if (v) return v;
  if (kind === 'league' && INTL_COUNTRY_HINTS.has((countryHint || '').trim().toLowerCase())) {
    const fallbackKey = makeCacheKey(term, 'league');
    return map.get(fallbackKey) || getCachedWikiTranslation(term, 'league');
  }
  if (kind === 'player' && teamHint && !isInitialedPlayerName(term)) {
    const fallbackKey = makeCacheKey(term, 'player');
    return map.get(fallbackKey) || getCachedWikiTranslation(term, 'player');
  }
  return null;
}

export function getWikiKeyForItem(
  term: string,
  kind: WikiEntityKind,
  countryHint?: string,
  teamHint?: string
): string {
  return makeCacheKey(term, kind, countryHint, teamHint);
}
