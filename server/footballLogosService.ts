import {
  findEnglishTermsForArabicQuery,
  lookupExactArabicSports,
  lookupExactEnglishForArabic,
  sanitizeArabicTeamName,
} from './arabicSportsTranslator.ts';
import {
  isDomesticOrClubCompetition,
  resolveCircularNationalFlagUrl,
} from './nationalFlags.ts';

const SITE_BASE = 'https://football-logos.cc';
const ASSETS_BASE = 'https://assets.football-logos.cc';
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const CONFEDERATION_IDS = new Set([
  'fifa',
  'uefa',
  'conmebol',
  'concacaf',
  'afc',
  'caf',
  'ofc',
]);

export type FootballLogoType = 'national-team' | 'tournament' | 'club';
export type FootballLogoFilterType = 'all' | 'national-teams' | 'tournaments' | 'clubs';

interface RawAcEntry {
  id: string;
  name: string;
  categoryId: string;
  alt?: string[];
  native?: string;
  h: string;
  hasPng?: boolean;
  hasSvg?: boolean;
  variantCount?: number;
}

interface ParsedPageCard {
  id: string;
  categoryId: string;
  pagePath: string;
  thumb256Url?: string;
  hires512Url?: string;
  hires700Url?: string;
  hires1500Url?: string;
  svgUrl?: string;
}

export interface FootballLogoItem {
  id: string;
  name: string;
  nameAr?: string;
  categoryId: string;
  countryNameEn: string;
  countryNameAr: string;
  emoji?: string;
  type: FootballLogoType;
  thumbUrl: string;
  hiresUrl?: string;
  circularFlagUrl?: string;
  pageUrl: string;
}

export interface FootballLogoCountryMeta {
  id: string;
  nameEn: string;
  nameAr: string;
  emoji: string;
  count: number;
}

const INDEX_TTL_MS = 6 * 60 * 60 * 1000;
const PAGE_TTL_MS = 6 * 60 * 60 * 1000;

let indexCache: { fetchedAt: number; items: RawAcEntry[] } | null = null;
let indexInFlight: Promise<RawAcEntry[]> | null = null;

const pageCache = new Map<string, { fetchedAt: number; cards: Map<string, ParsedPageCard> }>();
const pageInFlight = new Map<string, Promise<Map<string, ParsedPageCard>>>();

const CURATED_COUNTRIES: Array<{
  id: string;
  nameEn: string;
  nameAr: string;
  emoji: string;
}> = [
  { id: 'morocco', nameEn: 'Morocco', nameAr: 'المغرب', emoji: '🇲🇦' },
  { id: 'spain', nameEn: 'Spain', nameAr: 'إسبانيا', emoji: '🇪🇸' },
  { id: 'england', nameEn: 'England', nameAr: 'إنجلترا', emoji: '🏴󠁧󠁢󠁥󠁮󠁧󠁿' },
  { id: 'france', nameEn: 'France', nameAr: 'فرنسا', emoji: '🇫🇷' },
  { id: 'germany', nameEn: 'Germany', nameAr: 'ألمانيا', emoji: '🇩🇪' },
  { id: 'italy', nameEn: 'Italy', nameAr: 'إيطاليا', emoji: '🇮🇹' },
  { id: 'saudi-arabia', nameEn: 'Saudi Arabia', nameAr: 'السعودية', emoji: '🇸🇦' },
  { id: 'egypt', nameEn: 'Egypt', nameAr: 'مصر', emoji: '🇪🇬' },
  { id: 'algeria', nameEn: 'Algeria', nameAr: 'الجزائر', emoji: '🇩🇿' },
  { id: 'tunisia', nameEn: 'Tunisia', nameAr: 'تونس', emoji: '🇹🇳' },
  { id: 'qatar', nameEn: 'Qatar', nameAr: 'قطر', emoji: '🇶🇦' },
  { id: 'uae', nameEn: 'United Arab Emirates', nameAr: 'الإمارات', emoji: '🇦🇪' },
  { id: 'portugal', nameEn: 'Portugal', nameAr: 'البرتغال', emoji: '🇵🇹' },
  { id: 'netherlands', nameEn: 'Netherlands', nameAr: 'هولندا', emoji: '🇳🇱' },
  { id: 'brazil', nameEn: 'Brazil', nameAr: 'البرازيل', emoji: '🇧🇷' },
  { id: 'argentina', nameEn: 'Argentina', nameAr: 'الأرجنتين', emoji: '🇦🇷' },
  { id: 'turkey', nameEn: 'Turkey', nameAr: 'تركيا', emoji: '🇹🇷' },
  { id: 'belgium', nameEn: 'Belgium', nameAr: 'بلجيكا', emoji: '🇧🇪' },
  { id: 'usa', nameEn: 'USA', nameAr: 'أمريكا', emoji: '🇺🇸' },
  { id: 'scotland', nameEn: 'Scotland', nameAr: 'اسكتلندا', emoji: '🏴󠁧󠁢󠁳󠁣󠁴󠁿' },
  { id: 'iraq', nameEn: 'Iraq', nameAr: 'العراق', emoji: '🇮🇶' },
  { id: 'jordan', nameEn: 'Jordan', nameAr: 'الأردن', emoji: '🇯🇴' },
  { id: 'kuwait', nameEn: 'Kuwait', nameAr: 'الكويت', emoji: '🇰🇼' },
  { id: 'bahrain', nameEn: 'Bahrain', nameAr: 'البحرين', emoji: '🇧🇭' },
  { id: 'oman', nameEn: 'Oman', nameAr: 'عمان', emoji: '🇴🇲' },
  { id: 'libya', nameEn: 'Libya', nameAr: 'ليبيا', emoji: '🇱🇾' },
  { id: 'senegal', nameEn: 'Senegal', nameAr: 'السنغال', emoji: '🇸🇳' },
  { id: 'nigeria', nameEn: 'Nigeria', nameAr: 'نيجيريا', emoji: '🇳🇬' },
  { id: 'cameroon', nameEn: 'Cameroon', nameAr: 'الكاميرون', emoji: '🇨🇲' },
  { id: 'cote-d-ivoire', nameEn: "Côte d'Ivoire", nameAr: 'ساحل العاج', emoji: '🇨🇮' },
  { id: 'south-africa', nameEn: 'South Africa', nameAr: 'جنوب إفريقيا', emoji: '🇿🇦' },
  { id: 'japan', nameEn: 'Japan', nameAr: 'اليابان', emoji: '🇯🇵' },
  { id: 'south-korea', nameEn: 'South Korea', nameAr: 'كوريا الجنوبية', emoji: '🇰🇷' },
  { id: 'mexico', nameEn: 'Mexico', nameAr: 'المكسيك', emoji: '🇲🇽' },
  { id: 'colombia', nameEn: 'Colombia', nameAr: 'كولومبيا', emoji: '🇨🇴' },
  { id: 'croatia', nameEn: 'Croatia', nameAr: 'كرواتيا', emoji: '🇭🇷' },
  { id: 'switzerland', nameEn: 'Switzerland', nameAr: 'سويسرا', emoji: '🇨🇭' },
  { id: 'austria', nameEn: 'Austria', nameAr: 'النمسا', emoji: '🇦🇹' },
  { id: 'denmark', nameEn: 'Denmark', nameAr: 'الدنمارك', emoji: '🇩🇰' },
  { id: 'sweden', nameEn: 'Sweden', nameAr: 'السويد', emoji: '🇸🇪' },
  { id: 'norway', nameEn: 'Norway', nameAr: 'النرويج', emoji: '🇳🇴' },
  { id: 'poland', nameEn: 'Poland', nameAr: 'بولندا', emoji: '🇵🇱' },
  { id: 'greece', nameEn: 'Greece', nameAr: 'اليونان', emoji: '🇬🇷' },
  { id: 'ukraine', nameEn: 'Ukraine', nameAr: 'أوكرانيا', emoji: '🇺🇦' },
  { id: 'russia', nameEn: 'Russia', nameAr: 'روسيا', emoji: '🇷🇺' },
];

const CURATED_COUNTRY_MAP = new Map(CURATED_COUNTRIES.map((c) => [c.id, c]));

const TOURNAMENT_ID_HINTS =
  /(?:^|-)(?:league|liga|ligue|bundesliga|serie-a|serie-b|botola|eredivisie|primeira-liga|super-lig|superliga|premiership|championship|ekstraklasa|allsvenskan|eliteserien|a-league|k-league|j1-league|j-league|mls|copa|coupe|cup|pokal|coppa|taca|taça|trophy|shield|super-cup|supercup|supercopa|trophee|champions|europa|conference|libertadores|sudamericana|afcon|euro-\d|world-cup|nations-league|arab-cup|primera-division|primera-rff|second-division|stars-league|pro-league|premier-division)(?:$|-)/i;

const CLUB_FALSE_POSITIVE_TOURNAMENTS = new Set([
  'real-union',
  'union-berlin',
  'dc-united',
  'manchester-united',
]);

function classifyLogoEntry(entry: RawAcEntry): FootballLogoType {
  if (
    entry.id.endsWith('-national-team') ||
    entry.id.includes('-womens-national-team') ||
    entry.id.includes('-u23') ||
    entry.id.includes('-u21') ||
    entry.id.includes('-u20') ||
    entry.id.includes('-u17')
  ) {
    if (entry.categoryId !== 'tournaments') {
      return 'national-team';
    }
  }
  if (entry.categoryId === 'tournaments') {
    return 'tournament';
  }
  if (
    !CLUB_FALSE_POSITIVE_TOURNAMENTS.has(entry.id) &&
    (TOURNAMENT_ID_HINTS.test(entry.id) ||
      /\b(premier league|la liga|serie a|bundesliga|ligue 1|botola|copa del rey|fa cup|carabao|efl cup|dfb-pokal|coppa italia|coupe de france|supercopa|super cup|stars league|pro league|premier division)\b/i.test(
        entry.name
      ))
  ) {
    return 'tournament';
  }
  return 'club';
}

function resolveNationalFlagForLogoEntry(
  categoryId: string,
  id: string,
  name?: string,
  nameAr?: string
): string | null {
  if (name || nameAr) {
    const direct = resolveCircularNationalFlagUrl(name, nameAr);
    if (direct) return direct;
  }
  const cleanSlug = String(id || '')
    .replace(/--.*$/, '')
    .replace(/(?:-womens?)?-national-team$/i, '')
    .replace(/-u\d{2}$/i, '')
    .replace(/-/g, ' ')
    .trim();
  if (cleanSlug) {
    const fromSlug = resolveCircularNationalFlagUrl(cleanSlug);
    if (fromSlug) return fromSlug;
  }
  const cleanCat = String(categoryId || '').replace(/-/g, ' ').trim();
  if (cleanCat && cleanCat !== 'tournaments' && cleanCat !== 'brands') {
    const fromCat = resolveCircularNationalFlagUrl(cleanCat);
    if (fromCat) return fromCat;
  }
  return null;
}

function buildAssetFolder(categoryId: string, id: string): string {
  const baseLogoId = id.split('--')[0];
  if (categoryId === 'tournaments' && CONFEDERATION_IDS.has(baseLogoId)) {
    return `${ASSETS_BASE}/logos`;
  }
  return `${ASSETS_BASE}/logos/${categoryId}`;
}

function buildThumb64Url(entry: RawAcEntry): string {
  return `${buildAssetFolder(entry.categoryId, entry.id)}/64x64/${entry.id}.${entry.h}.png`;
}

function titleCaseSlug(slug: string): string {
  return slug
    .split('-')
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : ''))
    .join(' ');
}

function getCountryDisplay(categoryId: string): {
  nameEn: string;
  nameAr: string;
  emoji: string;
} {
  if (categoryId === 'tournaments') {
    return { nameEn: 'Tournaments', nameAr: 'البطولات والمسابقات', emoji: '🏆' };
  }
  if (categoryId === 'brands') {
    return { nameEn: 'Kit Brands', nameAr: 'شركات الملابس', emoji: '👕' };
  }
  const curated = CURATED_COUNTRY_MAP.get(categoryId);
  if (curated) return curated;
  const nameEn = titleCaseSlug(categoryId);
  const nameAr = lookupExactArabicSports(nameEn, 'country') || nameEn;
  return { nameEn, nameAr, emoji: '🏳️' };
}

