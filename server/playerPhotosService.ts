import {
  findEnglishTermsForArabicQuery,
  sanitizeArabicTeamName,
  translateTermSync,
  translateTermsMap,
  type WikiLookupItem,
} from './arabicSportsTranslator.ts';
import { normalizeSquadPlayers } from './goalApiNormalizers.ts';

export interface PlayerPhotoItem {
  id: string;
  name: string;
  nameAr: string;
  team?: string;
  teamAr?: string;
  position?: string;
  number?: string;
  imageUrl: string;
  thumbUrl?: string;
  isCutout: boolean;
  source: 'thesportsdb' | 'goalapi' | 'wikipedia';
}

const THESPORTSDB_KEY = process.env.THESPORTSDB_API_KEY?.trim() || '123';
const THESPORTSDB_BASE = `https://www.thesportsdb.com/api/v1/json/${encodeURIComponent(THESPORTSDB_KEY)}`;
const GOAL_API_BASE = (
  process.env.GOAL_API_BASE_URL || 'https://api.goal-api.com/v1'
).replace(/\/+$/, '');

const CACHE_TTL_MS = 15 * 60 * 1000;
const searchCache = new Map<string, { ts: number; items: PlayerPhotoItem[] }>();
const squadCache = new Map<string, { ts: number; items: PlayerPhotoItem[] }>();

const ARABIC_PLAYER_ALIAS: Record<string, string> = {
  'اشرف حكيمي': 'Achraf Hakimi',
  'حكيمي': 'Achraf Hakimi',
  'كيليان مبابي': 'Kylian Mbappe',
  'مبابي': 'Kylian Mbappe',
  'لامين يامال': 'Lamine Yamal',
  'لامين جمال': 'Lamine Yamal',
  'يامال': 'Lamine Yamal',
  'محمد صلاح': 'Mohamed Salah',
  'صلاح': 'Mohamed Salah',
  'براهيم دياز': 'Brahim Diaz',
  'ابراهيم دياز': 'Brahim Diaz',
  'ياسين بونو': 'Yassine Bounou',
  'بونو': 'Yassine Bounou',
  'سفيان رحيمي': 'Soufiane Rahimi',
  'رحيمي': 'Soufiane Rahimi',
  'يوسف النصيري': 'Youssef En-Nesyri',
  'النصيري': 'Youssef En-Nesyri',
  'حكيم زياش': 'Hakim Ziyech',
  'زياش': 'Hakim Ziyech',
  'رياض محرز': 'Riyad Mahrez',
  'محرز': 'Riyad Mahrez',
  'سالم الدوسري': 'Salem Al-Dawsari',
  'عمر مرموش': 'Omar Marmoush',
  'مرموش': 'Omar Marmoush',
  'فينيسيوس جونيور': 'Vinicius Junior',
  'فينيسيوس': 'Vinicius Junior',
  'جود بيلينغهام': 'Jude Bellingham',
  'بيلينغهام': 'Jude Bellingham',
  'بيلينجهام': 'Jude Bellingham',
  'ايرلينغ هالاند': 'Erling Haaland',
  'هالاند': 'Erling Haaland',
  'كريستيانو رونالدو': 'Cristiano Ronaldo',
  'رونالدو': 'Cristiano Ronaldo',
  'ليونيل ميسي': 'Lionel Messi',
  'ميسي': 'Lionel Messi',
  'روبرت ليفاندوفسكي': 'Robert Lewandowski',
  'ليفاندوفسكي': 'Robert Lewandowski',
  'بيدري': 'Pedri',
  'رافينيا': 'Raphinha',
  'هاري كين': 'Harry Kane',
  'بوكايو ساكا': 'Bukayo Saka',
  'كول بالمر': 'Cole Palmer',
  'عثمان ديمبيلي': 'Ousmane Dembele',
  'فيكتور اوسيمين': 'Victor Osimhen',
  'ساديو ماني': 'Sadio Mane',
  'يحيى عطية الله': 'Yahia Attiyat Allah',
  'يحيي عطيه الله': 'Yahia Attiyat Allah',
  'عطية الله': 'Yahia Attiyat Allah',
  'نايف اكرد': 'Nayef Aguerd',
  'نايف أكرد': 'Nayef Aguerd',
  'اكرد': 'Nayef Aguerd',
  'أكرد': 'Nayef Aguerd',
  'نصير مزراوي': 'Noussair Mazraoui',
  'مزراوي': 'Noussair Mazraoui',
  'بلال الخنوس': 'Bilal El Khannouss',
  'الخنوس': 'Bilal El Khannouss',
  'سفيان امرابط': 'Sofyan Amrabat',
  'امرابط': 'Sofyan Amrabat',
  'عز الدين اوناحي': 'Azzedine Ounahi',
  'اوناحي': 'Azzedine Ounahi',
  'عبد الصمد الزلزولي': 'Abde Ezzalzouli',
  'الزلزولي': 'Abde Ezzalzouli',
  'دياز': 'Brahim Diaz',
  'ديانز': 'Brahim Diaz',
  'رضا بلحيان': 'Reda Belahyane',
  'بلحيان': 'Reda Belahyane',
  'ايوب بوعدي': 'Ayyoub Bouaddi',
  'بوعدي': 'Ayyoub Bouaddi',
  'سفيان الكرواني': 'Souffian El Karouani',
  'الكرواني': 'Souffian El Karouani',
  'ايوب الكعبي': 'Ayoub El Kaabi',
  'الكعبي': 'Ayoub El Kaabi',
  'الياس بن صغير': 'Eliesse Ben Seghir',
  'بن صغير': 'Eliesse Ben Seghir',
  'اسماعيل الصيباري': 'Ismael Saibari',
  'الصيباري': 'Ismael Saibari',
  'امين عدلي': 'Amine Adli',
  'عدلي': 'Amine Adli',
  'ادم ماسينا': 'Adam Masina',
  'ماسينا': 'Adam Masina',
  'منير المحمدي': 'Munir Mohamedi',
  'زكرياء ابو خلال': 'Zakaria Aboukhlal',
  'ابو خلال': 'Zakaria Aboukhlal',
};

