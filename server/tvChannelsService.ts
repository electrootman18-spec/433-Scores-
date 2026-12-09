export interface TvChannelItem {
  name: string;
  nameEn?: string;
  network: string;
  accentColor: string;
  isExactChannel: boolean;
  region?: string;
  commentator?: string;
}

export interface TvChannelFixtureInput {
  leagueName: string;
  leagueNameEn?: string;
  leagueCountry: string;
  leagueCountryEn?: string;
  homeTeam: string;
  homeTeamEn?: string;
  awayTeam: string;
  awayTeamEn?: string;
  kickoffIso?: string;
  tvChannels?: TvChannelItem[];
}

interface LiveChannelRecord {
  homeRaw: string;
  awayRaw: string;
  homeNorm: string;
  awayNorm: string;
  channels: TvChannelItem[];
}

const LIVE_CHANNELS_TTL_MS = 10 * 60 * 1000;
const liveDateCache = new Map<string, { ts: number; records: LiveChannelRecord[] }>();
const liveDateInFlight = new Map<string, Promise<LiveChannelRecord[]>>();

const NETWORK_COLORS: Record<string, string> = {
  'beIN SPORTS': '#7c3aed',
  Arryadia: '#dc2626',
  SSC: '#10b981',
  'ON Sport': '#0ea5e9',
  'AD Sports': '#f59e0b',
  Alkass: '#06b6d4',
  'Dubai Sports': '#3b82f6',
  MBC: '#ec4899',
  Shahid: '#14b8a6',
  STARZPLAY: '#f97316',
  Watania: '#ef4444',
  ENTV: '#22c55e',
  'Al Iraqiya': '#10b981',
  'Jordan Sport': '#e11d48',
  'Kuwait Sport': '#2563eb',
  'Oman Sport': '#ef4444',
  'Canal+': '#a1a1aa',
  DAZN: '#eab308',
  Other: '#f59e0b',
};

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeArabicMatchName(value?: string): string {
  if (!value) return '';
  return value
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/[ىئ]/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/[^\u0600-\u06FFa-zA-Z0-9\s]/g, ' ')
    .toLowerCase()
    .replace(/\b(نادي|فريق|اتحاد|شباب|رياضي|الرياضي|كرة|قدم|fc|sc|cf|ac|club|sporting)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripAlPrefix(token: string): string {
  if (token.startsWith('ال') && token.length >= 4) {
    return token.slice(2);
  }
  return token;
}

function tokenizeArabicName(norm: string): string[] {
  return norm
    .split(' ')
    .map((t) => stripAlPrefix(t.trim()))
    .filter((t) => t.length >= 2);
}

function scoreArabicTeamSimilarity(aNorm: string, bNorm: string): number {
  if (!aNorm || !bNorm) return 0;
  if (aNorm === bNorm) return 100;

  const aCompact = aNorm.replace(/\s+/g, '');
  const bCompact = bNorm.replace(/\s+/g, '');
  if (aCompact === bCompact) return 96;

  if (
    (aCompact.length >= 4 && bCompact.includes(aCompact)) ||
    (bCompact.length >= 4 && aCompact.includes(bCompact))
  ) {
    const ratio = Math.min(aCompact.length, bCompact.length) / Math.max(aCompact.length, bCompact.length);
    if (ratio >= 0.5) return 86;
  }

  const ta = tokenizeArabicName(aNorm);
  const tb = tokenizeArabicName(bNorm);
  if (ta.length === 0 || tb.length === 0) return 0;

  let hits = 0;
  for (const x of ta) {
    if (
      tb.some(
        (y) =>
          x === y ||
          (x.length >= 4 && y.length >= 4 && (x.includes(y) || y.includes(x))) ||
          (x.length >= 5 && y.length >= 5 && x.slice(0, 4) === y.slice(0, 4))
      )
    ) {
      hits++;
    }
  }
  if (hits === 0) return 0;
  return Math.round((hits / Math.max(ta.length, tb.length)) * 84);
}

function normalizeSingleChannel(raw: string): TvChannelItem | null {
  const cleaned = decodeHtmlEntities(raw).replace(/^القناة\s*[:：]\s*/i, '').trim();
  if (!cleaned || cleaned.length < 2) return null;

  // Normalize beIN Sports Arabic & English variants
  const beinArMatch = cleaned.match(
    /(?:بي|بى)\s*(?:إن|ان|أن)\s*سبورت(?:س)?\s*(?:الإخبارية|الاخبارية|المفتوحة|ا?كسترا|إكسترا|بريميوم|ماكس|AFC|XTRA|MAX|PREMIUM|NEWS)?\s*(\d+)?\s*(HD|4K)?/i
  );
  if (beinArMatch || /bein\s*sports?/i.test(cleaned)) {
    const isNews = /(?:إخبارية|اخبارية|news)/i.test(cleaned);
    const isFree = /(?:مفتوحة|المفتوحة|free|fta)/i.test(cleaned);
    const isXtra = /(?:اكسترا|إكسترا|xtra)/i.test(cleaned);
    const isMax = /(?:ماكس|max)/i.test(cleaned);
    const isAfc = /afc/i.test(cleaned);
    const isEnglish = /(?:english|انجليزي|إنجليزي)/i.test(cleaned);
    const isFrench = /(?:french|فرنسي)/i.test(cleaned);
    const numMatch = cleaned.match(/\b(\d{1,2})\b/);
    const num = numMatch ? numMatch[1] : '';
    const is4k = /4k/i.test(cleaned);

    let label = 'beIN SPORTS';
    if (isNews) label = 'beIN SPORTS NEWS';
    else if (isFree) label = 'beIN SPORTS المفتوحة';
    else if (isAfc) label = `beIN SPORTS AFC${num ? ` ${num}` : ''}`;
    else if (isXtra) label = `beIN SPORTS XTRA${num ? ` ${num}` : ''}`;
    else if (isMax) label = `beIN SPORTS MAX${num ? ` ${num}` : ''}`;
    else if (isEnglish) label = `beIN SPORTS EN${num ? ` ${num}` : ''}`;
    else if (isFrench) label = `beIN SPORTS FR${num ? ` ${num}` : ''}`;
    else if (is4k) label = 'beIN SPORTS 4K';
    else if (num) label = `beIN SPORTS ${num} HD`;

    return {
      name: label,
      nameEn: label.replace('المفتوحة', 'FTA'),
      network: 'beIN SPORTS',
      accentColor: NETWORK_COLORS['beIN SPORTS'],
      isExactChannel: true,
      region: 'الشرق الأوسط وشمال إفريقيا',
    };
  }

  // ON Time Sports / ON Sport
  if (/on\s*(?:time\s*)?sport|اون\s*(?:تايم\s*)?سبورت|أون\s*(?:تايم\s*)?سبورت/i.test(cleaned)) {
    const isMax = /max|ماكس/i.test(cleaned);
    const numMatch = cleaned.match(/\b(\d)\b/);
    const label = isMax
      ? 'ON Sport MAX'
      : numMatch
      ? `ON Time Sports ${numMatch[1]}`
      : 'ON Time Sports';
    return {
      name: label,
      nameEn: label,
      network: 'ON Sport',
      accentColor: NETWORK_COLORS['ON Sport'],
      isExactChannel: true,
      region: 'مصر',
    };
  }

  // SSC Sports
  if (/\bssc\b|إس إس سي|اس اس سي/i.test(cleaned)) {
    const isExtra = /extra|اكسترا|إكسترا/i.test(cleaned);
    const numMatch = cleaned.match(/\b(\d)\b/);
    const label = isExtra
      ? `SSC EXTRA ${numMatch ? numMatch[1] : '1'} HD`
      : numMatch
      ? `SSC ${numMatch[1]} HD`
      : 'SSC SPORTS';
    return {
      name: label,
      nameEn: label,
      network: 'SSC',
      accentColor: NETWORK_COLORS.SSC,
      isExactChannel: true,
      region: 'السعودية',
    };
  }

  // Arryadia Morocco
  if (/arryadia|الرياضية\s*المغربية|المغربية\s*الرياضية/i.test(cleaned)) {
    const isTnt = /tnt|أرضية|ارضية/i.test(cleaned);
    return {
      name: isTnt ? 'الرياضية المغربية (TNT)' : 'الرياضية المغربية',
      nameEn: isTnt ? 'Arryadia TNT' : 'Arryadia',
      network: 'Arryadia',
      accentColor: NETWORK_COLORS.Arryadia,
      isExactChannel: true,
      region: 'المغرب',
    };
  }

  // Abu Dhabi Sports
  if (/ad\s*sports?|أبو\s*ظبي|ابو\s*ظبي/i.test(cleaned)) {
    const numMatch = cleaned.match(/\b(\d)\b/);
    const isPremium = /premium|بريميوم/i.test(cleaned);
    const label = isPremium
      ? `أبوظبي الرياضية بريميوم ${numMatch ? numMatch[1] : '1'}`
      : `أبوظبي الرياضية${numMatch ? ` ${numMatch[1]}` : ''}`;
    return {
      name: label,
      nameEn: isPremium
        ? `AD Sports Premium ${numMatch ? numMatch[1] : '1'}`
        : `AD Sports${numMatch ? ` ${numMatch[1]}` : ''}`,
      network: 'AD Sports',
      accentColor: NETWORK_COLORS['AD Sports'],
      isExactChannel: true,
      region: 'الإمارات',
    };
  }

  // Alkass
  if (/alkass|الكأس|الكاس/i.test(cleaned)) {
    const numMatch = cleaned.match(/\b(\d)\b/);
    const label = `قنوات الكأس${numMatch ? ` ${numMatch[1]} HD` : ''}`;
    return {
      name: label,
      nameEn: `Alkass${numMatch ? ` ${numMatch[1]} HD` : ''}`,
      network: 'Alkass',
      accentColor: NETWORK_COLORS.Alkass,
      isExactChannel: true,
      region: 'قطر',
    };
  }

  // Dubai Sports
  if (/dubai\s*sports?|دبي\s*الرياضية/i.test(cleaned)) {
    const numMatch = cleaned.match(/\b(\d)\b/);
    return {
      name: `دبي الرياضية${numMatch ? ` ${numMatch[1]}` : ''}`,
      nameEn: `Dubai Sports${numMatch ? ` ${numMatch[1]}` : ''}`,
      network: 'Dubai Sports',
      accentColor: NETWORK_COLORS['Dubai Sports'],
      isExactChannel: true,
      region: 'الإمارات',
    };
  }

  // MBC / Shahid / STARZPLAY
  if (/mbc/i.test(cleaned)) {
    return {
      name: cleaned,
      nameEn: cleaned,
      network: 'MBC',
      accentColor: NETWORK_COLORS.MBC,
      isExactChannel: true,
    };
  }
  if (/shahid|شاهد/i.test(cleaned)) {
    return {
      name: 'شاهد VIP',
      nameEn: 'Shahid VIP',
      network: 'Shahid',
      accentColor: NETWORK_COLORS.Shahid,
      isExactChannel: true,
    };
  }
  if (/starzplay|ستارز\s*بلاي/i.test(cleaned)) {
    return {
      name: 'STARZPLAY',
      nameEn: 'STARZPLAY',
      network: 'STARZPLAY',
      accentColor: NETWORK_COLORS.STARZPLAY,
      isExactChannel: true,
    };
  }
  if (/ثمانية|thmanyah/i.test(cleaned)) {
    return {
      name: 'ثمانية',
      nameEn: 'Thmanyah',
      network: 'SSC',
      accentColor: NETWORK_COLORS.SSC,
      isExactChannel: true,
      region: 'السعودية',
    };
  }

  return {
    name: cleaned,
    nameEn: cleaned,
    network: 'Other',
    accentColor: NETWORK_COLORS.Other,
    isExactChannel: true,
  };
}

function parseChannelList(rawChannelText: string): TvChannelItem[] {
  const parts = rawChannelText
    .split(/[،,/|+]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const out: TvChannelItem[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    const item = normalizeSingleChannel(part);
    if (!item) continue;
    const key = item.name.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(item);
    }
  }
  return out;
}

async function fetchYallaKoraChannelsForDate(isoDate: string): Promise<LiveChannelRecord[]> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return [];

  const cached = liveDateCache.get(isoDate);
  if (cached && Date.now() - cached.ts < LIVE_CHANNELS_TTL_MS) {
    return cached.records;
  }

  const existing = liveDateInFlight.get(isoDate);
  if (existing) return existing;

  const task = (async () => {
    try {
      const [yyyy, mm, dd] = isoDate.split('-');
      const url = `https://www.yallakora.com/match-center?date=${Number(mm)}/${Number(dd)}/${yyyy}`;
      const res = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'Accept-Language': 'ar,en;q=0.8',
        },
        signal: AbortSignal.timeout(5500),
      });
      if (!res.ok) return [];
      const html = await res.text();
      const blocks = html.split(/class="item\s+(?:now|future|finish)/);
      const records: LiveChannelRecord[] = [];

      for (let i = 1; i < blocks.length; i++) {
        const block = blocks[i];
        const teams = [
          ...block.matchAll(/class="teams\s+team[AB]"[\s\S]*?<p>([^<]+)<\/p>/g),
        ].map((m) => decodeHtmlEntities(m[1]));
        if (teams.length < 2) continue;

        const chMatch = block.match(/class="channel[^"]*"[^>]*>([^<]+)</);
        const chRaw = chMatch ? decodeHtmlEntities(chMatch[1]) : '';
        if (!chRaw) continue;

        const channels = parseChannelList(chRaw);
        if (channels.length === 0) continue;

        records.push({
          homeRaw: teams[0],
          awayRaw: teams[1],
          homeNorm: normalizeArabicMatchName(teams[0]),
          awayNorm: normalizeArabicMatchName(teams[1]),
          channels,
        });
      }

      liveDateCache.set(isoDate, { ts: Date.now(), records });
      return records;
    } catch {
      return [];
    } finally {
      liveDateInFlight.delete(isoDate);
    }
  })();

  liveDateInFlight.set(isoDate, task);
  return task;
}