function normalizeSearchStr(str: string): string {
  return String(str || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[.'’‘`´ʼ_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasArabicLetters(str: string): boolean {
  return /[\u0600-\u06FF]/.test(str);
}

function getArabicLabelForEntry(entry: RawAcEntry, type: FootballLogoType): string | undefined {
  if (entry.native && hasArabicLetters(entry.native)) {
    return type === 'club' ? sanitizeArabicTeamName(entry.native) : entry.native.trim();
  }
  if (entry.alt) {
    const arAlt = entry.alt.find((a) => hasArabicLetters(a));
    if (arAlt) {
      return type === 'club' ? sanitizeArabicTeamName(arAlt) : arAlt.trim();
    }
  }
  if (type === 'national-team') {
    const countryDisp = getCountryDisplay(entry.categoryId);
    if (hasArabicLetters(countryDisp.nameAr)) {
      return `منتخب ${countryDisp.nameAr}`;
    }
  }
  const kind = type === 'tournament' ? 'league' : 'team';
  const exact = lookupExactArabicSports(entry.name, kind);
  if (exact && hasArabicLetters(exact)) {
    return exact;
  }
  if (type === 'club') {
    const baseName = entry.name.replace(/\b(fc|cf|sc|ac|afc|club)\b/gi, '').trim();
    const baseExact = lookupExactArabicSports(baseName, 'team');
    if (baseExact && hasArabicLetters(baseExact)) return baseExact;
  }
  return undefined;
}

export async function getFootballLogosIndex(): Promise<RawAcEntry[]> {
  if (indexCache && Date.now() - indexCache.fetchedAt < INDEX_TTL_MS) {
    return indexCache.items;
  }
  if (indexInFlight) {
    return indexInFlight;
  }

  indexInFlight = (async () => {
    try {
      const res = await fetch(`${SITE_BASE}/ac-v3.json`, {
        headers: {
          'User-Agent': BROWSER_UA,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) {
        throw new Error(`football-logos.cc index error (${res.status})`);
      }
      const data = (await res.json()) as RawAcEntry[];
      const filtered = Array.isArray(data) ? data.filter((x) => x && x.id && x.h) : [];
      indexCache = { fetchedAt: Date.now(), items: filtered };
      return filtered;
    } catch (err) {
      if (indexCache) return indexCache.items;
      throw err;
    } finally {
      indexInFlight = null;
    }
  })();

  return indexInFlight;
}

function parseCardsFromHtml(html: string): Map<string, ParsedPageCard> {
  const map = new Map<string, ParsedPageCard>();
  const cardBlocks = html.split('<div class="logo-card ');
  for (let i = 1; i < cardBlocks.length; i++) {
    const block = cardBlocks[i];
    const endIdx = block.indexOf('data-svg-download');
    const chunk = endIdx > 0 ? block.slice(0, endIdx + 200) : block.slice(0, 2600);

    const catMatch = chunk.match(/data-category-id="([^"]+)"/);
    const idMatch = chunk.match(/data-logo-id="([^"]+)"/);
    if (!idMatch) continue;

    const logoId = idMatch[1];
    const categoryId = catMatch ? catMatch[1] : '';
    const hrefMatch = chunk.match(/<a href="([^"]+)"/);
    const imgMatch = chunk.match(
      /<img\s+src="(https:\/\/assets\.football-logos\.cc\/logos\/(?:[^"]+\/)?)(?:64x64|128x128|256x256|512x512|700x700|1500x1500)\/([^"?]+)"/
    );

    let assetDirPrefix = '';
    if (imgMatch) {
      assetDirPrefix = imgMatch[1];
    } else if (categoryId) {
      assetDirPrefix = `${buildAssetFolder(categoryId, logoId)}/`;
    }

    const sizeHashes = new Map<string, string>();
    const optRegex = /<option\s+value="(\d+)::([a-f0-9]+)"/g;
    let m: RegExpExecArray | null;
    while ((m = optRegex.exec(chunk)) !== null) {
      sizeHashes.set(m[1], m[2]);
    }

    const makeUrl = (sz: string): string | undefined => {
      const hash = sizeHashes.get(sz);
      if (!hash || !assetDirPrefix) return undefined;
      return `${assetDirPrefix}${sz}x${sz}/${logoId}.${hash}.png`;
    };

    const imgSrc256 =
      makeUrl('256') ||
      (imgMatch ? `${imgMatch[1]}256x256/${imgMatch[2]}` : undefined);

    const svgAttrMatch = chunk.match(/data-svg-hash="([a-f0-9]+)"/);
    const svgUrl =
      svgAttrMatch && assetDirPrefix
        ? `${assetDirPrefix}${logoId}.${svgAttrMatch[1]}.svg`
        : undefined;

    map.set(`${categoryId}:${logoId}`, {
      id: logoId,
      categoryId,
      pagePath: hrefMatch ? hrefMatch[1] : `/${categoryId}/${logoId}/`,
      thumb256Url: imgSrc256,
      hires512Url: makeUrl('512'),
      hires700Url: makeUrl('700'),
      hires1500Url: makeUrl('1500'),
      svgUrl,
    });
  }
  return map;
}