function hasArabic(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

function normalizeArabicKey(text: string): string {
  return text
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizePersonKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanHttpsUrl(val: unknown): string {
  const s = typeof val === 'string' ? val.trim() : '';
  if (!s) return '';
  if (s.startsWith('http://')) return `https://${s.slice(7)}`;
  if (s.startsWith('https://')) return s;
  return '';
}

function translatePositionLabel(rawPos?: string): string {
  const p = String(rawPos || '').toLowerCase();
  if (!p) return '';
  if (p.includes('goalkeeper') || p === 'gk' || p.includes('حارس')) return 'حارس مرمى';
  if (p.includes('back') || p.includes('defend') || p.includes('مدافع')) return 'مدافع';
  if (p.includes('midfield') || p.includes('وسط')) return 'وسط';
  if (
    p.includes('forward') ||
    p.includes('wing') ||
    p.includes('striker') ||
    p.includes('attack') ||
    p.includes('مهاجم')
  ) {
    return 'مهاجم';
  }
  return rawPos || '';
}

const CURATED_FEATURED_STARS: PlayerPhotoItem[] = [
  {
    id: 'tsdb-34161947',
    name: 'Achraf Hakimi',
    nameAr: 'أشرف حكيمي',
    team: 'Paris SG',
    teamAr: 'باريس سان جيرمان',
    position: 'مدافع',
    imageUrl: 'https://r2.thesportsdb.com/images/media/player/cutout/oqu69c1766335243.png',
    isCutout: true,
    source: 'thesportsdb',
  },
  {
    id: 'tsdb-34162098',
    name: 'Kylian Mbappé',
    nameAr: 'كيليان مبابي',
    team: 'Real Madrid',
    teamAr: 'ريال مدريد',
    position: 'مهاجم',
    imageUrl: 'https://r2.thesportsdb.com/images/media/player/cutout/cxrmkm1788114306.png',
    isCutout: true,
    source: 'thesportsdb',
  },
  {
    id: 'tsdb-34219490',
    name: 'Lamine Yamal',
    nameAr: 'لامين يامال',
    team: 'Barcelona',
    teamAr: 'برشلونة',
    position: 'مهاجم',
    imageUrl: 'https://r2.thesportsdb.com/images/media/player/cutout/m9n4ja1761512633.png',
    isCutout: true,
    source: 'thesportsdb',
  },
  {
    id: 'tsdb-34161602',
    name: 'Brahim Díaz',
    nameAr: 'براهيم دياز',
    team: 'Real Madrid',
    teamAr: 'ريال مدريد',
    position: 'مهاجم',
    imageUrl: 'https://r2.thesportsdb.com/images/media/player/cutout/izl76o1788114611.png',
    isCutout: true,
    source: 'thesportsdb',
  },
  {
    id: 'tsdb-34170299',
    name: 'Yassine Bounou',
    nameAr: 'ياسين بونو',
    team: 'Al-Hilal',
    teamAr: 'الهلال',
    position: 'حارس مرمى',
    imageUrl: 'https://r2.thesportsdb.com/images/media/player/cutout/u0pjgc1658436080.png',
    isCutout: true,
    source: 'thesportsdb',
  },
  {
    id: 'tsdb-34229489',
    name: 'Soufiane Rahimi',
    nameAr: 'سفيان رحيمي',
    team: 'Al Ain',
    teamAr: 'العين',
    position: 'مهاجم',
    imageUrl: 'https://r2.thesportsdb.com/images/media/player/cutout/wekute1750753090.png',
    isCutout: true,
    source: 'thesportsdb',
  },
  {
    id: 'tsdb-34161324',
    name: 'Vinícius Júnior',
    nameAr: 'فينيسيوس جونيور',
    team: 'Real Madrid',
    teamAr: 'ريال مدريد',
    position: 'مهاجم',
    imageUrl: 'https://r2.thesportsdb.com/images/media/player/cutout/z5o9zt1788114155.png',
    isCutout: true,
    source: 'thesportsdb',
  },
  {
    id: 'tsdb-34171882',
    name: 'Jude Bellingham',
    nameAr: 'جود بيلينغهام',
    team: 'Real Madrid',
    teamAr: 'ريال مدريد',
    position: 'وسط',
    imageUrl: 'https://r2.thesportsdb.com/images/media/player/cutout/7idg7x1788113677.png',
    isCutout: true,
    source: 'thesportsdb',
  },
  {
    id: 'tsdb-34169116',
    name: 'Erling Haaland',
    nameAr: 'إيرلينغ هالاند',
    team: 'Manchester City',
    teamAr: 'مانشستر سيتي',
    position: 'مهاجم',
    imageUrl: 'https://r2.thesportsdb.com/images/media/player/cutout/e8cart1789115621.png',
    isCutout: true,
    source: 'thesportsdb',
  },
  {
    id: 'tsdb-34145506',
    name: 'Mohamed Salah',
    nameAr: 'محمد صلاح',
    team: 'Liverpool',
    teamAr: 'ليفربول',
    position: 'مهاجم',
    imageUrl: 'https://r2.thesportsdb.com/images/media/player/cutout/3blc581757088735.png',
    isCutout: true,
    source: 'thesportsdb',
  },
  {
    id: 'tsdb-34146304',
    name: 'Cristiano Ronaldo',
    nameAr: 'كريستيانو رونالدو',
    team: 'Al-Nassr',
    teamAr: 'النصر',
    position: 'مهاجم',
    imageUrl: 'https://r2.thesportsdb.com/images/media/player/cutout/a19jje1761592498.png',
    isCutout: true,
    source: 'thesportsdb',
  },
  {
    id: 'tsdb-34146370',
    name: 'Lionel Messi',
    nameAr: 'ليونيل ميسي',
    team: 'Inter Miami',
    teamAr: 'إنتر ميامي',
    position: 'مهاجم',
    imageUrl: 'https://r2.thesportsdb.com/images/media/player/cutout/e0i2051750317027.png',
    isCutout: true,
    source: 'thesportsdb',
  },
];

const STAR_AR_NAMES: Record<string, string> = {
  'achraf hakimi': 'أشرف حكيمي',
  'kylian mbappe': 'كيليان مبابي',
  'lamine yamal': 'لامين يامال',
  'mohamed salah': 'محمد صلاح',
  'brahim diaz': 'براهيم دياز',
  'vinicius junior': 'فينيسيوس جونيور',
  'erling haaland': 'إيرلينغ هالاند',
  'jude bellingham': 'جود بيلينغهام',
  'yassine bounou': 'ياسين بونو',
  bono: 'ياسين بونو',
  'cristiano ronaldo': 'كريستيانو رونالدو',
  'lionel messi': 'ليونيل ميسي',
  'soufiane rahimi': 'سفيان رحيمي',
};

let lastTsdbRequestAt = 0;
let tsdbChain: Promise<void> = Promise.resolve();

function scheduleTsdbSlot(): Promise<void> {
  const next = tsdbChain.then(async () => {
    const now = Date.now();
    const wait = Math.max(0, 950 - (now - lastTsdbRequestAt));
    if (wait > 0) {
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
    lastTsdbRequestAt = Date.now();
  });
  tsdbChain = next.catch(() => {});
  return next;
}

async function fetchSportsDbJson(url: string): Promise<unknown | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    await scheduleTsdbSlot();
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'GoalPosterStudio/1.0',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(9000),
      });
      if (res.status === 429) {
        const retryAfter = Number(res.headers.get('retry-after') || '0');
        const delayMs = retryAfter > 0 && retryAfter <= 12 ? retryAfter * 1000 + 250 : 2500;
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        lastTsdbRequestAt = Date.now();
        continue;
      }
      if (!res.ok) return null;
      const text = await res.text();
      if (!text || (text.trim()[0] !== '{' && text.trim()[0] !== '[')) {
        return null;
      }
      return JSON.parse(text);
    } catch {
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    }
  }
  return null;
}