const KOOORA_HOME_TTL_MS = 10 * 60 * 1000;
let koooraHomeCache: { ts: number; html: string } | null = null;
let koooraHomeInFlight: Promise<string> | null = null;
const koooraDateCache = new Map<string, { ts: number; records: LiveChannelRecord[] }>();
const koooraDateInFlight = new Map<string, Promise<LiveChannelRecord[]>>();

const ARABIC_MONTH_VARIANTS: Record<number, string[]> = {
  1: ['يناير', 'كانون الثاني'],
  2: ['فبراير', 'شباط'],
  3: ['مارس', 'آذار', 'اذار'],
  4: ['أبريل', 'ابريل', 'نيسان'],
  5: ['مايو', 'أيار', 'ايار'],
  6: ['يونيو', 'حزيران'],
  7: ['يوليو', 'تموز'],
  8: ['أغسطس', 'اغسطس', 'آب', 'اب'],
  9: ['سبتمبر', 'أيلول', 'ايلول'],
  10: ['أكتوبر', 'اكتوبر', 'تشرين الأول'],
  11: ['نوفمبر', 'تشرين الثاني'],
  12: ['ديسمبر', 'كانون الأول'],
};

function cleanCommentatorName(raw: string): string | undefined {
  const cleaned = decodeHtmlEntities(raw)
    .replace(/^المعلق\s*[:：]\s*/i, '')
    .replace(/^التعليق\s*[:：]\s*/i, '')
    .trim();
  if (!cleaned || cleaned.length < 3) return undefined;
  if (/^[-–—_.؟?]+$/.test(cleaned)) return undefined;
  if (/(غير\s*محدد|لم\s*يحدد|غير\s*متوفر|قريبا|قريباً|لا\s*يوجد|مجهول|بدون\s*تعليق)/.test(cleaned)) {
    return undefined;
  }
  return cleaned;
}