async function fetchAndCachePage(pageSlug: string): Promise<Map<string, ParsedPageCard>> {
  const cleanSlug = pageSlug.replace(/^\/+|\/+$/g, '');
  const existing = pageCache.get(cleanSlug);
  if (existing && Date.now() - existing.fetchedAt < PAGE_TTL_MS) {
    return existing.cards;
  }
  const inflight = pageInFlight.get(cleanSlug);
  if (inflight) return inflight;

  const task = (async () => {
    try {
      const res = await fetch(`${SITE_BASE}/${cleanSlug}/`, {
        headers: {
          'User-Agent': BROWSER_UA,
          Accept: 'text/html',
        },
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) {
        return new Map<string, ParsedPageCard>();
      }
      const html = await res.text();
      const cards = parseCardsFromHtml(html);
      pageCache.set(cleanSlug, { fetchedAt: Date.now(), cards });
      return cards;
    } catch {
      return existing ? existing.cards : new Map<string, ParsedPageCard>();
    } finally {
      pageInFlight.delete(cleanSlug);
    }
  })();

  pageInFlight.set(cleanSlug, task);
  return task;
}

function getCachedCard(categoryId: string, id: string): ParsedPageCard | undefined {
  const key = `${categoryId}:${id}`;
  const fromCat = pageCache.get(categoryId)?.cards.get(key);
  if (fromCat) return fromCat;
  const fromNt = pageCache.get('national-teams')?.cards.get(key);
  if (fromNt) return fromNt;
  const fromTourn = pageCache.get('tournaments')?.cards.get(key);
  if (fromTourn) return fromTourn;
  return undefined;
}

export async function resolveFootballLogoHires(
  categoryId: string,
  id: string
): Promise<{
  thumbUrl: string;
  hiresUrl: string;
  pageUrl: string;
}> {
  const cleanCat = String(categoryId || '').trim();
  const cleanId = String(id || '').trim();
  const index = await getFootballLogosIndex();
  const entry = index.find((x) => x.categoryId === cleanCat && x.id === cleanId);

  // Always prefer national team country flags over federation crests
  const isNationalTeamEntry =
    (entry && classifyLogoEntry(entry) === 'national-team') ||
    (cleanCat !== 'tournaments' &&
      (cleanId.endsWith('-national-team') ||
        cleanId.includes('-womens-national-team') ||
        /-u(?:17|20|21|23)(?:$|--)/i.test(cleanId)));
  if (isNationalTeamEntry) {
    const flagUrl = resolveNationalFlagForLogoEntry(
      cleanCat,
      cleanId,
      entry?.name,
      entry?.native
    );
    if (flagUrl) {
      return {
        thumbUrl: flagUrl,
        hiresUrl: flagUrl,
        pageUrl: `${SITE_BASE}/${cleanCat}/${cleanId}/`,
      };
    }
  }

  const fallbackThumb = entry
    ? buildThumb64Url(entry)
    : `${buildAssetFolder(cleanCat, cleanId)}/64x64/${cleanId}.png`;

  let card = getCachedCard(cleanCat, cleanId);
  if (!card) {
    if (cleanCat === 'tournaments') {
      const cards = await fetchAndCachePage('tournaments');
      card = cards.get(`${cleanCat}:${cleanId}`);
    } else if (cleanId.endsWith('-national-team')) {
      const ntCards = await fetchAndCachePage('national-teams');
      card = ntCards.get(`${cleanCat}:${cleanId}`);
    }
    if (!card && cleanCat) {
      const catCards = await fetchAndCachePage(cleanCat);
      card = catCards.get(`${cleanCat}:${cleanId}`);
    }
  }

  // Fallback: fetch single logo page if variant/hash wasn't on the category page
  if (!card) {
    const baseLogoId = cleanId.split('--')[0];
    const singlePath =
      cleanCat === 'tournaments' && CONFEDERATION_IDS.has(baseLogoId)
        ? cleanId
        : `${cleanCat}/${cleanId}`;
    try {
      const res = await fetch(`${SITE_BASE}/${singlePath}/`, {
        headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html' },
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const html = await res.text();
        const m512 = html.match(
          /https:\/\/assets\.football-logos\.cc\/logos\/[^"'&]+\/512x512\/[^"'&]+\.png/
        );
        const m700 = html.match(
          /https:\/\/assets\.football-logos\.cc\/logos\/[^"'&]+\/700x700\/[^"'&]+\.png/
        );
        const m256 = html.match(
          /https:\/\/assets\.football-logos\.cc\/logos\/[^"'&]+\/256x256\/[^"'&]+\.png/
        );
        const hires = m700?.[0] || m512?.[0] || m256?.[0] || fallbackThumb;
        return {
          thumbUrl: m256?.[0] || fallbackThumb,
          hiresUrl: hires,
          pageUrl: `${SITE_BASE}/${singlePath}/`,
        };
      }
    } catch {
      // fall back below
    }
  }

  const hires =
    card?.hires700Url ||
    card?.hires512Url ||
    card?.hires1500Url ||
    card?.thumb256Url ||
    fallbackThumb;

  return {
    thumbUrl: card?.thumb256Url || fallbackThumb,
    hiresUrl: hires,
    pageUrl: card ? `${SITE_BASE}${card.pagePath}` : `${SITE_BASE}/${cleanCat}/${cleanId}/`,
  };
}

export async function getFootballLogosMeta(): Promise<{
  totalCount: number;
  nationalTeamsCount: number;
  tournamentsCount: number;
  clubsCount: number;
  countries: FootballLogoCountryMeta[];
}> {
  const index = await getFootballLogosIndex();
  const countByCat = new Map<string, number>();
  let nationalTeamsCount = 0;
  let tournamentsCount = 0;
  let clubsCount = 0;

  for (const item of index) {
    if (item.categoryId === 'brands') continue;
    countByCat.set(item.categoryId, (countByCat.get(item.categoryId) || 0) + 1);
    const t = classifyLogoEntry(item);
    if (t === 'national-team') nationalTeamsCount += 1;
    else if (t === 'tournament') tournamentsCount += 1;
    else clubsCount += 1;
  }

  const seen = new Set<string>();
  const countries: FootballLogoCountryMeta[] = [];

  for (const c of CURATED_COUNTRIES) {
    const count = countByCat.get(c.id) || 0;
    if (count > 0) {
      countries.push({
        id: c.id,
        nameEn: c.nameEn,
        nameAr: c.nameAr,
        emoji: c.emoji,
        count,
      });
      seen.add(c.id);
    }
  }

  const rest: FootballLogoCountryMeta[] = [];
  for (const [catId, count] of countByCat.entries()) {
    if (seen.has(catId) || catId === 'tournaments' || catId === 'brands') continue;
    const disp = getCountryDisplay(catId);
    rest.push({
      id: catId,
      nameEn: disp.nameEn,
      nameAr: disp.nameAr,
      emoji: disp.emoji,
      count,
    });
  }
  rest.sort((a, b) => b.count - a.count || a.nameEn.localeCompare(b.nameEn));

  return {
    totalCount: nationalTeamsCount + tournamentsCount + clubsCount,
    nationalTeamsCount,
    tournamentsCount,
    clubsCount,
    countries: [...countries, ...rest],
  };
}

export async function browseFootballLogos(params: {
  type?: FootballLogoFilterType;
  country?: string;
  q?: string;
  limit?: number;
  offset?: number;
}): Promise<{
  items: FootballLogoItem[];
  total: number;
  hasMore: boolean;
}> {
  const type = params.type || 'all';
  const country = String(params.country || '').trim().toLowerCase();
  const q = String(params.q || '').trim();
  const limit = Math.max(1, Math.min(80, Number(params.limit) || 36));
  const offset = Math.max(0, Number(params.offset) || 0);

  const index = await getFootballLogosIndex();

  // Pre-warm the relevant HTML page so thumbnails are 256x256 crisp & hiresUrl is ready!
  if (country && country !== 'all') {
    await fetchAndCachePage(country);
  } else if (type === 'national-teams') {
    await fetchAndCachePage('national-teams');
  } else if (type === 'tournaments' && !q) {
    await fetchAndCachePage('tournaments');
  }

  // Build search tokens (Latin + Arabic + reverse Arabic->English terms)
  const qNorm = normalizeSearchStr(q);
  const expandedEnglishTerms =
    qNorm && hasArabicLetters(q) ? findEnglishTermsForArabicQuery(q) : [];
  const qTokens = qNorm ? qNorm.split(' ').filter((w) => w.length >= 2) : [];

  const scored: Array<{ entry: RawAcEntry; entryType: FootballLogoType; score: number }> = [];

  for (let i = 0; i < index.length; i++) {
    const entry = index[i];
    if (entry.categoryId === 'brands') continue;

    if (country && country !== 'all' && entry.categoryId !== country) {
      continue;
    }

    const entryType = classifyLogoEntry(entry);
    if (type === 'national-teams' && entryType !== 'national-team') continue;
    if (type === 'tournaments' && entryType !== 'tournament') continue;
    if (type === 'clubs' && entryType !== 'club') continue;

    let score = 0;
    if (qNorm) {
      const nameNorm = normalizeSearchStr(entry.name);
      const idNorm = normalizeSearchStr(entry.id);
      const nativeNorm = entry.native ? normalizeSearchStr(entry.native) : '';
      const altNorms = (entry.alt || []).map(normalizeSearchStr);
      const countryDisp = getCountryDisplay(entry.categoryId);
      const countryNorm = normalizeSearchStr(
        `${countryDisp.nameEn} ${countryDisp.nameAr}`
      );
      const nameAr = getArabicLabelForEntry(entry, entryType);
      const nameArNorm = nameAr ? normalizeSearchStr(nameAr) : '';

      const haystack = `${nameNorm} ${idNorm} ${nativeNorm} ${nameArNorm} ${altNorms.join(' ')} ${countryNorm}`;

      if (
        nameNorm === qNorm ||
        nativeNorm === qNorm ||
        nameArNorm === qNorm ||
        altNorms.includes(qNorm)
      ) {
        score = 1000;
      } else if (
        nameNorm.startsWith(qNorm) ||
        nativeNorm.startsWith(qNorm) ||
        nameArNorm.startsWith(qNorm)
      ) {
        score = 800;
      } else if (
        nameNorm.includes(qNorm) ||
        nativeNorm.includes(qNorm) ||
        nameArNorm.includes(qNorm) ||
        altNorms.some((a) => a.includes(qNorm))
      ) {
        score = 600;
      } else if (
        expandedEnglishTerms.some(
          (enTerm) =>
            nameNorm === enTerm ||
            nameNorm.includes(enTerm) ||
            idNorm.includes(normalizeSearchStr(enTerm)) ||
            countryNorm.includes(normalizeSearchStr(enTerm))
        )
      ) {
        score = 550;
      } else if (qTokens.length > 0 && qTokens.every((t) => haystack.includes(t))) {
        score = 350;
      } else {
        continue;
      }

      // Slight boost for major/popular entries (earlier in ac-v3.json) & exact country match
      score += Math.max(0, 100 - Math.floor(i / 50));
      if (CURATED_COUNTRY_MAP.has(entry.categoryId)) score += 20;
    } else {
      // No search query: prioritize major items and curated football nations
      score = 10000 - i;
      if (CURATED_COUNTRY_MAP.has(entry.categoryId)) score += 2000;
      if (entry.categoryId === 'tournaments') score += 2500;
      if (entryType === 'tournament' && entry.categoryId !== 'tournaments') score += 500;
    }

    scored.push({ entry, entryType, score });
  }

  if (qNorm || !country) {
    scored.sort((a, b) => b.score - a.score);
  }

  const total = scored.length;
  const pageSlice = scored.slice(offset, offset + limit);

  const items: FootballLogoItem[] = pageSlice.map(({ entry, entryType }) => {
    const cached = getCachedCard(entry.categoryId, entry.id);
    const countryDisp = getCountryDisplay(entry.categoryId);
    const nameAr = getArabicLabelForEntry(entry, entryType);
    const hires =
      cached?.hires512Url || cached?.hires700Url || cached?.thumb256Url || undefined;
    const circularFlagUrl =
      entryType === 'national-team'
        ? resolveNationalFlagForLogoEntry(
            entry.categoryId,
            entry.id,
            entry.name,
            nameAr
          ) || undefined
        : undefined;
    return {
      id: entry.id,
      name: entry.name,
      nameAr,
      categoryId: entry.categoryId,
      countryNameEn: countryDisp.nameEn,
      countryNameAr: countryDisp.nameAr,
      emoji: countryDisp.emoji,
      type: entryType,
      thumbUrl: circularFlagUrl || cached?.thumb256Url || buildThumb64Url(entry),
      hiresUrl:
        circularFlagUrl ||
        cached?.hires700Url ||
        cached?.hires512Url ||
        cached?.hires1500Url ||
        hires,
      circularFlagUrl,
      pageUrl: cached
        ? `${SITE_BASE}${cached.pagePath}`
        : `${SITE_BASE}/${entry.categoryId}/${entry.id}/`,
    };
  });

  // If user searched for a club and football-logos.cc had few hits, supplement with 512x512 transparent PNGs from TheSportsDB
  if (
    q &&
    offset === 0 &&
    (type === 'all' || type === 'clubs') &&
    items.length < 6
  ) {
    const queryTerms = hasArabicLetters(q)
      ? [
          ...findEnglishTermsForArabicQuery(q),
          lookupExactArabicSports(q, 'team') || '',
        ].filter(Boolean)
      : [q];
    const searchTerm = queryTerms[0] || q;
    const extraClubs = await searchTheSportsDbClubsPng(searchTerm);
    const existingNames = new Set(items.map((x) => normalizeSearchStr(x.name)));
    for (const club of extraClubs) {
      if (existingNames.has(normalizeSearchStr(club.name))) continue;
      items.push(club);
      existingNames.add(normalizeSearchStr(club.name));
      if (items.length >= limit) break;
    }
  }

  return {
    items,
    total: Math.max(total, items.length),
    hasMore: offset + items.length < total,
  };
}

const THESPORTSDB_API_BASE = 'https://www.thesportsdb.com/api/v1/json/123';
const TSDB_TTL_MS = 24 * 60 * 60 * 1000;
const tsdbBadgeCache = new Map<string, { fetchedAt: number; url: string | null }>();
const tsdbInFlight = new Map<string, Promise<string | null>>();

function extractSlugFromGoalApiLogo(url?: string): string | null {
  if (!url) return null;
  const m = String(url).match(/\/badges\/(?:logo_leagues\/)?\d+_([a-z0-9-]+)\.(?:png|jpe?g|webp)/i);
  return m ? m[1].toLowerCase() : null;
}

function stripSquadSuffixes(raw: string): string[] {
  const s = String(raw || '').trim();
  if (!s) return [];
  const out = [s];
  const stripped = s
    .replace(/[\s-]+(?:u\d{2}|b|c|ii|iii|iv|w|women|womens|femenino|feminin|feminines|fem|reserves?|youth|castilla|atlético b|b team)$/i, '')
    .trim();
  if (stripped && stripped.toLowerCase() !== s.toLowerCase() && stripped.length >= 3) {
    out.push(stripped);
  }
  return out;
}

function expandTeamAbbreviations(raw: string): string {
  return String(raw || '')
    .replace(/\bAth\.?\s+/gi, 'Athletic ')
    .replace(/\bAtl\.?\s+/gi, 'Atletico ')
    .replace(/\bInd\.?\s+/gi, 'Independiente ')
    .replace(/\bSp\.?\s+/gi, 'Sportivo ')
    .replace(/\bDep\.?\s+/gi, 'Deportivo ')
    .replace(/\bEst\.?\s+/gi, 'Estudiantes ')
    .replace(/\bUtd\b/gi, 'United')
    .replace(/\bWed\b/gi, 'Wednesday')
    .replace(/\bMan\s+/gi, 'Manchester ')
    .replace(/\bNottm\s+/gi, 'Nottingham ')
    .replace(/\bSt\.?\s+/gi, 'Saint ')
    .replace(/\bS\.?\s+Wanderers\b/gi, 'Santiago Wanderers')
    .replace(/\bA\.?\s+Italiano\b/gi, 'Audax Italiano')
    .replace(/\bGimnastic\b/gi, 'Gimnastic Tarragona')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanLookupName(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(
      /\b(fc|cf|sc|ac|afc|cd|ud|sd|ca|cs|fk|sk|bk|nk|club|football club|deportivo|sportivo|sporting)\b/g,
      ' '
    )
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

async function searchTheSportsDbClubsPng(query: string): Promise<FootballLogoItem[]> {
  const cleanQ = String(query || '').trim();
  if (cleanQ.length < 2) return [];
  try {
    const res = await fetch(
      `${THESPORTSDB_API_BASE}/searchteams.php?t=${encodeURIComponent(cleanQ)}`,
      {
        headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' },
        signal: AbortSignal.timeout(5500),
      }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      teams?: Array<{
        idTeam?: string;
        strTeam?: string;
        strTeamAlternate?: string;
        strSport?: string;
        strCountry?: string;
        strBadge?: string;
      }> | null;
    };
    if (!Array.isArray(data.teams)) return [];
    const out: FootballLogoItem[] = [];
    for (const t of data.teams) {
      if (!t || t.strSport !== 'Soccer') continue;
      const badge = String(t.strBadge || '').trim();
      if (!badge || !badge.toLowerCase().endsWith('.png')) continue;
      const countryEn = String(t.strCountry || 'World').trim();
      const countrySlug = countryEn.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const disp = getCountryDisplay(countrySlug);
      out.push({
        id: `tsdb-${t.idTeam || normalizeSearchStr(t.strTeam || '')}`,
        name: String(t.strTeam || '').trim(),
        nameAr: lookupExactArabicSports(String(t.strTeam || ''), 'team') || undefined,
        categoryId: countrySlug || 'world',
        countryNameEn: countryEn,
        countryNameAr: disp.nameAr,
        emoji: disp.emoji,
        type: 'club',
        thumbUrl: badge,
        hiresUrl: badge,
        pageUrl: badge,
      });
      if (out.length >= 10) break;
    }
    return out;
  } catch {
    return [];
  }
}

const INTL_CATEGORY_SLUGS = new Set([
  '',
  'intl',
  'international',
  'world',
  'worldcup',
  'world-cup',
  'europe',
  'eurocups',
  'africa',
  'asia',
  'south-america',
  'north-america',
  'n-c-america',
  'central-america',
  'oceania',
  'arab',
  'global',
  'tournaments',
]);

const COUNTRY_SLUG_CANONICAL: Record<string, string> = {
  'korea-republic': 'south-korea',
  'republic-of-korea': 'south-korea',
  'korea-south': 'south-korea',
  'korea-dpr': 'north-korea',
  'china-pr': 'china',
  'chinese-taipei': 'taiwan',
  'united-arab-emirates': 'uae',
  'united-states': 'usa',
  'united-states-of-america': 'usa',
  czechia: 'czech-republic',
  'ivory-coast': 'cote-d-ivoire',
  'cote-divoire': 'cote-d-ivoire',
  turkiye: 'turkey',
  'congo-dr': 'dr-congo',
  'democratic-republic-of-congo': 'dr-congo',
  'democratic-republic-of-the-congo': 'dr-congo',
  'republic-of-ireland': 'ireland',
  'fyr-macedonia': 'north-macedonia',
  'russian-federation': 'russia',
  'ir-iran': 'iran',
  'cabo-verde': 'cape-verde',
  'bosnia-herzegovina': 'bosnia-and-herzegovina',
  'trinidad-tobago': 'trinidad-and-tobago',
  'antigua-barbuda': 'antigua-and-barbuda',
  'sao-tome-and-principe': 'sao-tome-and-principe',
  'united-kingdom': 'england',
};

const CROSS_BORDER_LEAGUE_COUNTRIES: Record<string, string[]> = {
  england: ['england', 'wales'],
  france: ['france', 'monaco'],
  usa: ['usa', 'canada'],
  australia: ['australia', 'new-zealand'],
  spain: ['spain', 'andorra'],
  switzerland: ['switzerland', 'liechtenstein'],
  italy: ['italy', 'san-marino'],
  singapore: ['singapore', 'brunei', 'japan'],
};

function normalizeCountryToCategorySlug(country?: string): string {
  const raw = String(country || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!raw) return '';
  return COUNTRY_SLUG_CANONICAL[raw] || raw;
}

function isSpecificCountrySlug(slug: string): boolean {
  return Boolean(slug && !INTL_CATEGORY_SLUGS.has(slug));
}

function getAllowedCategorySlugs(countrySlug: string): Set<string> {
  const extras = CROSS_BORDER_LEAGUE_COUNTRIES[countrySlug];
  return new Set(extras ? extras : [countrySlug]);
}

function isWomenOrYouthTeamName(name: string): boolean {
  return /\b(women'?s?|ladies|femenin[oa]|féminine|femminile|frauen|dames|vrouwen|w\b|u-?\d{2}|under-?\d{2}|youth|reserves?)\b/i.test(
    name
  );
}

async function lookupTheSportsDbClubBadgePng(
  candidateNames: string[],
  countryHintEn?: string
): Promise<string | null> {
  const queries = Array.from(
    new Set(
      candidateNames
        .map((n) => String(n || '').replace(/-/g, ' ').trim())
        .filter((n) => n.length >= 3 && !hasArabicLetters(n))
    )
  ).slice(0, 2);
  if (queries.length === 0) return null;

  const countrySlug = normalizeCountryToCategorySlug(countryHintEn);
  const specificCountry = isSpecificCountrySlug(countrySlug);
  const allowedCountries = specificCountry ? getAllowedCategorySlugs(countrySlug) : null;

  const cacheKey = `${queries[0].toLowerCase()}|${countrySlug}`;
  const cached = tsdbBadgeCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < TSDB_TTL_MS) {
    return cached.url;
  }
  const existingFlight = tsdbInFlight.get(cacheKey);
  if (existingFlight) return existingFlight;

  const task = (async (): Promise<string | null> => {
    for (const q of queries) {
      const qIsWomenOrYouth = isWomenOrYouthTeamName(q);
      try {
        const res = await fetch(
          `${THESPORTSDB_API_BASE}/searchteams.php?t=${encodeURIComponent(q)}`,
          {
            headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' },
            signal: AbortSignal.timeout(4500),
          }
        );
        if (!res.ok) continue;
        const data = (await res.json()) as {
          teams?: Array<{
            strTeam?: string;
            strTeamAlternate?: string;
            strSport?: string;
            strCountry?: string;
            strBadge?: string;
          }> | null;
        };
        if (!Array.isArray(data.teams)) continue;

        const qClean = cleanLookupName(q);
        const qTokens = qClean.split(' ').filter((w) => w.length >= 2);
        if (!qClean || qClean.length < 3) continue;

        let bestUrl: string | null = null;
        let bestScore = 0;

        for (const t of data.teams) {
          if (!t || t.strSport !== 'Soccer') continue;
          const badge = String(t.strBadge || '').trim();
          if (!badge || !badge.toLowerCase().endsWith('.png')) continue;

          const teamStr = String(t.strTeam || '').trim();
          // Reject women/youth/national-team results when looking up a senior men's club
          if (!qIsWomenOrYouth && isWomenOrYouthTeamName(teamStr)) continue;
          if (specificCountry && /\bnational\b/i.test(teamStr)) continue;

          // Strict country verification whenever we know the league's country
          const teamCountrySlug = normalizeCountryToCategorySlug(t.strCountry || '');
          if (allowedCountries) {
            if (!teamCountrySlug || !allowedCountries.has(teamCountrySlug)) {
              continue;
            }
          }

          const names = [
            teamStr,
            ...String(t.strTeamAlternate || '')
              .split(',')
              .map((x) => x.trim()),
          ].filter(Boolean);

          let nameScore = 0;
          for (const nm of names) {
            const nmClean = cleanLookupName(nm);
            if (!nmClean || nmClean.length < 3) continue;
            if (nmClean === qClean) {
              nameScore = Math.max(nameScore, 100);
            } else {
              const nmTokens = nmClean.split(' ').filter((w) => w.length >= 2);
              const qSet = new Set(qTokens);
              const nmSet = new Set(nmTokens);
              const shared = qTokens.filter((tk) => nmSet.has(tk)).length;
              const union = new Set([...qSet, ...nmSet]).size;
              const jaccard = union > 0 ? shared / union : 0;
              // Require either all tokens of the shorter name to be whole-word matches with high overlap
              if (
                jaccard >= 0.72 ||
                (qTokens.length >= 2 &&
                  qTokens.every((tk) => nmSet.has(tk)) &&
                  nmTokens.length <= qTokens.length + 1)
              ) {
                nameScore = Math.max(nameScore, Math.round(70 + jaccard * 25));
              }
            }
          }
          if (nameScore < 85) continue;

          if (allowedCountries && allowedCountries.has(teamCountrySlug)) {
            nameScore += 20;
          }

          if (nameScore > bestScore) {
            bestScore = nameScore;
            bestUrl = badge;
          }
        }

        if (bestUrl) {
          tsdbBadgeCache.set(cacheKey, { fetchedAt: Date.now(), url: bestUrl });
          return bestUrl;
        }
      } catch {
        // try next query variant
      }
    }
    tsdbBadgeCache.set(cacheKey, { fetchedAt: Date.now(), url: null });
    return null;
  })();

  tsdbInFlight.set(cacheKey, task);
  try {
    return await task;
  } finally {
    tsdbInFlight.delete(cacheKey);
  }
}

let lookupMapsCache: {
  fetchedAt: number;
  byExactName: Map<string, RawAcEntry[]>;
  bySlug: Map<string, RawAcEntry[]>;
  byId: Map<string, RawAcEntry[]>;
} | null = null;

async function getLookupMaps() {
  const index = await getFootballLogosIndex();
  if (lookupMapsCache && Date.now() - lookupMapsCache.fetchedAt < INDEX_TTL_MS) {
    return lookupMapsCache;
  }

  const byExactName = new Map<string, RawAcEntry[]>();
  const bySlug = new Map<string, RawAcEntry[]>();
  const byId = new Map<string, RawAcEntry[]>();
  const add = (map: Map<string, RawAcEntry[]>, key: string, entry: RawAcEntry) => {
    if (!key) return;
    const arr = map.get(key);
    if (arr) arr.push(entry);
    else map.set(key, [entry]);
  };

  for (const entry of index) {
    if (entry.categoryId === 'brands') continue;
    const baseId = entry.id.split('--')[0].toLowerCase();
    add(byId, entry.id.toLowerCase(), entry);
    if (baseId !== entry.id.toLowerCase()) {
      add(byId, baseId, entry);
    }
    add(byExactName, baseId.replace(/-/g, ' '), entry);
    add(bySlug, cleanLookupName(baseId.replace(/-/g, ' ')), entry);

    add(byExactName, entry.name.toLowerCase().trim(), entry);
    add(bySlug, cleanLookupName(entry.name), entry);
    if (entry.alt) {
      for (const a of entry.alt) {
        add(byExactName, a.toLowerCase().trim(), entry);
        add(bySlug, cleanLookupName(a), entry);
      }
    }
    if (entry.id.endsWith('-national-team')) {
      const countryKey = entry.id.replace(/-national-team$/, '').replace(/-/g, ' ');
      add(byExactName, countryKey, entry);
      add(bySlug, countryKey, entry);
    }
  }

  lookupMapsCache = { fetchedAt: Date.now(), byExactName, bySlug, byId };
  return lookupMapsCache;
}

const resolvedHiresUrlCache = new Map<string, string>();

const COUNTRY_QUALIFIED_TOURNAMENTS: Record<
  string,
  { categoryId: string; id: string }
> = {
  'spain:primera division': { categoryId: 'spain', id: 'la-liga' },
  'brazil:serie a': { categoryId: 'brazil', id: 'brazilian-serie-a' },
  'brazil:brasileirao': { categoryId: 'brazil', id: 'brazilian-serie-a' },
  'egypt:premier league': { categoryId: 'egypt', id: 'egyptian-premier-league' },
  'russia:premier league': { categoryId: 'russia', id: 'russian-premier-league' },
  'austria:bundesliga': {
    categoryId: 'austria',
    id: 'austrian-football-bundesliga',
  },
  'scotland:premiership': { categoryId: 'scotland', id: 'scottish-premiership' },
  'denmark:superliga': { categoryId: 'denmark', id: 'danish-super-liga' },
};

const TOURNAMENT_EXACT_ALIASES: Record<
  string,
  { categoryId: string; id: string }
> = {
  // UEFA & European Club Competitions
  'uefa champions league': {
    categoryId: 'tournaments',
    id: 'uefa-champions-league',
  },
  'champions league': {
    categoryId: 'tournaments',
    id: 'uefa-champions-league',
  },
  'دوري ابطال اوروبا': {
    categoryId: 'tournaments',
    id: 'uefa-champions-league',
  },
  'uefa europa league': { categoryId: 'tournaments', id: 'uefa-europa-league' },
  'europa league': { categoryId: 'tournaments', id: 'uefa-europa-league' },
  'الدوري الاوروبي': { categoryId: 'tournaments', id: 'uefa-europa-league' },
  'uefa conference league': {
    categoryId: 'tournaments',
    id: 'uefa-conference-league',
  },
  'uefa europa conference league': {
    categoryId: 'tournaments',
    id: 'uefa-conference-league',
  },
  'conference league': {
    categoryId: 'tournaments',
    id: 'uefa-conference-league',
  },
  'دوري المؤتمر الاوروبي': {
    categoryId: 'tournaments',
    id: 'uefa-conference-league',
  },
  'uefa super cup': { categoryId: 'tournaments', id: 'uefa-super-cup' },
  'كاس السوبر الاوروبي': { categoryId: 'tournaments', id: 'uefa-super-cup' },
  'uefa nations league': {
    categoryId: 'tournaments',
    id: 'uefa-nations-league',
  },
  'nations league': { categoryId: 'tournaments', id: 'uefa-nations-league' },
  'دوري الامم الاوروبية': {
    categoryId: 'tournaments',
    id: 'uefa-nations-league',
  },
  'uefa euro': { categoryId: 'tournaments', id: 'uefa-euro-2024' },
  'uefa euro 2024': { categoryId: 'tournaments', id: 'uefa-euro-2024' },
  'uefa euro 2028': { categoryId: 'tournaments', id: 'uefa-euro-2028' },
  'euro championship': { categoryId: 'tournaments', id: 'uefa-euro-2024' },
  'كاس امم اوروبا': { categoryId: 'tournaments', id: 'uefa-euro-2024' },
  'uefa womens champions league': {
    categoryId: 'tournaments',
    id: 'uefa-womens-champions-league',
  },

  // Spain
  'la liga': { categoryId: 'spain', id: 'la-liga' },
  laliga: { categoryId: 'spain', id: 'la-liga' },
  'laliga ea sports': { categoryId: 'spain', id: 'la-liga' },
  'la liga ea sports': { categoryId: 'spain', id: 'la-liga' },
  'spanish la liga': { categoryId: 'spain', id: 'la-liga' },
  'الدوري الاسباني': { categoryId: 'spain', id: 'la-liga' },
  الليغا: { categoryId: 'spain', id: 'la-liga' },
  'la liga 2': { categoryId: 'spain', id: 'la-liga-2' },
  'laliga 2': { categoryId: 'spain', id: 'la-liga-2' },
  'laliga hypermotion': { categoryId: 'spain', id: 'la-liga-2' },
  'segunda division': { categoryId: 'spain', id: 'la-liga-2' },
  'copa del rey': { categoryId: 'spain', id: 'copa-del-rey' },
  'كاس ملك اسبانيا': { categoryId: 'spain', id: 'copa-del-rey' },
  'supercopa de espana': { categoryId: 'spain', id: 'supercopa-de-espana' },
  'spanish super cup': { categoryId: 'spain', id: 'supercopa-de-espana' },
  supercopa: { categoryId: 'spain', id: 'supercopa-de-espana' },
  'كاس السوبر الاسباني': { categoryId: 'spain', id: 'supercopa-de-espana' },

  // England
  'premier league': { categoryId: 'england', id: 'english-premier-league' },
  'english premier league': {
    categoryId: 'england',
    id: 'english-premier-league',
  },
  epl: { categoryId: 'england', id: 'english-premier-league' },
  'الدوري الانجليزي': { categoryId: 'england', id: 'english-premier-league' },
  'الدوري الانجليزي الممتاز': {
    categoryId: 'england',
    id: 'english-premier-league',
  },
  'fa cup': { categoryId: 'england', id: 'emirates-fa-cup' },
  'emirates fa cup': { categoryId: 'england', id: 'emirates-fa-cup' },
  'كاس الاتحاد الانجليزي': { categoryId: 'england', id: 'emirates-fa-cup' },
  'efl cup': { categoryId: 'england', id: 'efl-cup' },
  'carabao cup': { categoryId: 'england', id: 'efl-cup' },
  'efl carabao cup': { categoryId: 'england', id: 'efl-cup' },
  'league cup': { categoryId: 'england', id: 'efl-cup' },
  'كاس الرابطة الانجليزية': { categoryId: 'england', id: 'efl-cup' },
  championship: { categoryId: 'england', id: 'efl-championship' },
  'efl championship': { categoryId: 'england', id: 'efl-championship' },
  'community shield': { categoryId: 'england', id: 'fa-community-shield' },
  'fa community shield': { categoryId: 'england', id: 'fa-community-shield' },

  // Italy
  'serie a': { categoryId: 'italy', id: 'serie-a' },
  'italian serie a': { categoryId: 'italy', id: 'serie-a' },
  'serie a tim': { categoryId: 'italy', id: 'serie-a' },
  'serie a enilive': { categoryId: 'italy', id: 'serie-a' },
  'الدوري الايطالي': { categoryId: 'italy', id: 'serie-a' },
  'coppa italia': { categoryId: 'italy', id: 'coppa-italia' },
  'كاس ايطاليا': { categoryId: 'italy', id: 'coppa-italia' },

  // Germany
  bundesliga: { categoryId: 'germany', id: 'bundesliga' },
  'german bundesliga': { categoryId: 'germany', id: 'bundesliga' },
  'الدوري الالماني': { categoryId: 'germany', id: 'bundesliga' },
  '2 bundesliga': { categoryId: 'germany', id: '2-bundesliga' },
  'dfb pokal': { categoryId: 'germany', id: 'dfb-pokal' },
  'كاس المانيا': { categoryId: 'germany', id: 'dfb-pokal' },

  // France
  'ligue 1': { categoryId: 'france', id: 'ligue-1' },
  'french ligue 1': { categoryId: 'france', id: 'ligue-1' },
  'ligue 1 uber eats': { categoryId: 'france', id: 'ligue-1' },
  'ligue 1 mcdonalds': { categoryId: 'france', id: 'ligue-1' },
  'الدوري الفرنسي': { categoryId: 'france', id: 'ligue-1' },
  'trophee des champions': {
    categoryId: 'france',
    id: 'trophee-des-champions',
  },

  // Arab, African & Asian Competitions
  'botola pro': { categoryId: 'morocco', id: 'botola-pro' },
  'botola pro 1': { categoryId: 'morocco', id: 'botola-pro' },
  'botola pro inwi': { categoryId: 'morocco', id: 'botola-pro' },
  botola: { categoryId: 'morocco', id: 'botola-pro' },
  'البطولة المغربية': { categoryId: 'morocco', id: 'botola-pro' },
  'البطولة الاحترافية': { categoryId: 'morocco', id: 'botola-pro' },
  'الدوري المغربي': { categoryId: 'morocco', id: 'botola-pro' },
  'saudi pro league': {
    categoryId: 'saudi-arabia',
    id: 'saudi-professional-league',
  },
  'saudi professional league': {
    categoryId: 'saudi-arabia',
    id: 'saudi-professional-league',
  },
  'roshn saudi league': {
    categoryId: 'saudi-arabia',
    id: 'saudi-professional-league',
  },
  'دوري روشن السعودي': {
    categoryId: 'saudi-arabia',
    id: 'saudi-professional-league',
  },
  'الدوري السعودي': {
    categoryId: 'saudi-arabia',
    id: 'saudi-professional-league',
  },
  'egyptian premier league': {
    categoryId: 'egypt',
    id: 'egyptian-premier-league',
  },
  'الدوري المصري': { categoryId: 'egypt', id: 'egyptian-premier-league' },
  'qatar stars league': { categoryId: 'qatar', id: 'qatar-stars-league' },
  'دوري نجوم قطر': { categoryId: 'qatar', id: 'qatar-stars-league' },
  'uae pro league': { categoryId: 'uae', id: 'uae-pro-league' },
  'adnoc pro league': { categoryId: 'uae', id: 'uae-pro-league' },
  'الدوري الاماراتي': { categoryId: 'uae', id: 'uae-pro-league' },
  'caf champions league': {
    categoryId: 'tournaments',
    id: 'caf-champions-league',
  },
  'دوري ابطال افريقيا': {
    categoryId: 'tournaments',
    id: 'caf-champions-league',
  },
  'africa cup of nations': {
    categoryId: 'tournaments',
    id: 'africa-cup-of-nations-2025',
  },
  'africa cup of nations 2025': {
    categoryId: 'tournaments',
    id: 'africa-cup-of-nations-2025',
  },
  afcon: { categoryId: 'tournaments', id: 'africa-cup-of-nations-2025' },
  'كاس امم افريقيا': {
    categoryId: 'tournaments',
    id: 'africa-cup-of-nations-2025',
  },
  'كاس الامم الافريقية': {
    categoryId: 'tournaments',
    id: 'africa-cup-of-nations-2025',
  },
  'afc champions league': {
    categoryId: 'tournaments',
    id: 'afc-champions-league-elite',
  },
  'afc champions league elite': {
    categoryId: 'tournaments',
    id: 'afc-champions-league-elite',
  },
  'دوري ابطال اسيا': {
    categoryId: 'tournaments',
    id: 'afc-champions-league-elite',
  },
  'afc champions league two': {
    categoryId: 'tournaments',
    id: 'afc-champions-league-two',
  },
  'afc asian cup': { categoryId: 'tournaments', id: 'afc-asian-cup' },
  'asian cup': { categoryId: 'tournaments', id: 'afc-asian-cup' },
  'كاس اسيا': { categoryId: 'tournaments', id: 'afc-asian-cup' },
  'arabian gulf cup': { categoryId: 'tournaments', id: 'arabian-gulf-cup' },
  'كاس الخليج': { categoryId: 'tournaments', id: 'arabian-gulf-cup' },

  // World & Americas & Other Major Leagues
  'fifa world cup': { categoryId: 'tournaments', id: 'fifa-world-cup-2026' },
  'fifa world cup 2026': {
    categoryId: 'tournaments',
    id: 'fifa-world-cup-2026',
  },
  'world cup': { categoryId: 'tournaments', id: 'fifa-world-cup-2026' },
  'كاس العالم': { categoryId: 'tournaments', id: 'fifa-world-cup-2026' },
  'fifa club world cup': {
    categoryId: 'tournaments',
    id: 'fifa-club-world-cup',
  },
  'club world cup': { categoryId: 'tournaments', id: 'fifa-club-world-cup' },
  'كاس العالم للاندية': {
    categoryId: 'tournaments',
    id: 'fifa-club-world-cup',
  },
  'fifa intercontinental cup': {
    categoryId: 'tournaments',
    id: 'fifa-intercontinental-cup',
  },
  'copa libertadores': {
    categoryId: 'tournaments',
    id: 'conmebol-libertadores',
  },
  'conmebol libertadores': {
    categoryId: 'tournaments',
    id: 'conmebol-libertadores',
  },
  'كوبا ليبرتادوريس': {
    categoryId: 'tournaments',
    id: 'conmebol-libertadores',
  },
  'copa sudamericana': {
    categoryId: 'tournaments',
    id: 'conmebol-copa-sudamericana',
  },
  'conmebol sudamericana': {
    categoryId: 'tournaments',
    id: 'conmebol-copa-sudamericana',
  },
  'copa america': {
    categoryId: 'tournaments',
    id: 'conmebol-copa-america-2024',
  },
  'conmebol copa america': {
    categoryId: 'tournaments',
    id: 'conmebol-copa-america-2024',
  },
  'كوبا امريكا': {
    categoryId: 'tournaments',
    id: 'conmebol-copa-america-2024',
  },
  'primeira liga': { categoryId: 'portugal', id: 'primeira-liga' },
  'liga portugal': { categoryId: 'portugal', id: 'primeira-liga' },
  'liga portugal betclic': { categoryId: 'portugal', id: 'primeira-liga' },
  'الدوري البرتغالي': { categoryId: 'portugal', id: 'primeira-liga' },
  eredivisie: { categoryId: 'netherlands', id: 'eredivisie' },
  'الدوري الهولندي': { categoryId: 'netherlands', id: 'eredivisie' },
  'super lig': { categoryId: 'turkey', id: 'super-lig' },
  'turkish super lig': { categoryId: 'turkey', id: 'super-lig' },
  'trendyol super lig': { categoryId: 'turkey', id: 'super-lig' },
  'الدوري التركي': { categoryId: 'turkey', id: 'super-lig' },
  'belgian pro league': { categoryId: 'belgium', id: 'belgian-pro-league' },
  'jupiler pro league': { categoryId: 'belgium', id: 'belgian-pro-league' },
  'first division a': { categoryId: 'belgium', id: 'belgian-pro-league' },
  'الدوري البلجيكي': { categoryId: 'belgium', id: 'belgian-pro-league' },
  'scottish premiership': { categoryId: 'scotland', id: 'scottish-premiership' },
  'brazilian serie a': { categoryId: 'brazil', id: 'brazilian-serie-a' },
  brasileirao: { categoryId: 'brazil', id: 'brazilian-serie-a' },
  'الدوري البرازيلي': { categoryId: 'brazil', id: 'brazilian-serie-a' },
  'russian premier league': { categoryId: 'russia', id: 'russian-premier-league' },
  'austrian bundesliga': {
    categoryId: 'austria',
    id: 'austrian-football-bundesliga',
  },
  'danish superliga': { categoryId: 'denmark', id: 'danish-super-liga' },
  'concacaf champions cup': {
    categoryId: 'tournaments',
    id: 'concacaf-champions-cup',
  },
  'concacaf nations league': {
    categoryId: 'tournaments',
    id: 'concacaf-nations-league',
  },
  'concacaf gold cup': { categoryId: 'tournaments', id: 'concacaf-gold-cup' },
  'leagues cup': { categoryId: 'tournaments', id: 'leagues-cup' },
};

const NORMALIZED_COUNTRY_TOURNAMENTS = new Map<
  string,
  { categoryId: string; id: string }
>(
  Object.entries(COUNTRY_QUALIFIED_TOURNAMENTS).map(([k, v]) => {
    const colonIdx = k.indexOf(':');
    if (colonIdx === -1) return [normalizeSearchStr(k), v];
    const countryPart = k.slice(0, colonIdx).trim().toLowerCase();
    const namePart = normalizeSearchStr(k.slice(colonIdx + 1));
    return [`${countryPart}:${namePart}`, v];
  })
);

const NORMALIZED_TOURNAMENT_ALIASES = new Map<
  string,
  { categoryId: string; id: string }
>(
  Object.entries(TOURNAMENT_EXACT_ALIASES).map(([k, v]) => [
    normalizeSearchStr(k),
    v,
  ])
);

const COUNTRY_QUALIFIED_CLUBS: Record<string, { categoryId: string; id: string }> = {
  // Morocco (Botola Pro)
  'morocco:maghreb fez': { categoryId: 'morocco', id: 'maghreb-of-fez' },
  'morocco:maghreb de fes': { categoryId: 'morocco', id: 'maghreb-of-fez' },
  'morocco:mas fez': { categoryId: 'morocco', id: 'maghreb-of-fez' },
  'morocco:mas de fes': { categoryId: 'morocco', id: 'maghreb-of-fez' },
  'morocco:far rabat': { categoryId: 'morocco', id: 'as-far' },
  'morocco:as far rabat': { categoryId: 'morocco', id: 'as-far' },
  'morocco:berkane': { categoryId: 'morocco', id: 'rs-berkane' },
  'morocco:rsb berkane': { categoryId: 'morocco', id: 'rs-berkane' },
  'morocco:renaissance berkane': { categoryId: 'morocco', id: 'rs-berkane' },
  'morocco:kawkab marrakech': { categoryId: 'morocco', id: 'kac-marrakech' },
  'morocco:difaa el jadidi': { categoryId: 'morocco', id: 'dh-jadida' },
  'morocco:difaa el jadida': { categoryId: 'morocco', id: 'dh-jadida' },
  'morocco:difaa hassani el jadidi': { categoryId: 'morocco', id: 'dh-jadida' },
  'morocco:renaissance zemamra': { categoryId: 'morocco', id: 'rca-zemamra' },
  'morocco:amal tiznit': { categoryId: 'morocco', id: 'us-amal-tiznit' },
  'morocco:olympic safi': { categoryId: 'morocco', id: 'olympic-club-safi' },
  'morocco:oc safi': { categoryId: 'morocco', id: 'olympic-club-safi' },
  'morocco:union touarga': { categoryId: 'morocco', id: 'uts-rabat' },
  'morocco:raja casablanca': { categoryId: 'morocco', id: 'raja-ca' },
  'morocco:wydad casablanca': { categoryId: 'morocco', id: 'wydad-ac' },
  'morocco:fus rabat': { categoryId: 'morocco', id: 'fus-rabat' },
  'morocco:hassania agadir': { categoryId: 'morocco', id: 'hassania-agadir' },
  'morocco:ir tanger': { categoryId: 'morocco', id: 'ir-tanger' },
  'morocco:moghreb tetouan': { categoryId: 'morocco', id: 'moghreb-tetouan' },
  'morocco:cod meknes': { categoryId: 'morocco', id: 'cod-meknes' },

  // Egypt (Egyptian Premier League)
  'egypt:al ittihad': { categoryId: 'egypt', id: 'al-ittihad-alexandria' },
  'egypt:al ittihad alexandria': { categoryId: 'egypt', id: 'al-ittihad-alexandria' },
  'egypt:ittihad alexandria': { categoryId: 'egypt', id: 'al-ittihad-alexandria' },
  'egypt:arab contractors': { categoryId: 'egypt', id: 'al-mokawloon-al-arab' },
  'egypt:al mokawloon': { categoryId: 'egypt', id: 'al-mokawloon-al-arab' },
  'egypt:el gaish': { categoryId: 'egypt', id: 'talaea-el-gaish' },
  'egypt:el geish': { categoryId: 'egypt', id: 'talaea-el-gaish' },
  'egypt:talaea el gaish': { categoryId: 'egypt', id: 'talaea-el-gaish' },
  'egypt:ghazl el mahallah': { categoryId: 'egypt', id: 'ghazl-el-mahalla' },
  'egypt:ghazl el mehalla': { categoryId: 'egypt', id: 'ghazl-el-mahalla' },
  'egypt:national bank egypt': { categoryId: 'egypt', id: 'national-bank' },
  'egypt:national bank of egypt': { categoryId: 'egypt', id: 'national-bank' },
  'egypt:al qanah': { categoryId: 'egypt', id: 'el-qanah' },
  'egypt:el qanah': { categoryId: 'egypt', id: 'el-qanah' },
  'egypt:modern sport': { categoryId: 'egypt', id: 'modern-sport' },
  'egypt:future fc': { categoryId: 'egypt', id: 'modern-sport' },

  // Algeria (Ligue 1)
  'algeria:kabylie': { categoryId: 'algeria', id: 'js-kabylie' },
  'algeria:js kabylie': { categoryId: 'algeria', id: 'js-kabylie' },
  'algeria:oran': { categoryId: 'algeria', id: 'mc-oran' },
  'algeria:mc oran': { categoryId: 'algeria', id: 'mc-oran' },
  'algeria:constantine': { categoryId: 'algeria', id: 'cs-constantine' },
  'algeria:cs constantine': { categoryId: 'algeria', id: 'cs-constantine' },
  'algeria:khenchela': { categoryId: 'algeria', id: 'usm-khenchela' },
  'algeria:usm khenchela': { categoryId: 'algeria', id: 'usm-khenchela' },
  'algeria:saoura': { categoryId: 'algeria', id: 'js-saoura' },
  'algeria:js saoura': { categoryId: 'algeria', id: 'js-saoura' },
  'algeria:temouchent': { categoryId: 'algeria', id: 'cr-temouchent' },
  'algeria:cr temouchent': { categoryId: 'algeria', id: 'cr-temouchent' },
  'algeria:ben aknoun': { categoryId: 'algeria', id: 'es-ben-aknoun' },
  'algeria:es ben aknoun': { categoryId: 'algeria', id: 'es-ben-aknoun' },
  'algeria:rouisset': { categoryId: 'algeria', id: 'mb-rouissat' },
  'algeria:mb rouisset': { categoryId: 'algeria', id: 'mb-rouissat' },
  'algeria:mb rouissat': { categoryId: 'algeria', id: 'mb-rouissat' },
  'algeria:biskra': { categoryId: 'algeria', id: 'us-biskra' },
  'algeria:us biskra': { categoryId: 'algeria', id: 'us-biskra' },
  'algeria:el biar': { categoryId: 'algeria', id: 'js-el-biar' },
  'algeria:js el biar': { categoryId: 'algeria', id: 'js-el-biar' },
  'algeria:paradou': { categoryId: 'algeria', id: 'paradou-ac' },
  'algeria:el bayadh': { categoryId: 'algeria', id: 'mc-el-bayadh' },
  'algeria:mostaganem': { categoryId: 'algeria', id: 'es-mostaganem' },

  // Tunisia (Ligue 1)
  'tunisia:esperance tunis': { categoryId: 'tunisia', id: 'esperance' },
  'tunisia:esperance st': { categoryId: 'tunisia', id: 'esperance' },
  'tunisia:etoile sahel': { categoryId: 'tunisia', id: 'etoile-du-sahel' },
  'tunisia:etoile du sahel': { categoryId: 'tunisia', id: 'etoile-du-sahel' },
  'tunisia:monastir': { categoryId: 'tunisia', id: 'us-monastir' },
  'tunisia:sfaxien': { categoryId: 'tunisia', id: 'cs-sfaxien' },
  'tunisia:bizertin': { categoryId: 'tunisia', id: 'ca-bizertin' },
  'tunisia:ben guerdane': { categoryId: 'tunisia', id: 'ben-guerdane' },
  'tunisia:metlaoui': { categoryId: 'tunisia', id: 'etoile-metlaoui' },
  'tunisia:el omrane': { categoryId: 'tunisia', id: 'js-el-omrane' },
  'tunisia:soliman': { categoryId: 'tunisia', id: 'as-soliman' },
  'tunisia:gabes': { categoryId: 'tunisia', id: 'as-gabes' },
  'tunisia:tataouine': { categoryId: 'tunisia', id: 'us-tataouine' },

  // Saudi Arabia
  'saudi-arabia:al ahli': { categoryId: 'saudi-arabia', id: 'al-ahli' },
  'saudi-arabia:al ahli jeddah': { categoryId: 'saudi-arabia', id: 'al-ahli' },
  'saudi-arabia:al ittihad': { categoryId: 'saudi-arabia', id: 'al-ittihad' },
  'saudi-arabia:al ittihad jeddah': { categoryId: 'saudi-arabia', id: 'al-ittihad' },
  'saudi-arabia:al hilal': { categoryId: 'saudi-arabia', id: 'al-hilal' },
  'saudi-arabia:al nassr': { categoryId: 'saudi-arabia', id: 'al-nassr' },
  'saudi-arabia:al shabab': { categoryId: 'saudi-arabia', id: 'al-shabab' },
  'saudi-arabia:al qadisiya': { categoryId: 'saudi-arabia', id: 'al-qadsiah' },
  'saudi-arabia:al qadsiah': { categoryId: 'saudi-arabia', id: 'al-qadsiah' },
  'saudi-arabia:al okhdood': { categoryId: 'saudi-arabia', id: 'al-okhdood' },
  'saudi-arabia:al akhdoud': { categoryId: 'saudi-arabia', id: 'al-okhdood' },
  'saudi-arabia:al orobah': { categoryId: 'saudi-arabia', id: 'al-orobah' },
  'saudi-arabia:al taawon': { categoryId: 'saudi-arabia', id: 'al-taawoun' },
};

const NORMALIZED_COUNTRY_CLUBS = new Map<string, { categoryId: string; id: string }>(
  Object.entries(COUNTRY_QUALIFIED_CLUBS).map(([k, v]) => {
    const colonIdx = k.indexOf(':');
    const cPart = k.slice(0, colonIdx).trim().toLowerCase();
    const nPart = normalizeSearchStr(k.slice(colonIdx + 1));
    return [`${cPart}:${nPart}`, v];
  })
);

function findBestLeagueTargetSync(
  maps: {
    byExactName: Map<string, RawAcEntry[]>;
    bySlug: Map<string, RawAcEntry[]>;
  },
  nameEn?: string,
  nameAr?: string,
  countryHintEn?: string
): { categoryId: string; id: string; entry?: RawAcEntry } | null {
  const countrySlug = normalizeCountryToCategorySlug(countryHintEn);
  const specificCountry = isSpecificCountrySlug(countrySlug);
  const allowedCountries = specificCountry ? getAllowedCategorySlugs(countrySlug) : null;

  const isAliasAllowedForCountry = (target: { categoryId: string; id: string }): boolean => {
    if (!allowedCountries) return true;
    return target.categoryId === 'tournaments' || allowedCountries.has(target.categoryId);
  };

  const namesToTry = [nameEn, nameAr]
    .map((s) => String(s || '').trim())
    .filter(Boolean);

  for (const rawName of namesToTry) {
    const norm = normalizeSearchStr(rawName);
    if (!norm) continue;

    if (specificCountry) {
      const qualified = NORMALIZED_COUNTRY_TOURNAMENTS.get(`${countrySlug}:${norm}`);
      if (qualified) return qualified;
    }

    const directAlias = NORMALIZED_TOURNAMENT_ALIASES.get(norm);
    if (directAlias && isAliasAllowedForCountry(directAlias)) return directAlias;

    // Also try stripping sponsor / year suffixes (e.g. "UEFA Champions League 2025/26")
    const withoutYear = norm.replace(/\b20\d{2}(?:\s+\d{2,4})?\b/g, '').trim();
    if (withoutYear && withoutYear !== norm) {
      if (specificCountry) {
        const q2 = NORMALIZED_COUNTRY_TOURNAMENTS.get(`${countrySlug}:${withoutYear}`);
        if (q2) return q2;
      }
      const a2 = NORMALIZED_TOURNAMENT_ALIASES.get(withoutYear);
      if (a2 && isAliasAllowedForCountry(a2)) return a2;
    }
  }

  for (const rawName of namesToTry) {
    const lower = rawName.toLowerCase();
    const cleaned = cleanLookupName(rawName);
    const candidates =
      maps.byExactName.get(lower) || maps.bySlug.get(cleaned) || [];
    if (candidates.length === 0) continue;

    if (allowedCountries) {
      // Strictly require matching country for domestic competitions — never borrow another country's league badge
      const sameCountry = candidates.filter((c) => allowedCountries.has(c.categoryId));
      const picked =
        sameCountry.find((c) => classifyLogoEntry(c) === 'tournament') ||
        sameCountry[0];
      if (picked) {
        return { categoryId: picked.categoryId, id: picked.id, entry: picked };
      }
      continue;
    }

    const picked =
      candidates.find((c) => c.categoryId === 'tournaments') ||
      candidates.find((c) => classifyLogoEntry(c) === 'tournament');

    if (picked) {
      return { categoryId: picked.categoryId, id: picked.id, entry: picked };
    }
  }

  return null;
}

async function resolveTargetToHiresUrl(
  target: { categoryId: string; id: string; entry?: RawAcEntry },
  allowNetworkFetch = true
): Promise<string | null> {
  const cacheKey = `${target.categoryId}:${target.id}`;
  const isNtTarget =
    (target.entry && classifyLogoEntry(target.entry) === 'national-team') ||
    (target.categoryId !== 'tournaments' &&
      (target.id.endsWith('-national-team') ||
        target.id.includes('-womens-national-team') ||
        /-u(?:17|20|21|23)(?:$|--)/i.test(target.id)));
  if (isNtTarget) {
    const flagUrl = resolveNationalFlagForLogoEntry(
      target.categoryId,
      target.id,
      target.entry?.name,
      target.entry?.native
    );
    if (flagUrl) {
      resolvedHiresUrlCache.set(cacheKey, flagUrl);
      return flagUrl;
    }
  }
  const memo = resolvedHiresUrlCache.get(cacheKey);
  if (memo) return memo;

  const cachedCard = getCachedCard(target.categoryId, target.id);
  const cachedUrl =
    cachedCard?.hires700Url ||
    cachedCard?.hires512Url ||
    cachedCard?.hires1500Url ||
    cachedCard?.thumb256Url;
  if (cachedUrl) {
    resolvedHiresUrlCache.set(cacheKey, cachedUrl);
    return cachedUrl;
  }

  if (allowNetworkFetch) {
    try {
      const resolved = await resolveFootballLogoHires(target.categoryId, target.id);
      const url = resolved.hiresUrl || resolved.thumbUrl;
      if (url) {
        resolvedHiresUrlCache.set(cacheKey, url);
        return url;
      }
    } catch {
      // fall back below
    }
  }

  if (target.entry) {
    return buildThumb64Url(target.entry);
  }
  return null;
}

export async function findBestFootballLogoUrl(
  nameEn: string,
  kind: 'team' | 'league',
  countryHintEn?: string,
  nameAr?: string,
  existingLogoUrl?: string,
  leagueNameHintEn?: string
): Promise<string | null> {
  const raw = String(nameEn || nameAr || '').trim();
  if (!raw) return null;

  try {
    const maps = await getLookupMaps();
    if (kind === 'league') {
      const target = findBestLeagueTargetSync(maps, nameEn, nameAr, countryHintEn);
      if (!target) return null;
      return await resolveTargetToHiresUrl(target, true);
    }

    const target = findBestTeamTargetSync(
      maps,
      nameEn,
      nameAr,
      countryHintEn,
      existingLogoUrl,
      leagueNameHintEn
    );
    if (!target) return null;
    return await resolveTargetToHiresUrl(target, true);
  } catch {
    return null;
  }
}

function findBestTeamTargetSync(
  maps: {
    byExactName: Map<string, RawAcEntry[]>;
    bySlug: Map<string, RawAcEntry[]>;
    byId: Map<string, RawAcEntry[]>;
  },
  nameEn?: string,
  nameAr?: string,
  countryHintEn?: string,
  existingLogoUrl?: string,
  leagueNameHintEn?: string
): { categoryId: string; id: string; entry?: RawAcEntry } | null {
  const countrySlug = normalizeCountryToCategorySlug(countryHintEn);
  const specificCountry = isSpecificCountrySlug(countrySlug);
  const allowedCountries = specificCountry ? getAllowedCategorySlugs(countrySlug) : null;
  const disallowNationalTeams =
    specificCountry || isDomesticOrClubCompetition(countryHintEn, leagueNameHintEn);

  const goalApiSlug = extractSlugFromGoalApiLogo(existingLogoUrl);

  // 1. Check explicit country-qualified club aliases first (e.g. Morocco Botola, Egypt, Algeria, Tunisia, Saudi)
  if (specificCountry) {
    const aliasNames = [
      nameEn,
      goalApiSlug ? goalApiSlug.replace(/-/g, ' ') : undefined,
      nameEn ? expandTeamAbbreviations(nameEn) : undefined,
    ];
    for (const rawName of aliasNames) {
      if (!rawName) continue;
      for (const stripped of stripSquadSuffixes(rawName)) {
        const norm = normalizeSearchStr(stripped);
        if (!norm) continue;
        const direct = NORMALIZED_COUNTRY_CLUBS.get(`${countrySlug}:${norm}`);
        if (direct) return direct;
      }
    }
  }

  // 2. Build prioritized Latin candidate strings: GoalAPI full slug, expanded EN name, parent-club stripped forms.
  //    Only use exact Arabic->English lookup (NEVER substring matching!) when no Latin name exists.
  const rawCandidates: string[] = [];
  const pushUnique = (val?: string | null) => {
    const v = String(val || '').trim();
    if (v && !rawCandidates.includes(v)) rawCandidates.push(v);
  };

  if (goalApiSlug) {
    for (const s of stripSquadSuffixes(goalApiSlug)) {
      pushUnique(s);
      pushUnique(s.replace(/-/g, ' '));
    }
  }
  if (nameEn) {
    for (const s of stripSquadSuffixes(nameEn)) {
      pushUnique(s);
      pushUnique(expandTeamAbbreviations(s));
    }
  }
  if (rawCandidates.length === 0 && nameAr) {
    const exactEn = lookupExactEnglishForArabic(nameAr);
    if (exactEn) pushUnique(exactEn);
  }

  const filterEligible = (list: RawAcEntry[]): RawAcEntry[] =>
    list.filter((c) => {
      const kind = classifyLogoEntry(c);
      if (kind === 'tournament') return false;
      if (disallowNationalTeams && kind === 'national-team') return false;
      if (allowedCountries && !allowedCountries.has(c.categoryId)) return false;
      return true;
    });

  // Pass A: High-precision exact ID or exact name match
  for (const rawName of rawCandidates) {
    const lower = rawName.toLowerCase();
    const dashed = lower.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const idList = dashed.length >= 2 ? maps.byId.get(dashed) || [] : [];
    const exactList = maps.byExactName.get(lower) || [];
    const seen = new Set<string>();
    const combined: RawAcEntry[] = [];
    for (const item of [...idList, ...exactList]) {
      const k = `${item.categoryId}:${item.id}`;
      if (!seen.has(k)) {
        seen.add(k);
        combined.push(item);
      }
    }
    const eligible = filterEligible(combined);
    if (eligible.length === 0) continue;

    if (allowedCountries) {
      const exactPrimary =
        eligible.find((c) => c.categoryId === countrySlug) || eligible[0];
      return {
        categoryId: exactPrimary.categoryId,
        id: exactPrimary.id,
        entry: exactPrimary,
      };
    }

    // International / unknown country: accept if unique country, or prefer curated if exact full ID match
    const uniqueCountries = new Set(eligible.map((c) => c.categoryId));
    if (uniqueCountries.size === 1) {
      return {
        categoryId: eligible[0].categoryId,
        id: eligible[0].id,
        entry: eligible[0],
      };
    }
    const exactIdMatch = eligible.filter((c) => c.id.toLowerCase() === dashed);
    if (exactIdMatch.length === 1) {
      return {
        categoryId: exactIdMatch[0].categoryId,
        id: exactIdMatch[0].id,
        entry: exactIdMatch[0],
      };
    }
    // Ambiguous multi-country name without country hint (e.g. "Al Ahli" / "Al Ittihad" in intl comp): skip rather than guess wrong
  }

  // Pass B: Cleaned slug lookup (strips FC/SC/CD etc.)
  for (const rawName of rawCandidates) {
    const cleaned = cleanLookupName(rawName);
    if (cleaned.length < 3) continue;
    const slugList = maps.bySlug.get(cleaned) || [];
    const eligible = filterEligible(slugList);
    if (eligible.length === 0) continue;

    if (allowedCountries) {
      const picked =
        eligible.find((c) => c.categoryId === countrySlug) || eligible[0];
      return { categoryId: picked.categoryId, id: picked.id, entry: picked };
    }

    // Without a specific country hint, only accept stripped-slug matches when unambiguous (1 country)
    const uniqueCountries = new Set(eligible.map((c) => c.categoryId));
    if (uniqueCountries.size === 1) {
      return {
        categoryId: eligible[0].categoryId,
        id: eligible[0].id,
        entry: eligible[0],
      };
    }
  }

  return null;
}

async function runInBatches<T>(
  items: T[],
  batchSize: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  for (let i = 0; i < items.length; i += batchSize) {
    await Promise.all(items.slice(i, i + batchSize).map(worker));
  }
}

export async function enrichMissingLogosForFixtures<
  T extends {
    homeTeam?: string;
    homeTeamEn?: string;
    homeLogo: string;
    awayTeam?: string;
    awayTeamEn?: string;
    awayLogo: string;
    leagueName?: string;
    leagueNameEn?: string;
    leagueCountry?: string;
    leagueCountryEn?: string;
    leagueLogo: string;
  }
>(fixtures: T[]): Promise<T[]> {
  if (!fixtures || fixtures.length === 0) return fixtures;

  let maps: {
    byExactName: Map<string, RawAcEntry[]>;
    bySlug: Map<string, RawAcEntry[]>;
    byId: Map<string, RawAcEntry[]>;
  };
  try {
    maps = await getLookupMaps();
  } catch {
    return fixtures;
  }

  // Always upgrade tournament AND club logos to high-res transparent PNGs (700x700 / 512x512)
  const uniqueTargets = new Map<
    string,
    { categoryId: string; id: string; entry?: RawAcEntry }
  >();
  const fixtureTargets: Array<{
    league: string | null;
    home: string | null;
    away: string | null;
  }> = [];

  const isAlreadyPngHiresOrCirc = (url?: string) =>
    Boolean(
      url &&
        (url.includes('circle-flags') ||
          url.includes('flagcdn.com') ||
          url.includes('assets.football-logos.cc/logos/') ||
          url.includes('r2.thesportsdb.com/images/media/team/badge/'))
    );

  for (let i = 0; i < fixtures.length; i++) {
    const f = fixtures[i];
    const countryEn = f.leagueCountryEn || f.leagueCountry;

    const leagueTarget = findBestLeagueTargetSync(
      maps,
      f.leagueNameEn,
      f.leagueName,
      countryEn
    );
    let leagueKey: string | null = null;
    if (leagueTarget) {
      leagueKey = `${leagueTarget.categoryId}:${leagueTarget.id}`;
      if (!uniqueTargets.has(leagueKey)) uniqueTargets.set(leagueKey, leagueTarget);
    }

    let homeKey: string | null = null;
    if (!isAlreadyPngHiresOrCirc(f.homeLogo)) {
      const homeTarget = findBestTeamTargetSync(
        maps,
        f.homeTeamEn,
        f.homeTeam,
        countryEn,
        f.homeLogo,
        f.leagueNameEn || f.leagueName
      );
      if (homeTarget) {
        homeKey = `${homeTarget.categoryId}:${homeTarget.id}`;
        if (!uniqueTargets.has(homeKey)) uniqueTargets.set(homeKey, homeTarget);
      }
    }

    let awayKey: string | null = null;
    if (!isAlreadyPngHiresOrCirc(f.awayLogo)) {
      const awayTarget = findBestTeamTargetSync(
        maps,
        f.awayTeamEn,
        f.awayTeam,
        countryEn,
        f.awayLogo,
        f.leagueNameEn || f.leagueName
      );
      if (awayTarget) {
        awayKey = `${awayTarget.categoryId}:${awayTarget.id}`;
        if (!uniqueTargets.has(awayKey)) uniqueTargets.set(awayKey, awayTarget);
      }
    }

    fixtureTargets.push({ league: leagueKey, home: homeKey, away: awayKey });
  }

  // Warm up to 40 unique country/category pages in parallel batches of 8 (prioritizing major football nations)
  const priorityFixtureCats = [
    'tournaments',
    'spain',
    'england',
    'italy',
    'germany',
    'france',
    'morocco',
    'saudi-arabia',
    'egypt',
    'algeria',
    'tunisia',
    'qatar',
    'uae',
    'portugal',
    'netherlands',
    'turkey',
    'belgium',
    'brazil',
    'argentina',
    'scotland',
    'usa',
    'mexico',
  ];
  const categoriesToWarm = Array.from(
    new Set(
      Array.from(uniqueTargets.values())
        .filter((t) => !resolvedHiresUrlCache.has(`${t.categoryId}:${t.id}`))
        .map((t) => t.categoryId)
    )
  )
    .sort((a, b) => {
      const ia = priorityFixtureCats.indexOf(a);
      const ib = priorityFixtureCats.indexOf(b);
      return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    })
    .slice(0, 40);

  if (categoriesToWarm.length > 0) {
    await runInBatches(categoriesToWarm, 8, async (cat) => {
      await fetchAndCachePage(cat);
    });
  }

  const resolvedMap = new Map<string, string>();
  await Promise.all(
    Array.from(uniqueTargets.entries()).map(async ([key, target]) => {
      const allowNet = categoriesToWarm.includes(target.categoryId);
      const url = await resolveTargetToHiresUrl(target, allowNet);
      if (url && !url.includes('/64x64/')) {
        resolvedMap.set(key, url);
      } else if (url) {
        resolvedMap.set(`thumb:${key}`, url);
      }
    })
  );

  for (let i = 0; i < fixtures.length; i++) {
    const f = fixtures[i];
    const t = fixtureTargets[i];
    if (t.league) {
      const url =
        resolvedMap.get(t.league) ||
        (!f.leagueLogo ? resolvedMap.get(`thumb:${t.league}`) : undefined);
      if (url) f.leagueLogo = url;
    }
    if (t.home) {
      const url =
        resolvedMap.get(t.home) ||
        (!f.homeLogo ? resolvedMap.get(`thumb:${t.home}`) : undefined);
      if (url) f.homeLogo = url;
    }
    if (t.away) {
      const url =
        resolvedMap.get(t.away) ||
        (!f.awayLogo ? resolvedMap.get(`thumb:${t.away}`) : undefined);
      if (url) f.awayLogo = url;
    }
  }

  // Second high-res PNG tier: TheSportsDB 512x512 transparent PNG badges for clubs not found in football-logos.cc
  const tsdbPending = new Map<
    string,
    { candidates: string[]; country?: string; slots: Array<{ idx: number; side: 'home' | 'away' }> }
  >();
  for (let i = 0; i < fixtures.length; i++) {
    const f = fixtures[i];
    const countryEn = f.leagueCountryEn || f.leagueCountry;
    const sides: Array<['home' | 'away', string, string | undefined, string | undefined]> = [
      ['home', f.homeLogo, f.homeTeamEn, f.homeTeam],
      ['away', f.awayLogo, f.awayTeamEn, f.awayTeam],
    ];
    for (const [side, logo, nameEn, nameAr] of sides) {
      if (isAlreadyPngHiresOrCirc(logo)) continue;
      const slug = extractSlugFromGoalApiLogo(logo);
      const cands: string[] = [];
      if (slug) {
        for (const s of stripSquadSuffixes(slug)) cands.push(s.replace(/-/g, ' '));
      }
      if (nameEn) {
        for (const s of stripSquadSuffixes(nameEn)) cands.push(expandTeamAbbreviations(s));
      }
      if (!cands.length && nameAr) {
        const mapped = lookupExactEnglishForArabic(nameAr);
        if (mapped) cands.push(mapped);
      }
      if (!cands.length) continue;
      const key = `${cands[0].toLowerCase()}|${normalizeCountryToCategorySlug(countryEn)}`;
      const existing = tsdbPending.get(key);
      if (existing) {
        existing.slots.push({ idx: i, side });
      } else {
        tsdbPending.set(key, {
          candidates: cands,
          country: countryEn,
          slots: [{ idx: i, side }],
        });
      }
    }
  }

  // Apply already-cached TheSportsDB hits immediately, and fetch up to 24 uncached clubs in parallel batches
  const toFetchTsdb: Array<{
    key: string;
    candidates: string[];
    country?: string;
    slots: Array<{ idx: number; side: 'home' | 'away' }>;
  }> = [];
  for (const [key, item] of tsdbPending.entries()) {
    const cached = tsdbBadgeCache.get(key);
    if (cached && Date.now() - cached.fetchedAt < TSDB_TTL_MS) {
      if (cached.url) {
        for (const slot of item.slots) {
          if (slot.side === 'home') fixtures[slot.idx].homeLogo = cached.url;
          else fixtures[slot.idx].awayLogo = cached.url;
        }
      }
    } else if (toFetchTsdb.length < 24) {
      toFetchTsdb.push({ key, ...item });
    }
  }

  if (toFetchTsdb.length > 0) {
    await runInBatches(toFetchTsdb, 6, async (job) => {
      const pngUrl = await lookupTheSportsDbClubBadgePng(job.candidates, job.country);
      if (pngUrl) {
        for (const slot of job.slots) {
          if (slot.side === 'home') fixtures[slot.idx].homeLogo = pngUrl;
          else fixtures[slot.idx].awayLogo = pngUrl;
        }
      }
    });
  }

  return fixtures;
}

export async function enrichLogosForTeamRows<
  T extends {
    teamName?: string;
    teamNameEn?: string;
    teamLogo: string;
  }
>(rows: T[], countryHintEn?: string, leagueNameHintEn?: string): Promise<T[]> {
  if (!rows || rows.length === 0) return rows;

  let maps: {
    byExactName: Map<string, RawAcEntry[]>;
    bySlug: Map<string, RawAcEntry[]>;
    byId: Map<string, RawAcEntry[]>;
  };
  try {
    maps = await getLookupMaps();
  } catch {
    return rows;
  }

  const isAlreadyPngHiresOrCirc = (url?: string) =>
    Boolean(
      url &&
        (url.includes('circle-flags') ||
          url.includes('flagcdn.com') ||
          url.includes('assets.football-logos.cc/logos/') ||
          url.includes('r2.thesportsdb.com/images/media/team/badge/'))
    );

  const uniqueTargets = new Map<
    string,
    { categoryId: string; id: string; entry?: RawAcEntry }
  >();
  const rowKeys: Array<string | null> = new Array(rows.length).fill(null);

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (isAlreadyPngHiresOrCirc(r.teamLogo)) continue;
    const target = findBestTeamTargetSync(
      maps,
      r.teamNameEn,
      r.teamName,
      countryHintEn,
      r.teamLogo,
      leagueNameHintEn
    );
    if (target) {
      const key = `${target.categoryId}:${target.id}`;
      rowKeys[i] = key;
      if (!uniqueTargets.has(key)) uniqueTargets.set(key, target);
    }
  }

  const categoriesToWarm = Array.from(
    new Set(
      Array.from(uniqueTargets.values())
        .filter((t) => !resolvedHiresUrlCache.has(`${t.categoryId}:${t.id}`))
        .map((t) => t.categoryId)
    )
  ).slice(0, 20);

  if (categoriesToWarm.length > 0) {
    await runInBatches(categoriesToWarm, 8, async (cat) => {
      await fetchAndCachePage(cat);
    });
  }

  const resolvedMap = new Map<string, string>();
  await Promise.all(
    Array.from(uniqueTargets.entries()).map(async ([key, target]) => {
      const url = await resolveTargetToHiresUrl(target, false);
      if (url && !url.includes('/64x64/')) {
        resolvedMap.set(key, url);
      }
    })
  );

  for (let i = 0; i < rows.length; i++) {
    const key = rowKeys[i];
    if (!key) continue;
    const url = resolvedMap.get(key);
    if (url) {
      rows[i].teamLogo = url;
    }
  }

  // Fallback to TheSportsDB 512x512 transparent PNG for any remaining team rows
  const missingRowJobs: Array<{ idx: number; candidates: string[] }> = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (isAlreadyPngHiresOrCirc(r.teamLogo)) continue;
    const slug = extractSlugFromGoalApiLogo(r.teamLogo);
    const cands: string[] = [];
    if (slug) cands.push(slug.replace(/-/g, ' '));
    if (r.teamNameEn) cands.push(expandTeamAbbreviations(r.teamNameEn));
    if (!cands.length && r.teamName) {
      const mapped = lookupExactEnglishForArabic(r.teamName);
      if (mapped) cands.push(mapped);
    }
    if (cands.length > 0) {
      missingRowJobs.push({ idx: i, candidates: cands });
    }
  }

  if (missingRowJobs.length > 0) {
    await runInBatches(missingRowJobs.slice(0, 20), 6, async (job) => {
      const pngUrl = await lookupTheSportsDbClubBadgePng(job.candidates, countryHintEn);
      if (pngUrl) {
        rows[job.idx].teamLogo = pngUrl;
      }
    });
  }

  return rows;
}

export async function enrichMissingLogosForLeagues<
  T extends {
    name?: string;
    nameEn?: string;
    country?: string;
    countryEn?: string;
    logo: string;
  }
>(leagues: T[]): Promise<T[]> {
  if (!leagues || leagues.length === 0) return leagues;

  let maps: {
    byExactName: Map<string, RawAcEntry[]>;
    bySlug: Map<string, RawAcEntry[]>;
  };
  try {
    maps = await getLookupMaps();
  } catch {
    return leagues;
  }

  const uniqueTargets = new Map<
    string,
    { categoryId: string; id: string; entry?: RawAcEntry }
  >();
  const leagueTargets: Array<string | null> = new Array(leagues.length).fill(null);

  for (let i = 0; i < leagues.length; i++) {
    const l = leagues[i];
    const target = findBestLeagueTargetSync(
      maps,
      l.nameEn,
      l.name,
      l.countryEn || l.country
    );
    if (target) {
      const key = `${target.categoryId}:${target.id}`;
      leagueTargets[i] = key;
      if (!uniqueTargets.has(key)) {
        uniqueTargets.set(key, target);
      }
    }
  }

  const priorityCats = [
    'tournaments',
    'spain',
    'england',
    'italy',
    'germany',
    'france',
    'morocco',
    'saudi-arabia',
    'egypt',
    'portugal',
    'netherlands',
    'turkey',
    'belgium',
    'qatar',
    'uae',
  ];
  const neededCats = Array.from(
    new Set(
      Array.from(uniqueTargets.values())
        .filter((t) => !resolvedHiresUrlCache.has(`${t.categoryId}:${t.id}`))
        .map((t) => t.categoryId)
    )
  ).sort((a, b) => {
    const ia = priorityCats.indexOf(a);
    const ib = priorityCats.indexOf(b);
    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
  });

  // Warm up to 24 category pages in parallel batches (covers all major world & Arab leagues)
  await runInBatches(neededCats.slice(0, 24), 8, async (cat) => {
    await fetchAndCachePage(cat);
  });

  for (let i = 0; i < leagues.length; i++) {
    const key = leagueTargets[i];
    if (!key) continue;
    const target = uniqueTargets.get(key);
    if (!target) continue;
    const url = await resolveTargetToHiresUrl(target, false);
    // Never downgrade an existing real league logo to a 64x64 thumbnail
    if (url && (!url.includes('/64x64/') || !leagues[i].logo)) {
      leagues[i].logo = url;
    }
  }

  return leagues;
}