async function fetchJsonSafe(url: string, headers: Record<string, string> = {}): Promise<unknown | null> {
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'GoalPosterStudio/1.0',
        Accept: 'application/json',
        ...headers,
      },
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) return null;
    const text = await res.text();
    if (!text || (text.trim()[0] !== '{' && text.trim()[0] !== '[')) {
      return null;
    }
    return JSON.parse(text);
  } catch {
    return null;
  }
}

interface RawSportsDbPlayer {
  idPlayer?: string;
  strPlayer?: string;
  strSport?: string;
  strTeam?: string;
  strPosition?: string;
  strNumber?: string;
  strCutout?: string;
  strRender?: string;
  strThumb?: string;
}

function mapSportsDbPlayer(raw: RawSportsDbPlayer): PlayerPhotoItem | null {
  const sport = String(raw.strSport || '').trim().toLowerCase();
  if (sport && sport !== 'soccer' && sport !== 'football') return null;

  const name = String(raw.strPlayer || '').trim();
  if (!name) return null;

  const cutout = cleanHttpsUrl(raw.strCutout);
  const render = cleanHttpsUrl(raw.strRender);
  const thumb = cleanHttpsUrl(raw.strThumb);
  const imageUrl = cutout || render || thumb;
  if (!imageUrl) return null;

  const normKey = normalizePersonKey(name);
  const knownAr = STAR_AR_NAMES[normKey];

  return {
    id: `tsdb-${raw.idPlayer || normKey}`,
    name: normKey === 'bono' ? 'Yassine Bounou' : name,
    nameAr: knownAr || translateTermSync(name) || name,
    team: raw.strTeam ? String(raw.strTeam).trim() : undefined,
    teamAr: raw.strTeam
      ? sanitizeArabicTeamName(translateTermSync(String(raw.strTeam).trim()))
      : undefined,
    position: translatePositionLabel(raw.strPosition),
    number: raw.strNumber ? String(raw.strNumber).trim() : undefined,
    imageUrl,
    thumbUrl: thumb || imageUrl,
    isCutout: Boolean(cutout || render),
    source: 'thesportsdb',
  };
}