function stripHtmlToText(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' '));
}

async function fetchKoooraHomepageHtml(): Promise<string> {
  if (koooraHomeCache && Date.now() - koooraHomeCache.ts < KOOORA_HOME_TTL_MS) {
    return koooraHomeCache.html;
  }
  if (koooraHomeInFlight) return koooraHomeInFlight;

  koooraHomeInFlight = (async () => {
    try {
      const res = await fetch('https://www.kooora.com/', {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'Accept-Language': 'ar,en;q=0.8',
        },
        signal: AbortSignal.timeout(5500),
      });
      if (!res.ok) return '';
      const html = await res.text();
      koooraHomeCache = { ts: Date.now(), html };
      return html;
    } catch {
      return '';
    } finally {
      koooraHomeInFlight = null;
    }
  })();

  return koooraHomeInFlight;
}

function findKoooraDailyArticleHref(homeHtml: string, isoDate: string): string | null {
  if (!homeHtml) return null;
  const [yyyyStr, mmStr, ddStr] = isoDate.split('-');
  const dayNum = Number(ddStr);
  const monthNum = Number(mmStr);
  const yearNum = Number(yyyyStr);
  const monthNames = ARABIC_MONTH_VARIANTS[monthNum] || [];
  if (!dayNum || monthNames.length === 0 || !yearNum) return null;

  const datePatterns = monthNames.map(
    (m) => new RegExp(`(?:^|[^\\d])${dayNum}\\s*[-\\s]+${m}\\s*[-\\s]+${yearNum}`)
  );

  // Scan hrefs in Kooora HTML (decoded) for the daily matches + channels + commentators article
  const allHrefs = new Set<string>();
  for (const m of homeHtml.matchAll(/href="(\/[^"]+\/blt[a-z0-9]+)"/gi)) {
    allHrefs.add(m[1]);
  }

  for (const rawHref of allHrefs) {
    let decoded = rawHref;
    try {
      decoded = decodeURIComponent(rawHref);
    } catch {
      decoded = rawHref;
    }
    const normalized = decoded.replace(/[أإآٱ]/g, 'ا').replace(/[\u064B-\u065F]/g, '');
    const isScheduleArticle =
      normalized.includes('مباريات') &&
      (normalized.includes('القنوات') || normalized.includes('المعلقين'));
    if (!isScheduleArticle) continue;

    const normalizedDateCheck = normalized.replace(/-/g, ' ');
    if (datePatterns.some((re) => re.test(normalizedDateCheck))) {
      return rawHref;
    }
  }

  return null;
}