interface WikiPlayerCandidate {
  enTitle?: string;
  arTitle?: string;
  imageUrl?: string;
  description?: string;
}

async function searchArabicWikipediaPlayers(query: string): Promise<WikiPlayerCandidate[]> {
  const url = `https://ar.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
    query
  )}&gsrlimit=6&prop=langlinks|pageimages|description&lllang=en&piprop=original|thumbnail&pithumbsize=600&format=json`;
  const data = (await fetchJsonSafe(url)) as {
    query?: { pages?: Record<string, Record<string, unknown>> };
  } | null;
  const pages = Object.values(data?.query?.pages || {}).sort(
    (a, b) => Number(a.index || 0) - Number(b.index || 0)
  );

  const out: WikiPlayerCandidate[] = [];
  for (const page of pages) {
    const arTitle = String(page.title || '').trim();
    const desc = String(page.description || '').trim();
    const langlinks = Array.isArray(page.langlinks)
      ? (page.langlinks as Array<Record<string, unknown>>)
      : [];
    const enTitle = String(langlinks[0]?.['*'] || '').trim() || undefined;
    const thumbObj = page.thumbnail as Record<string, unknown> | undefined;
    const origObj = page.original as Record<string, unknown> | undefined;
    const imgUrl = cleanHttpsUrl(thumbObj?.source || origObj?.source);

    const isFootballPerson =
      !desc ||
      /كرة قدم|لاعب|مدرب|حارس مرمى|football|soccer|manager|coach/i.test(desc);
    const isNonPersonPage = /موسم|نهائي|بطولة|كأس|نادي|ملعب|منتخب|season|final|cup|stadium/i.test(
      `${arTitle} ${desc}`
    );

    if (isFootballPerson && !isNonPersonPage) {
      out.push({ arTitle, enTitle, imageUrl: imgUrl || undefined, description: desc });
    }
  }
  return out;
}