async function fetchKoooraChannelsForDate(isoDate: string): Promise<LiveChannelRecord[]> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return [];

  const cached = koooraDateCache.get(isoDate);
  if (cached && Date.now() - cached.ts < LIVE_CHANNELS_TTL_MS) {
    return cached.records;
  }

  const existing = koooraDateInFlight.get(isoDate);
  if (existing) return existing;

  const task = (async () => {
    try {
      const homeHtml = await fetchKoooraHomepageHtml();
      const articleHref = findKoooraDailyArticleHref(homeHtml, isoDate);
      if (!articleHref) {
        koooraDateCache.set(isoDate, { ts: Date.now(), records: [] });
        return [];
      }

      const fullUrl = articleHref.startsWith('http')
        ? articleHref
        : `https://www.kooora.com${articleHref}`;
      const res = await fetch(fullUrl, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'Accept-Language': 'ar,en;q=0.8',
        },
        signal: AbortSignal.timeout(5500),
      });
      if (!res.ok) return [];
      const articleHtml = await res.text();
      const records: LiveChannelRecord[] = [];
      let lastRecord: LiveChannelRecord | null = null;

      for (const trMatch of articleHtml.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
        const trInner = trMatch[1];
        const cells = [...trInner.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)]
          .map((c) => stripHtmlToText(c[1]))
          .map((s) => s.trim());

        if (cells.length < 2) continue;

        const rowJoined = cells.join(' ');
        if (
          /شاهد\s*من\s*هنا|اشترك\s*الآن|المباراة.*القنوات|القنوات\s*الناقلة.*التعل/.test(
            rowJoined
          )
        ) {
          lastRecord = null;
          continue;
        }

        // 2-cell continuation row (rowspan for extra channel + commentator on the previous match)
        if (cells.length === 2 && lastRecord) {
          const [chRaw, commRaw] = cells;
          const channels = parseChannelList(chRaw);
          if (channels.length > 0) {
            const commentator = cleanCommentatorName(commRaw);
            for (const ch of channels) {
              if (commentator) ch.commentator = commentator;
              if (!lastRecord.channels.some((c) => c.name.toLowerCase() === ch.name.toLowerCase())) {
                lastRecord.channels.push(ch);
              }
            }
          }
          continue;
        }

        // Standard 4-cell row: [Match, Kickoff Time, Channel(s), Commentator]
        if (cells.length >= 4) {
          const matchText = cells[0];
          const chRaw = cells[2];
          const commRaw = cells[3];

          const teamParts = matchText
            .split(/\s*(?:-|–|—|×|ضد|\bvs\.?\b)\s*/i)
            .map((p) => p.trim())
            .filter(Boolean);
          if (teamParts.length < 2) continue;

          const channels = parseChannelList(chRaw);
          if (channels.length === 0) continue;

          const commentator = cleanCommentatorName(commRaw);
          if (commentator) {
            for (const ch of channels) {
              ch.commentator = commentator;
            }
          }

          const rec: LiveChannelRecord = {
            homeRaw: teamParts[0],
            awayRaw: teamParts[1],
            homeNorm: normalizeArabicMatchName(teamParts[0]),
            awayNorm: normalizeArabicMatchName(teamParts[1]),
            channels,
          };
          records.push(rec);
          lastRecord = rec;
        }
      }

      koooraDateCache.set(isoDate, { ts: Date.now(), records });
      return records;
    } catch {
      return [];
    } finally {
      koooraDateInFlight.delete(isoDate);
    }
  })();

  koooraDateInFlight.set(isoDate, task);
  return task;
}