async function searchEnglishWikipediaPlayers(query: string): Promise<WikiPlayerCandidate[]> {
  const url = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
    `${query} footballer`
  )}&gsrlimit=4&prop=pageimages|description&piprop=original|thumbnail&pithumbsize=600&format=json`;
  const data = (await fetchJsonSafe(url)) as {
    query?: { pages?: Record<string, Record<string, unknown>> };
  } | null;
  const pages = Object.values(data?.query?.pages || {}).sort(
    (a, b) => Number(a.index || 0) - Number(b.index || 0)
  );

  const out: WikiPlayerCandidate[] = [];
  for (const page of pages) {
    const enTitle = String(page.title || '').trim();
    const desc = String(page.description || '').trim();
    const thumbObj = page.thumbnail as Record<string, unknown> | undefined;
    const origObj = page.original as Record<string, unknown> | undefined;
    const imgUrl = cleanHttpsUrl(thumbObj?.source || origObj?.source);
    if (!imgUrl) continue;
    if (/football|soccer|goalkeeper|defender|midfielder|forward|striker|manager/i.test(desc)) {
      out.push({ enTitle, imageUrl: imgUrl, description: desc });
    }
  }
  return out;
}

async function querySportsDbPlayersByName(nameQuery: string): Promise<PlayerPhotoItem[]> {
  const q = nameQuery.trim();
  if (!q) return [];
  const data = (await fetchSportsDbJson(
    `${THESPORTSDB_BASE}/searchplayers.php?p=${encodeURIComponent(q)}`
  )) as { player?: RawSportsDbPlayer[] | null } | null;
  const list = Array.isArray(data?.player) ? data.player : [];
  const items: PlayerPhotoItem[] = [];
  for (const raw of list) {
    const mapped = mapSportsDbPlayer(raw);
    if (mapped) items.push(mapped);
  }
  return items;
}

async function enrichArabicNames(items: PlayerPhotoItem[]): Promise<PlayerPhotoItem[]> {
  const lookupItems: WikiLookupItem[] = [];
  for (const item of items) {
    const knownAr = STAR_AR_NAMES[normalizePersonKey(item.name)];
    if (knownAr) {
      item.nameAr = knownAr;
    } else if (!item.nameAr || item.nameAr === item.name || !hasArabic(item.nameAr)) {
      lookupItems.push({ term: item.name, kind: 'player', teamHint: item.team });
    }
    if (item.team && (!item.teamAr || item.teamAr === item.team)) {
      lookupItems.push({ term: item.team, kind: 'team' });
    }
  }
  if (lookupItems.length === 0) return items;
  const translated = await translateTermsMap(lookupItems.slice(0, 80), 80);
  return items.map((item) => {
    const knownAr = STAR_AR_NAMES[normalizePersonKey(item.name)];
    const scopedName = item.team ? translated.get(`${item.team.trim()}::${item.name.trim()}`) : undefined;
    const arName =
      knownAr ||
      scopedName ||
      translated.get(item.name.trim()) ||
      item.nameAr ||
      translateTermSync(item.name) ||
      item.name;
    const arTeamRaw = item.team ? translated.get(item.team.trim()) || item.teamAr : item.teamAr;
    return {
      ...item,
      nameAr: arName,
      teamAr: arTeamRaw ? sanitizeArabicTeamName(arTeamRaw) : undefined,
    };
  });
}

function deduplicateAndSortPlayers(items: PlayerPhotoItem[]): PlayerPhotoItem[] {
  const byPerson = new Map<string, PlayerPhotoItem>();
  for (const item of items) {
    const key = normalizePersonKey(item.name);
    if (!key) continue;
    const existing = byPerson.get(key);
    if (!existing) {
      byPerson.set(key, item);
      continue;
    }
    const existingRank =
      (existing.isCutout ? 10 : 0) +
      (existing.source === 'thesportsdb' ? 3 : existing.source === 'goalapi' ? 2 : 1);
    const nextRank =
      (item.isCutout ? 10 : 0) +
      (item.source === 'thesportsdb' ? 3 : item.source === 'goalapi' ? 2 : 1);
    if (nextRank > existingRank) {
      byPerson.set(key, {
        ...item,
        nameAr:
          item.nameAr && hasArabic(item.nameAr)
            ? item.nameAr
            : existing.nameAr || item.name,
        teamAr: item.teamAr || existing.teamAr,
        position: item.position || existing.position,
        number: item.number || existing.number,
      });
    } else if (!hasArabic(existing.nameAr) && hasArabic(item.nameAr)) {
      existing.nameAr = item.nameAr;
    }
  }

  return Array.from(byPerson.values()).sort((a, b) => {
    if (a.isCutout !== b.isCutout) return a.isCutout ? -1 : 1;
    const srcOrder = { thesportsdb: 0, goalapi: 1, wikipedia: 2 };
    return srcOrder[a.source] - srcOrder[b.source];
  });
}

export async function getFeaturedPlayerPhotos(): Promise<PlayerPhotoItem[]> {
  return CURATED_FEATURED_STARS;
}

export async function searchPlayerPhotos(rawQuery: string): Promise<PlayerPhotoItem[]> {
  const q = rawQuery.trim();
  if (!q) {
    return getFeaturedPlayerPhotos();
  }

  const cacheKey = q.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.items;
  }

  const collected: PlayerPhotoItem[] = [];
  const wikiCandidates: WikiPlayerCandidate[] = [];
  const englishQueries = new Set<string>();

  const normArQuery = normalizeArabicKey(q);
  const normEnQuery = normalizePersonKey(q);

  // Instant match against curated cutouts so famous stars always return cutouts cleanly
  for (const star of CURATED_FEATURED_STARS) {
    const starArNorm = normalizeArabicKey(star.nameAr);
    const starEnNorm = normalizePersonKey(star.name);
    if (
      (normArQuery && starArNorm.includes(normArQuery)) ||
      (normEnQuery && starEnNorm.includes(normEnQuery))
    ) {
      collected.push(star);
    }
  }

  if (hasArabic(q)) {
    if (ARABIC_PLAYER_ALIAS[normArQuery]) {
      englishQueries.add(ARABIC_PLAYER_ALIAS[normArQuery]);
    }
    const arWikiList = await searchArabicWikipediaPlayers(q);
    wikiCandidates.push(...arWikiList);
    for (const c of arWikiList) {
      if (c.enTitle) {
        englishQueries.add(c.enTitle.replace(/\s*\([^)]*\)\s*/g, '').trim());
      }
    }
    for (const hint of findEnglishTermsForArabicQuery(q).slice(0, 1)) {
      englishQueries.add(hint);
    }
  } else {
    englishQueries.add(q);
  }

  // Query up to 2 English queries on TheSportsDB to avoid hitting Cloudflare per-10s rate limits
  for (const enQ of Array.from(englishQueries).slice(0, 2)) {
    const batch = await querySportsDbPlayersByName(enQ);
    for (const item of batch) {
      const matchedWiki = wikiCandidates.find(
        (w) => w.enTitle && normalizePersonKey(w.enTitle) === normalizePersonKey(item.name)
      );
      if (matchedWiki?.arTitle) {
        item.nameAr = matchedWiki.arTitle;
      }
      collected.push(item);
    }
  }

  // Add Wikipedia portraits as fallback if SportsDB returned sparse/zero matches
  if (wikiCandidates.length === 0 && !hasArabic(q) && collected.length < 3) {
    const enWiki = await searchEnglishWikipediaPlayers(q);
    wikiCandidates.push(...enWiki);
  }

  for (const w of wikiCandidates) {
    if (!w.imageUrl) continue;
    const displayName = w.enTitle || w.arTitle || q;
    collected.push({
      id: `wiki-${normalizePersonKey(displayName) || w.arTitle}`,
      name: displayName,
      nameAr: w.arTitle || translateTermSync(displayName) || displayName,
      imageUrl: w.imageUrl,
      thumbUrl: w.imageUrl,
      isCutout: false,
      source: 'wikipedia',
    });
  }

  const finalItems = await enrichArabicNames(deduplicateAndSortPlayers(collected)).then(
    (arr) => arr.slice(0, 32)
  );
  if (finalItems.length > 0) {
    searchCache.set(cacheKey, { ts: Date.now(), items: finalItems });
  }
  return finalItems;
}

async function resolveEnglishTeamCandidates(
  teamNameEn?: string,
  teamNameAr?: string
): Promise<string[]> {
  const candidates: string[] = [];
  const pushClean = (val?: string) => {
    if (!val) return;
    const cleaned = val
      .replace(/\b(U17|U18|U19|U20|U21|U23|Women|W|B|II)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleaned && !candidates.includes(cleaned)) {
      candidates.push(cleaned);
    }
    const noFc = cleaned.replace(/\b(FC|CF|SC|AC|AS|Club|Sporting)\b/gi, '').replace(/\s+/g, ' ').trim();
    if (noFc && noFc.length > 2 && !candidates.includes(noFc)) {
      candidates.push(noFc);
    }
  };

  pushClean(teamNameEn);

  if (teamNameAr) {
    if (!hasArabic(teamNameAr)) {
      pushClean(teamNameAr);
    } else {
      const stripped = sanitizeArabicTeamName(teamNameAr)
        .replace(/تحت\s*\d+\s*سنة?/g, '')
        .replace(/الأولمبي|الشباب|السيدات/g, '')
        .trim();
      for (const term of findEnglishTermsForArabicQuery(stripped)) {
        pushClean(term);
      }
      // Also query Arabic Wikipedia langlink for the club/national team
      if (candidates.length === 0) {
        const wikiUrl = `https://ar.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
          stripped
        )}&gsrlimit=2&prop=langlinks&lllang=en&format=json`;
        const data = (await fetchJsonSafe(wikiUrl)) as {
          query?: { pages?: Record<string, Record<string, unknown>> };
        } | null;
        const pages = Object.values(data?.query?.pages || {});
        for (const p of pages) {
          const ll = Array.isArray(p.langlinks) ? (p.langlinks as Array<Record<string, unknown>>) : [];
          const en = String(ll[0]?.['*'] || '').trim();
          if (en) pushClean(en);
        }
      }
    }
  }

  return candidates.slice(0, 3);
}

async function fetchSportsDbTeamSquad(teamQuery: string): Promise<PlayerPhotoItem[]> {
  if (!teamQuery) return [];
  const teamData = (await fetchSportsDbJson(
    `${THESPORTSDB_BASE}/searchteams.php?t=${encodeURIComponent(teamQuery)}`
  )) as { teams?: Array<Record<string, unknown>> | null } | null;
  const teams = Array.isArray(teamData?.teams)
    ? teamData.teams.filter(
        (t) => !t.strSport || String(t.strSport).toLowerCase() === 'soccer'
      )
    : [];
  const bestTeam = teams[0];
  const idTeam = bestTeam?.idTeam ? String(bestTeam.idTeam) : '';
  if (!idTeam) return [];

  const squadData = (await fetchSportsDbJson(
    `${THESPORTSDB_BASE}/lookup_all_players.php?id=${encodeURIComponent(idTeam)}`
  )) as { player?: RawSportsDbPlayer[] | null } | null;
  const list = Array.isArray(squadData?.player) ? squadData.player : [];
  const out: PlayerPhotoItem[] = [];
  for (const raw of list) {
    const mapped = mapSportsDbPlayer(raw);
    if (mapped) out.push(mapped);
  }
  return out;
}

async function fetchGoalApiTeamSquad(teamId: string): Promise<PlayerPhotoItem[]> {
  const apiKey = process.env.GOAL_API_KEY?.trim();
  if (!apiKey || !teamId) return [];

  const rawBody = await fetchJsonSafe(
    `${GOAL_API_BASE}/teams/${encodeURIComponent(teamId)}?includePlayers=true`,
    { Authorization: `Bearer ${apiKey}` }
  );
  if (!rawBody || typeof rawBody !== 'object') return [];

  const teamObj = ((rawBody as Record<string, unknown>).data ?? rawBody) as Record<
    string,
    unknown
  >;
  const teamName = String(teamObj.name || teamObj.teamName || '').trim();
  const squad = normalizeSquadPlayers(teamObj.players ?? teamObj.squad);

  return squad
    .filter((pl) => Boolean(cleanHttpsUrl(pl.photo)))
    .map((pl) => ({
      id: `goal-${pl.id}`,
      name: pl.name,
      nameAr: '',
      team: teamName || undefined,
      teamAr: teamName ? sanitizeArabicTeamName(translateTermSync(teamName)) : undefined,
      position: pl.positionAr || undefined,
      number: pl.number || undefined,
      imageUrl: cleanHttpsUrl(pl.photo),
      thumbUrl: cleanHttpsUrl(pl.photo),
      isCutout: false,
      source: 'goalapi' as const,
    }));
}

export async function getTeamPlayerPhotos(opts: {
  teamId?: string;
  teamName?: string;
  teamNameEn?: string;
}): Promise<PlayerPhotoItem[]> {
  const teamId = opts.teamId?.trim() || '';
  const teamName = opts.teamName?.trim() || '';
  const teamNameEn = opts.teamNameEn?.trim() || '';
  const cacheKey = `${teamId}|${teamNameEn}|${teamName}`.toLowerCase();

  if (!cacheKey.replace(/\|/g, '')) return [];

  const cached = squadCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.items;
  }

  const enCandidates = await resolveEnglishTeamCandidates(teamNameEn, teamName);

  const [goalPlayers, tsdbSquad] = await Promise.all([
    teamId ? fetchGoalApiTeamSquad(teamId) : Promise.resolve([]),
    enCandidates[0]
      ? fetchSportsDbTeamSquad(enCandidates[0])
      : Promise.resolve([]),
  ]);

  let finalTsdb = tsdbSquad;
  if (finalTsdb.length === 0 && enCandidates[1]) {
    finalTsdb = await fetchSportsDbTeamSquad(enCandidates[1]);
  }

  const merged = deduplicateAndSortPlayers([...finalTsdb, ...goalPlayers]);
  const enriched = await enrichArabicNames(merged);
  if (enriched.length > 0) {
    squadCache.set(cacheKey, { ts: Date.now(), items: enriched });
  }
  return enriched;
}

export async function resolveLineupPlayerPhotos(opts: {
  players: Array<{ id: string; name: string; number?: string }>;
  teamId?: string;
  teamName?: string;
  teamNameEn?: string;
}): Promise<Record<string, string>> {
  const players = (opts.players || []).slice(0, 15).filter((p) => p?.id && p?.name?.trim());
  if (players.length === 0) return {};

  const result: Record<string, string> = {};

  // Helper to match a lineup player against a list of PlayerPhotoItems
  const matchFromList = (
    playerName: string,
    playerNumber: string | undefined,
    pool: PlayerPhotoItem[]
  ): PlayerPhotoItem | undefined => {
    if (!pool.length) return undefined;
    const normAr = normalizeArabicKey(playerName);
    const aliasEn = ARABIC_PLAYER_ALIAS[normAr] || '';
    const normEn = normalizePersonKey(aliasEn || playerName);
    const enTokens = normEn.split(' ').filter((t) => t.length >= 3);
    const lastEnToken = enTokens[enTokens.length - 1] || '';
    const arTokens = normAr.split(' ').filter((t) => t.length >= 3);
    const lastArToken = arTokens[arTokens.length - 1] || '';

    // 1. Exact English or Arabic name match
    const exact = pool.find((item) => {
      const itemEn = normalizePersonKey(item.name);
      const itemAr = normalizeArabicKey(item.nameAr || '');
      if (normEn && itemEn === normEn) return true;
      if (normAr && itemAr && itemAr === normAr) return true;
      return false;
    });
    if (exact?.imageUrl) return exact;

    // 2. Last-name / substring token match
    const tokenMatch = pool.find((item) => {
      const itemEn = normalizePersonKey(item.name);
      const itemAr = normalizeArabicKey(item.nameAr || '');
      if (lastEnToken && itemEn.includes(lastEnToken)) return true;
      if (lastArToken && itemAr && itemAr.includes(lastArToken)) return true;
      return false;
    });
    if (tokenMatch?.imageUrl) return tokenMatch;

    // 3. Unique jersey number fallback inside the same team squad
    if (playerNumber) {
      const cleanNum = String(playerNumber).trim();
      const numMatches = pool.filter((item) => String(item.number || '').trim() === cleanNum);
      if (numMatches.length === 1 && numMatches[0].imageUrl) {
        return numMatches[0];
      }
    }

    return undefined;
  };

  // Step 1: Instant match against Curated Cutout Stars first
  for (const pl of players) {
    const curated = matchFromList(pl.name, undefined, CURATED_FEATURED_STARS);
    if (curated?.imageUrl) {
      result[pl.id] = curated.imageUrl;
    }
  }

  // Step 2: Fetch team squad photos once and match remaining slots
  const remainingAfterCurated = players.filter((p) => !result[p.id]);
  if (
    remainingAfterCurated.length > 0 &&
    (opts.teamId || opts.teamName || opts.teamNameEn)
  ) {
    try {
      const squadPhotos = await getTeamPlayerPhotos({
        teamId: opts.teamId,
        teamName: opts.teamName,
        teamNameEn: opts.teamNameEn,
      });
      for (const pl of remainingAfterCurated) {
        const hit = matchFromList(pl.name, pl.number, squadPhotos);
        if (hit?.imageUrl) {
          result[pl.id] = hit.imageUrl;
        }
      }
    } catch {
      // Continue to individual player search fallback
    }
  }

  // Step 3: Individual search for any remaining players (bounded concurrency = 4)
  const stillMissing = players.filter((p) => !result[p.id]);
  const concurrency = 4;
  for (let i = 0; i < stillMissing.length; i += concurrency) {
    const batch = stillMissing.slice(i, i + concurrency);
    await Promise.all(
      batch.map(async (pl) => {
        try {
          const items = await searchPlayerPhotos(pl.name);
          const best =
            matchFromList(pl.name, undefined, items) ||
            items.find((it) => it.isCutout && it.imageUrl) ||
            items.find((it) => Boolean(it.imageUrl));
          if (best?.imageUrl) {
            result[pl.id] = best.imageUrl;
          }
        } catch {
          // Skip individual failures gracefully
        }
      })
    );
  }

  return result;
}