function isYouthOrWomenText(text: string): boolean {
  return (
    /\b(u-?1[5-9]|u-?2[0-3]|youth|women|woman|feminin|féminine|femenina|frauen|reserves?|b\s*team)\b/i.test(
      text
    ) || /(تحت\s*\d+|شباب|سيدات|ناشئين|رديف)/.test(text)
  );
}

function findLiveChannelsForFixture(
  fixture: TvChannelFixtureInput,
  records: LiveChannelRecord[]
): TvChannelItem[] {
  if (records.length === 0) return [];
  const fHome = normalizeArabicMatchName(fixture.homeTeam);
  const fAway = normalizeArabicMatchName(fixture.awayTeam);
  if (!fHome || !fAway) return [];

  const fixtureIsYouthOrWomen = isYouthOrWomenText(
    `${fixture.leagueName} ${fixture.leagueNameEn || ''} ${fixture.homeTeam} ${fixture.homeTeamEn || ''} ${fixture.awayTeam} ${fixture.awayTeamEn || ''}`
  );

  let bestScore = 0;
  let bestChannels: TvChannelItem[] = [];

  for (const rec of records) {
    const recIsYouthOrWomen = isYouthOrWomenText(`${rec.homeRaw} ${rec.awayRaw}`);
    if (fixtureIsYouthOrWomen !== recIsYouthOrWomen) continue;

    const directHome = scoreArabicTeamSimilarity(fHome, rec.homeNorm);
    const directAway = scoreArabicTeamSimilarity(fAway, rec.awayNorm);
    const directMin = Math.min(directHome, directAway);
    const directAvg = (directHome + directAway) / 2;

    const swappedHome = scoreArabicTeamSimilarity(fHome, rec.awayNorm);
    const swappedAway = scoreArabicTeamSimilarity(fAway, rec.homeNorm);
    const swappedMin = Math.min(swappedHome, swappedAway);
    const swappedAvg = (swappedHome + swappedAway) / 2;

    const minScore = Math.max(directMin, swappedMin);
    const avgScore = directMin >= swappedMin ? directAvg : swappedAvg;

    if (minScore >= 55 && avgScore >= 68 && avgScore > bestScore) {
      bestScore = avgScore;
      bestChannels = rec.channels;
    }
  }

  return bestChannels;
}

const MOROCCAN_TEAM_PATTERNS = [
  /المغرب|morocco|maroc/i,
  /الرجاء|raja\s*casablanca|raja\s*ca/i,
  /الوداد|wydad/i,
  /الجيش\s*الملكي|as\s*far|far\s*rabat/i,
  /نهضة\s*بركان|rs\s*berkane|berkane/i,
  /الفتح\s*الرباطي|fus\s*rabat/i,
  /المغرب\s*الفاسي|mas\s*fez|maghreb\s*fez/i,
  /اتحاد\s*طنجة|ir\s*tanger/i,
  /حسنية\s*أكادير|hassania\s*agadir/i,
  /أولمبيك\s*آسفي|olympic\s*safi/i,
  /اتحاد\s*تواركة|union\s*touarga/i,
];

function involvesMoroccanTeam(fixture: TvChannelFixtureInput): boolean {
  const combined = `${fixture.homeTeam} ${fixture.homeTeamEn || ''} ${fixture.awayTeam} ${fixture.awayTeamEn || ''}`;
  return MOROCCAN_TEAM_PATTERNS.some((re) => re.test(combined));
}

function makeChannel(
  name: string,
  nameEn: string,
  network: string,
  region?: string
): TvChannelItem {
  return {
    name,
    nameEn,
    network,
    accentColor: NETWORK_COLORS[network] || NETWORK_COLORS.Other,
    isExactChannel: false,
    region,
  };
}

export function resolveCompetitionChannels(fixture: TvChannelFixtureInput): TvChannelItem[] {
  const arName = (fixture.leagueName || '').trim();
  const enName = (fixture.leagueNameEn || '').trim().toLowerCase();
  const arCountry = (fixture.leagueCountry || '').trim();
  const enCountry = (fixture.leagueCountryEn || '').trim().toLowerCase();
  const combined = `${arName} ${enName}`.toLowerCase();
  const moroccanTeam = involvesMoroccanTeam(fixture);

  // Exclude lower divisions, amateur/regional tiers, reserves, youth, and women's leagues from senior top-flight defaults
  const isLowerOrMinorTier =
    /\b(women|woman|feminin|féminine|femenina|frauen|u-?1[5-9]|u-?2[0-3]|youth|reserves?|serie\s*[bcd]|coppa\s*italia\s*serie|ligue\s*2|national\s*[123]|segunda|tercera|primera\s*federaci|rfef|2\.?\s*bundesliga|3\.?\s*liga|regionalliga|oberliga|league\s*one|league\s*two|national\s*league|botola\s*2|division\s*[234]|second\s*division|third\s*division|fourth\s*division|amateur|primavera)\b/i.test(
      enName
    ) ||
    /(سيدات|رديف|شباب|تحت\s*\d+|الدرجة\s*(?:الثانية|الثالثة|الرابعة|الخامسة)|القسم\s*(?:الثاني|الثالث|الرابع)|سيري\s*[بجد]|الهواة|ناشئين)/.test(
      arName
    );

  if (isLowerOrMinorTier) {
    return [];
  }

  // UEFA Club Competitions
  if (
    /champions\s*league|دوري\s*أبطال\s*أوروبا/.test(combined) &&
    !/africa|caf|asia|afc|concacaf|إفريقيا|أفريقيا|آسيا/.test(combined)
  ) {
    return [makeChannel('beIN SPORTS', 'beIN SPORTS', 'beIN SPORTS', 'الشرق الأوسط وشمال إفريقيا')];
  }

  if (/europa\s*league|conference\s*league|uefa\s*super\s*cup|الدوري\s*الأوروبي|دوري\s*المؤتمر\s*الأوروبي|السوبر\s*الأوروبي/.test(combined)) {
    return [makeChannel('beIN SPORTS', 'beIN SPORTS', 'beIN SPORTS', 'الشرق الأوسط وشمال إفريقيا')];
  }

  // CAF / African Competitions
  if (
    /caf\s*champions|caf\s*confederation|caf\s*super|africa\s*cup|afcon|دوري\s*أبطال\s*(?:إفريقيا|أفريقيا)|كأس\s*(?:الكونفدرالية|الاتحاد|الإتحاد)\s*(?:الإفريقية|الأفريقية|الإفريقي|الأفريقي)|كأس\s*أمم\s*(?:إفريقيا|أفريقيا)|السوبر\s*(?:الإفريقي|الأفريقي)|تصفيات\s*(?:إفريقيا|أفريقيا)/.test(
      combined
    )
  ) {
    const list = [makeChannel('beIN SPORTS', 'beIN SPORTS', 'beIN SPORTS', 'الشرق الأوسط وشمال إفريقيا')];
    if (moroccanTeam) {
      list.push(makeChannel('الرياضية المغربية (TNT)', 'Arryadia TNT', 'Arryadia', 'المغرب'));
    }
    return list;
  }

  // Moroccan Competitions (Botola Pro, Throne Cup)
  if (
    enCountry === 'morocco' ||
    arCountry === 'المغرب' ||
    /botola|البطولة\s*(?:الاحترافية|المغربية)|الدوري\s*المغربي|كأس\s*العرش/.test(combined)
  ) {
    return [makeChannel('الرياضية المغربية', 'Arryadia', 'Arryadia', 'المغرب')];
  }

  // England (Premier League, FA Cup, Carabao Cup, Championship)
  if (
    (enCountry === 'england' || arCountry === 'إنجلترا') &&
    /premier\s*league|fa\s*cup|efl\s*cup|carabao|community\s*shield|championship|الدوري\s*الإنجليزي|كأس\s*الاتحاد\s*الإنجليزي|كأس\s*الرابطة\s*الإنجليزية|الدرع\s*الخيرية/.test(
      combined
    )
  ) {
    return [makeChannel('beIN SPORTS', 'beIN SPORTS', 'beIN SPORTS', 'الشرق الأوسط وشمال إفريقيا')];
  }

  // Spain (La Liga, Copa del Rey, Supercopa)
  if (enCountry === 'spain' || arCountry === 'إسبانيا') {
    if (/copa\s*del\s*rey|supercopa|كأس\s*ملك\s*إسبانيا|السوبر\s*الإسباني/.test(combined)) {
      return [
        makeChannel('SSC SPORTS', 'SSC SPORTS', 'SSC', 'الشرق الأوسط وشمال إفريقيا'),
        makeChannel('شاهد VIP', 'Shahid VIP', 'Shahid', 'الشرق الأوسط وشمال إفريقيا'),
      ];
    }
    if (/la\s*liga|laliga|primera\s*divis|الدوري\s*الإسباني/.test(combined)) {
      return [makeChannel('beIN SPORTS', 'beIN SPORTS', 'beIN SPORTS', 'الشرق الأوسط وشمال إفريقيا')];
    }
  }

  // France (Ligue 1, Coupe de France)
  if (
    (enCountry === 'france' || arCountry === 'فرنسا') &&
    /ligue\s*1|coupe\s*de\s*france|trophee\s*des\s*champions|الدوري\s*الفرنسي|كأس\s*فرنسا/.test(combined)
  ) {
    return [makeChannel('beIN SPORTS', 'beIN SPORTS', 'beIN SPORTS', 'الشرق الأوسط وشمال إفريقيا')];
  }

  // Germany (Bundesliga, DFB-Pokal)
  if (enCountry === 'germany' || arCountry === 'ألمانيا') {
    if (/dfb|pokal|كأس\s*ألمانيا/.test(combined)) {
      return [makeChannel('دبي الرياضية', 'Dubai Sports', 'Dubai Sports', 'الشرق الأوسط وشمال إفريقيا')];
    }
    if (/bundesliga|الدوري\s*الألماني/.test(combined) && !/2\.\s*bundesliga|الدرجة\s*الثانية/.test(combined)) {
      return [makeChannel('beIN SPORTS', 'beIN SPORTS', 'beIN SPORTS', 'الشرق الأوسط وشمال إفريقيا')];
    }
  }

  // Italy (Serie A, Coppa Italia, Supercoppa)
  if (enCountry === 'italy' || arCountry === 'إيطاليا') {
    if (/serie\s*a|coppa\s*italia|supercoppa|الدوري\s*الإيطالي|كأس\s*إيطاليا|السوبر\s*الإيطالي/.test(combined)) {
      return [
        makeChannel('أبوظبي الرياضية بريميوم', 'AD Sports Premium', 'AD Sports', 'الشرق الأوسط وشمال إفريقيا'),
        makeChannel('STARZPLAY', 'STARZPLAY', 'STARZPLAY', 'الشرق الأوسط وشمال إفريقيا'),
      ];
    }
  }

  // Saudi Arabia (Saudi Pro League, King's Cup, Super Cup)
  if (
    enCountry === 'saudi arabia' ||
    arCountry === 'السعودية' ||
    /saudi\s*pro|roshn|دوري\s*روشن|الدوري\s*السعودي|كأس\s*خادم\s*الحرمين|كأس\s*السوبر\s*السعودي/.test(combined)
  ) {
    return [
      makeChannel('SSC SPORTS', 'SSC SPORTS', 'SSC', 'السعودية'),
      makeChannel('شاهد', 'Shahid', 'Shahid', 'الشرق الأوسط وشمال إفريقيا'),
    ];
  }

  // Egypt (Egyptian Premier League, Egypt Cup)
  if (
    enCountry === 'egypt' ||
    arCountry === 'مصر' ||
    /egyptian\s*premier|الدوري\s*المصري|كأس\s*مصر/.test(combined)
  ) {
    return [makeChannel('ON Time Sports', 'ON Time Sports', 'ON Sport', 'مصر')];
  }

  // UAE
  if (enCountry === 'united arab emirates' || enCountry === 'uae' || arCountry === 'الإمارات') {
    return [
      makeChannel('أبوظبي الرياضية', 'AD Sports', 'AD Sports', 'الإمارات'),
      makeChannel('دبي الرياضية', 'Dubai Sports', 'Dubai Sports', 'الإمارات'),
    ];
  }

  // Qatar
  if (enCountry === 'qatar' || arCountry === 'قطر') {
    return [
      makeChannel('قنوات الكأس', 'Alkass Sports', 'Alkass', 'قطر'),
      makeChannel('beIN SPORTS', 'beIN SPORTS', 'beIN SPORTS', 'قطر'),
    ];
  }

  // Tunisia
  if (enCountry === 'tunisia' || arCountry === 'تونس') {
    return [
      makeChannel('الوطنية التونسية', 'Watania TV', 'Watania', 'تونس'),
      makeChannel('قنوات الكأس', 'Alkass Sports', 'Alkass', 'الشرق الأوسط وشمال إفريقيا'),
    ];
  }

  // Algeria
  if (enCountry === 'algeria' || arCountry === 'الجزائر') {
    return [makeChannel('التلفزيون الجزائري', 'ENTV Sports', 'ENTV', 'الجزائر')];
  }

  // Iraq
  if (enCountry === 'iraq' || arCountry === 'العراق') {
    return [makeChannel('العراقية الرياضية', 'Al Iraqiya Sports', 'Al Iraqiya', 'العراق')];
  }

  // Jordan
  if (enCountry === 'jordan' || arCountry === 'الأردن') {
    return [makeChannel('الأردن الرياضية', 'Jordan Sports', 'Jordan Sport', 'الأردن')];
  }

  // Kuwait / Oman
  if (enCountry === 'kuwait' || arCountry === 'الكويت') {
    return [makeChannel('الكويت الرياضية', 'Kuwait Sport', 'Kuwait Sport', 'الكويت')];
  }
  if (enCountry === 'oman' || arCountry === 'عمان') {
    return [makeChannel('عمان الرياضية', 'Oman Sports', 'Oman Sport', 'عمان')];
  }

  // AFC / Asian Club & National Competitions
  if (
    /afc\s*champions|asian\s*cup|دوري\s*أبطال\s*آسيا|كأس\s*آسيا|كأس\s*الخليج/.test(combined)
  ) {
    return [
      makeChannel('beIN SPORTS AFC', 'beIN SPORTS AFC', 'beIN SPORTS', 'الشرق الأوسط وشمال إفريقيا'),
      makeChannel('SSC SPORTS', 'SSC SPORTS', 'SSC', 'السعودية'),
      makeChannel('قنوات الكأس', 'Alkass Sports', 'Alkass', 'قطر'),
    ];
  }

  // International Major Tournaments (World Cup, Euro, Copa America, Nations League, Arab Cup, Club World Cup)
  if (
    /world\s*cup|euro\s*20|european\s*championship|nations\s*league|copa\s*america|arab\s*cup|كأس\s*العالم|يورو|دوري\s*الأمم\s*الأوروبية|كوبا\s*أمريكا|كأس\s*العرب/.test(
      combined
    )
  ) {
    const list = [makeChannel('beIN SPORTS', 'beIN SPORTS', 'beIN SPORTS', 'الشرق الأوسط وشمال إفريقيا')];
    if (moroccanTeam) {
      list.push(makeChannel('الرياضية المغربية (TNT)', 'Arryadia TNT', 'Arryadia', 'المغرب'));
    }
    return list;
  }

  // Portugal / Netherlands / Turkey / Scotland / Libertadores
  if (
    ((enCountry === 'netherlands' || arCountry === 'هولندا') && /eredivisie|الدوري\s*الهولندي/.test(combined)) ||
    ((enCountry === 'turkey' || arCountry === 'تركيا') && /super\s*lig|süper\s*lig|الدوري\s*التركي/.test(combined)) ||
    ((enCountry === 'scotland' || arCountry === 'إسكتلندا' || arCountry === 'اسكتلندا') && /premiership|الدوري\s*الإسكتلندي/.test(combined))
  ) {
    return [makeChannel('beIN SPORTS', 'beIN SPORTS', 'beIN SPORTS', 'الشرق الأوسط وشمال إفريقيا')];
  }

  if (
    ((enCountry === 'portugal' || arCountry === 'البرتغال') && /primeira\s*liga|liga\s*portugal|الدوري\s*البرتغالي/.test(combined)) ||
    /libertadores|sudamericana|كوبا\s*ليبرتادوريس/.test(combined)
  ) {
    return [makeChannel('SSC / شاهد', 'SSC / Shahid', 'SSC', 'الشرق الأوسط وشمال إفريقيا')];
  }

  // International Friendly involving Morocco
  if (moroccanTeam && /friendly|ودية|مباريات\s*ودية/.test(combined)) {
    return [makeChannel('الرياضية المغربية', 'Arryadia', 'Arryadia', 'المغرب')];
  }

  return [];
}

function isNearTodayIsoDate(isoDate: string): boolean {
  const ts = Date.parse(`${isoDate}T12:00:00Z`);
  if (!Number.isFinite(ts)) return false;
  const diffDays = Math.abs(ts - Date.now()) / (24 * 60 * 60 * 1000);
  return diffDays <= 4;
}

function mergeChannelLists(
  primary: TvChannelItem[],
  secondary: TvChannelItem[]
): TvChannelItem[] {
  const out: TvChannelItem[] = primary.map((c) => ({ ...c }));
  for (const ch of secondary) {
    const existing = out.find((c) => c.name.toLowerCase() === ch.name.toLowerCase());
    if (existing) {
      if (!existing.commentator && ch.commentator) {
        existing.commentator = ch.commentator;
      }
    } else {
      out.push({ ...ch });
    }
  }
  return out;
}

export async function enrichFixturesWithTvChannels<T extends TvChannelFixtureInput>(
  fixtures: T[],
  options?: { fetchLive?: boolean }
): Promise<T[]> {
  if (!Array.isArray(fixtures) || fixtures.length === 0) return fixtures;

  const shouldFetchLive = options?.fetchLive !== false;
  const koooraRecordsByDate = new Map<string, LiveChannelRecord[]>();
  const yallaRecordsByDate = new Map<string, LiveChannelRecord[]>();

  if (shouldFetchLive) {
    const uniqueDates: string[] = [];
    for (const fx of fixtures) {
      const isoDate = typeof fx.kickoffIso === 'string' ? fx.kickoffIso.slice(0, 10) : '';
      if (isoDate && isNearTodayIsoDate(isoDate) && !uniqueDates.includes(isoDate)) {
        uniqueDates.push(isoDate);
      }
      if (uniqueDates.length >= 3) break;
    }

    if (uniqueDates.length > 0) {
      const results = await Promise.all(
        uniqueDates.map(async (d) => {
          const [koooraRecs, yallaRecs] = await Promise.all([
            fetchKoooraChannelsForDate(d),
            fetchYallaKoraChannelsForDate(d),
          ]);
          return [d, koooraRecs, yallaRecs] as const;
        })
      );
      for (const [d, kRecs, yRecs] of results) {
        koooraRecordsByDate.set(d, kRecs);
        yallaRecordsByDate.set(d, yRecs);
      }
    }
  }

  return fixtures.map((fx) => {
    const isoDate = typeof fx.kickoffIso === 'string' ? fx.kickoffIso.slice(0, 10) : '';
    const kRecords = isoDate ? koooraRecordsByDate.get(isoDate) || [] : [];
    const yRecords = isoDate ? yallaRecordsByDate.get(isoDate) || [] : [];

    const koooraChannels = findLiveChannelsForFixture(fx, kRecords);
    const yallaChannels = findLiveChannelsForFixture(fx, yRecords);
    const liveChannels = mergeChannelLists(koooraChannels, yallaChannels);
    const compChannels = resolveCompetitionChannels(fx);

    let finalChannels: TvChannelItem[] = [];
    if (liveChannels.length > 0) {
      finalChannels = [...liveChannels];
      // Add Arryadia TNT if Moroccan team plays in a continental match alongside live beIN channel
      if (
        involvesMoroccanTeam(fx) &&
        compChannels.some((c) => c.network === 'Arryadia') &&
        !finalChannels.some((c) => c.network === 'Arryadia')
      ) {
        const arryadia = compChannels.find((c) => c.network === 'Arryadia');
        if (arryadia) finalChannels.push(arryadia);
      }
    } else if (compChannels.length > 0) {
      finalChannels = compChannels;
    }

    if (finalChannels.length === 0) {
      return fx;
    }
    return {
      ...fx,
      tvChannels: finalChannels,
    };
  });
}
