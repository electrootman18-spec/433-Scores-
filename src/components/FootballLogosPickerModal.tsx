import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  Link2,
  Loader2,
  Search,
  Shield,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { useLanguage } from '../i18n';

export type LogoPickerFilterType =
  | 'all'
  | 'clubs'
  | 'national-teams'
  | 'tournaments'
  | 'saved';

export interface FootballLogoEntry {
  id: string;
  name: string;
  nameAr?: string;
  categoryId: string;
  countryNameEn: string;
  countryNameAr: string;
  emoji?: string;
  type: 'national-team' | 'tournament' | 'club';
  thumbUrl: string;
  hiresUrl?: string;
  circularFlagUrl?: string;
  pageUrl: string;
}

interface SavedLogoLink {
  id: string;
  url: string;
  name: string;
  createdAt: number;
}

interface CountryMeta {
  id: string;
  nameEn: string;
  nameAr: string;
  emoji: string;
  count: number;
}

interface MetaResponse {
  ok: boolean;
  totalCount: number;
  nationalTeamsCount: number;
  tournamentsCount: number;
  clubsCount: number;
  countries: CountryMeta[];
}

interface FootballLogosPickerModalProps {
  open: boolean;
  title?: string;
  initialType?: LogoPickerFilterType;
  initialQuery?: string;
  onClose: () => void;
  onSelect: (proxiedLogoUrl: string, item: FootballLogoEntry) => void;
}

const SAVED_LOGO_LINKS_STORAGE_KEY = 'saved_custom_logo_links_v1';
const SAVED_LOGO_LINKS_EVENT = 'saved-logo-links-updated';
const MAX_SAVED_LOGO_LINKS = 100;

function proxyImg(rawUrl: string): string {
  if (!rawUrl) return '';
  if (rawUrl.startsWith('/api/image-proxy')) return rawUrl;
  return `/api/image-proxy?url=${encodeURIComponent(rawUrl)}&format=png`;
}

function normalizeDirectUrl(raw: string): string {
  const trimmed = raw.trim();
  if (/^www\./i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

function extractLogoNameFromUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const lastSeg = segments[segments.length - 1] || '';
    const decoded = decodeURIComponent(lastSeg);
    const withoutExt = decoded.replace(/\.[a-z0-9]{2,5}$/i, '');
    const withoutHash = withoutExt.replace(/[._-][a-f0-9]{6,}$/i, '');
    const cleaned = withoutHash
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleaned.length >= 2 && !/^\d+$/.test(cleaned)) {
      return cleaned.slice(0, 42);
    }
    const host = parsed.hostname.replace(/^www\./i, '');
    return host.slice(0, 42);
  } catch {
    return '';
  }
}

function extractDomainFromUrl(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

function loadSavedLogoLinks(): SavedLogoLink[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SAVED_LOGO_LINKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (entry): entry is SavedLogoLink =>
          Boolean(entry) &&
          typeof entry.url === 'string' &&
          /^https?:\/\/.+/i.test(entry.url.trim())
      )
      .map((entry) => ({
        id:
          typeof entry.id === 'string' && entry.id.trim()
            ? entry.id
            : `saved-url-${entry.url}`,
        url: entry.url.trim(),
        name:
          typeof entry.name === 'string' && entry.name.trim()
            ? entry.name.trim()
            : extractLogoNameFromUrl(entry.url.trim()) || 'Logo',
        createdAt:
          typeof entry.createdAt === 'number' ? entry.createdAt : Date.now(),
      }))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, MAX_SAVED_LOGO_LINKS);
  } catch {
    return [];
  }
}

function persistSavedLogoLinks(links: SavedLogoLink[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      SAVED_LOGO_LINKS_STORAGE_KEY,
      JSON.stringify(links.slice(0, MAX_SAVED_LOGO_LINKS))
    );
    window.dispatchEvent(new Event(SAVED_LOGO_LINKS_EVENT));
  } catch {
    // ignore storage quota/privacy errors
  }
}

export const FootballLogosPickerModal: React.FC<
  FootballLogosPickerModalProps
> = ({
  open,
  title,
  initialType = 'all',
  initialQuery = '',
  onClose,
  onSelect,
}) => {
  const { isFr, tr } = useLanguage();
  const [filterType, setFilterType] =
    useState<LogoPickerFilterType>(initialType);
  const [country, setCountry] = useState<string>('all');
  const [query, setQuery] = useState<string>(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState<string>(initialQuery);

  const [meta, setMeta] = useState<MetaResponse | null>(null);
  const [items, setItems] = useState<FootballLogoEntry[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [hasMore, setHasMore] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [resolvingKey, setResolvingKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [showUrlBar, setShowUrlBar] = useState<boolean>(false);
  const [directUrl, setDirectUrl] = useState<string>('');
  const [directLabel, setDirectLabel] = useState<string>('');
  const [directUrlError, setDirectUrlError] = useState<string | null>(null);
  const [justSavedToast, setJustSavedToast] = useState<boolean>(false);
  const [savedLinks, setSavedLinks] = useState<SavedLogoLink[]>(() =>
    loadSavedLogoLinks()
  );

  const searchInputRef = useRef<HTMLInputElement>(null);
  const urlInputRef = useRef<HTMLInputElement>(null);

  // Keep saved links synced across modal instances & browser tabs
  useEffect(() => {
    const sync = () => setSavedLinks(loadSavedLogoLinks());
    window.addEventListener(SAVED_LOGO_LINKS_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(SAVED_LOGO_LINKS_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  // Sync props when opened
  useEffect(() => {
    if (!open) return;
    setFilterType(initialType);
    setCountry('all');
    setQuery(initialQuery);
    setDebouncedQuery(initialQuery);
    setErrorMsg(null);
    setShowUrlBar(false);
    setDirectUrl('');
    setDirectLabel('');
    setDirectUrlError(null);
    setJustSavedToast(false);
    setSavedLinks(loadSavedLogoLinks());
    const t = setTimeout(() => searchInputRef.current?.focus(), 120);
    return () => clearTimeout(t);
  }, [open, initialType, initialQuery]);

  // Debounce search query
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query.trim()), 260);
    return () => clearTimeout(t);
  }, [query]);

  // Fetch countries & counts once
  useEffect(() => {
    if (!open || meta) return;
    fetch('/api/football-logos/meta')
      .then((r) => r.json())
      .then((data: MetaResponse) => {
        if (data.ok) setMeta(data);
      })
      .catch(() => {});
  }, [open, meta]);

  // Fetch browse results on filter change
  useEffect(() => {
    if (!open) return;
    if (filterType === 'saved') {
      setLoading(false);
      setErrorMsg(null);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setErrorMsg(null);

    const qs = new URLSearchParams({
      type: filterType,
      country: filterType === 'tournaments' ? 'all' : country,
      q: debouncedQuery,
      limit: '36',
      offset: '0',
    });

    fetch(`/api/football-logos/browse?${qs.toString()}`, {
      signal: controller.signal,
    })
      .then((r) => r.json())
      .then((data) => {
        if (!data.ok) {
          setErrorMsg(
            data.message ||
              tr('تعذر تحميل الشعارات.', 'Impossible de charger les logos.')
          );
          setItems([]);
          setTotal(0);
          setHasMore(false);
        } else {
          setItems(data.items || []);
          setTotal(data.total || 0);
          setHasMore(Boolean(data.hasMore));
        }
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') {
          setErrorMsg(
            tr(
              'تعذر الاتصال بمكتبة الشعارات.',
              'Erreur de connexion au catalogue.'
            )
          );
        }
      })
      .finally(() => setLoading(false));

    return () => controller.abort();
  }, [open, filterType, country, debouncedQuery]);

  const matchingSavedLinks = useMemo(() => {
    const q = debouncedQuery.toLowerCase();
    if (!q) return savedLinks;
    return savedLinks.filter(
      (s) =>
        s.name.toLowerCase().includes(q) || s.url.toLowerCase().includes(q)
    );
  }, [savedLinks, debouncedQuery]);

  const upsertSavedLink = useCallback(
    (normalizedUrl: string, customName: string): SavedLogoLink => {
      const current = loadSavedLogoLinks();
      const existing = current.find((entry) => entry.url === normalizedUrl);
      const fallbackName =
        extractLogoNameFromUrl(normalizedUrl) ||
        tr('شعار محفوظ', 'Logo enregistré');
      const finalName =
        customName.trim() || existing?.name || fallbackName;
      const savedEntry: SavedLogoLink = {
        id: existing?.id || `saved-url-${Date.now()}`,
        url: normalizedUrl,
        name: finalName,
        createdAt: Date.now(),
      };
      const next = [
        savedEntry,
        ...current.filter((entry) => entry.url !== normalizedUrl),
      ].slice(0, MAX_SAVED_LOGO_LINKS);
      persistSavedLogoLinks(next);
      setSavedLinks(next);
      return savedEntry;
    },
    [tr]
  );

  const handleDeleteSavedLink = (id: string) => {
    const current = loadSavedLogoLinks();
    const next = current.filter((entry) => entry.id !== id);
    persistSavedLogoLinks(next);
    setSavedLinks(next);
  };

  const handleSelectSavedLink = (saved: SavedLogoLink) => {
    const proxied = proxyImg(saved.url);
    onSelect(proxied, {
      id: saved.id,
      name: saved.name,
      nameAr: saved.name,
      categoryId: 'saved',
      countryNameEn: extractDomainFromUrl(saved.url) || 'Saved Link',
      countryNameAr: extractDomainFromUrl(saved.url) || 'رابط محفوظ',
      type: 'club',
      thumbUrl: saved.url,
      hiresUrl: saved.url,
      pageUrl: saved.url,
    });
    onClose();
  };

  const handleLoadMore = async () => {
    if (loadingMore || !hasMore || filterType === 'saved') return;
    setLoadingMore(true);
    try {
      const qs = new URLSearchParams({
        type: filterType,
        country: filterType === 'tournaments' ? 'all' : country,
        q: debouncedQuery,
        limit: '36',
        offset: String(items.length),
      });
      const r = await fetch(`/api/football-logos/browse?${qs.toString()}`);
      const data = await r.json();
      if (data.ok && Array.isArray(data.items)) {
        setItems((prev) => [...prev, ...data.items]);
        setHasMore(Boolean(data.hasMore));
      }
    } catch {
      // ignore load-more errors
    } finally {
      setLoadingMore(false);
    }
  };

  const handlePickItem = async (item: FootballLogoEntry) => {
    const itemKey = `${item.categoryId}:${item.id}`;
    if (resolvingKey) return;
    if (item.type === 'national-team' && item.circularFlagUrl) {
      onSelect(proxyImg(item.circularFlagUrl), item);
      onClose();
      return;
    }
    if (item.hiresUrl) {
      onSelect(proxyImg(item.hiresUrl), item);
      onClose();
      return;
    }

    setResolvingKey(itemKey);
    try {
      const qs = new URLSearchParams({
        categoryId: item.categoryId,
        id: item.id,
      });
      const r = await fetch(`/api/football-logos/resolve?${qs.toString()}`);
      const data = await r.json();
      const chosenUrl = data.hiresUrl || data.thumbUrl || item.thumbUrl;
      onSelect(proxyImg(chosenUrl), item);
      onClose();
    } catch {
      onSelect(proxyImg(item.thumbUrl), item);
      onClose();
    } finally {
      setResolvingKey(null);
    }
  };

  const validateDirectUrl = (): string | null => {
    const normalized = normalizeDirectUrl(directUrl);
    if (!/^https?:\/\/.+/i.test(normalized)) {
      setDirectUrlError(
        tr(
          'أدخل رابط صورة صحيح يبدأ بـ https://',
          'Entrez un lien image valide commençant par https://'
        )
      );
      return null;
    }
    setDirectUrlError(null);
    return normalized;
  };

  const handleSaveDirectUrlOnly = () => {
    const normalized = validateDirectUrl();
    if (!normalized) return;
    upsertSavedLink(normalized, directLabel);
    setDirectUrl('');
    setDirectLabel('');
    setJustSavedToast(true);
    setTimeout(() => setJustSavedToast(false), 2200);
  };

  const handleApplyDirectUrl = () => {
    const normalized = validateDirectUrl();
    if (!normalized) return;
    const saved = upsertSavedLink(normalized, directLabel);
    handleSelectSavedLink(saved);
  };

  if (!open) return null;

  const tabs: Array<{
    id: LogoPickerFilterType;
    label: string;
    count?: number;
    icon: React.ReactNode;
  }> = [
    {
      id: 'all',
      label: tr('الكل', 'Tous'),
      count: meta?.totalCount,
      icon: <Check className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'clubs',
      label: tr('الأندية', 'Clubs'),
      count: meta?.clubsCount,
      icon: <Shield className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'national-teams',
      label: tr('المنتخبات', 'Sélections'),
      count: meta?.nationalTeamsCount,
      icon: <Users className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'tournaments',
      label: tr('البطولات', 'Compétitions'),
      count: meta?.tournamentsCount,
      icon: <Trophy className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'saved',
      label: tr('المحفوظة', 'Enregistrés'),
      count: savedLinks.length,
      icon: <Bookmark className="w-3.5 h-3.5 shrink-0" />,
    },
  ];

  const getTypeBadge = (t: FootballLogoEntry['type']) => {
    if (t === 'national-team') {
      return {
        label: tr('منتخب', 'Sélection'),
        cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
      };
    }
    if (t === 'tournament') {
      return {
        label: tr('بطولة', 'Compétition'),
        cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      };
    }
    return {
      label: tr('نادي', 'Club'),
      cls: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    };
  };

  const showSavedAtTopOfAll =
    filterType === 'all' && country === 'all' && matchingSavedLinks.length > 0;

  const displayedTotal =
    filterType === 'saved'
      ? matchingSavedLinks.length
      : total + (showSavedAtTopOfAll ? matchingSavedLinks.length : 0);

  const normalizedPreviewUrl = normalizeDirectUrl(directUrl);
  const isPreviewUrlValid = /^https?:\/\/.+/i.test(normalizedPreviewUrl);

  const renderSavedCard = (saved: SavedLogoLink) => {
    const domain = extractDomainFromUrl(saved.url);
    return (
      <div
        key={`saved-card:${saved.id}`}
        role="button"
        tabIndex={0}
        onClick={() => handleSelectSavedLink(saved)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleSelectSavedLink(saved);
          }
        }}
        className="group relative flex flex-col items-center p-2.5 rounded-2xl border border-amber-500/35 bg-zinc-900/80 hover:border-amber-400 hover:bg-zinc-900 transition-all text-center active:scale-[0.98] cursor-pointer"
      >
        <div className="w-full flex items-center justify-between gap-1 mb-1.5">
          <span className="text-[9px] font-display font-bold px-1.5 py-0.5 rounded-md border bg-amber-500/15 text-amber-300 border-amber-500/35 inline-flex items-center gap-0.5">
            <Bookmark className="w-2.5 h-2.5" />
            <span>{tr('محفوظ', 'Sauvé')}</span>
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleDeleteSavedLink(saved.id);
            }}
            aria-label={tr('حذف الرابط المحفوظ', 'Supprimer le lien enregistré')}
            title={tr('حذف', 'Supprimer')}
            className="w-6 h-6 rounded-lg border border-zinc-800 bg-zinc-950/80 text-zinc-400 hover:text-red-400 hover:border-red-500/40 flex items-center justify-center transition-colors shrink-0"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>

        <div className="w-16 h-16 flex items-center justify-center mb-2 rounded-xl bg-white/95 p-1.5 shadow-inner">
          <img
            src={proxyImg(saved.url)}
            alt={saved.name}
            loading="lazy"
            className="w-full h-full object-contain"
          />
        </div>

        <div className="w-full min-w-0">
          <div className="font-display font-bold text-[11px] text-zinc-100 truncate">
            {saved.name}
          </div>
          <div className="text-[10px] text-zinc-500 truncate mt-0.5" dir="ltr">
            {domain || tr('رابط مباشر', 'Lien direct')}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      dir="ltr"
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[90vh] sm:max-h-[85vh] flex flex-col rounded-t-3xl sm:rounded-3xl border border-zinc-800 bg-zinc-950 text-zinc-100 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 border-b border-zinc-800 bg-zinc-900/70">
          <div className="min-w-0">
            <h3 className="font-display font-bold text-sm sm:text-base text-zinc-100 truncate">
              {title ||
                tr(
                  'مكتبة الشعارات (المنتخبات · الأندية · البطولات)',
                  'Bibliothèque de logos (Sélections · Clubs · Compétitions)'
                )}
            </h3>
            <p className="font-body text-[11px] text-zinc-400 truncate">
              {tr(
                'شعارات PNG شفافة عالية الدقة (700px / 512px) · football-logos.cc و TheSportsDB',
                'Écussons PNG transparents HD (700px / 512px) · football-logos.cc & TheSportsDB'
              )}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setShowUrlBar((v) => {
                  const next = !v;
                  if (next) {
                    setTimeout(() => urlInputRef.current?.focus(), 60);
                  }
                  return next;
                });
              }}
              title={tr(
                'جلب وحفظ شعار من رابط مباشر PNG',
                'Importer et enregistrer un logo PNG par lien'
              )}
              className={`h-10 px-2.5 rounded-xl border text-[11px] font-display font-bold inline-flex items-center gap-1.5 transition-colors ${
                showUrlBar
                  ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:text-white'
              }`}
            >
              <Link2 className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">
                {tr('رابط PNG', 'Lien PNG')}
              </span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={tr('إغلاق', 'Fermer')}
              className="w-10 h-10 rounded-xl border border-zinc-800 bg-zinc-900 flex items-center justify-center text-zinc-300 hover:text-white shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Optional Direct High-Res PNG URL Bar (Auto-saves links) */}
        {showUrlBar && (
          <div className="px-3.5 py-2.5 border-b border-zinc-800/80 bg-zinc-900/50 space-y-2">
            <div className="flex items-center gap-2">
              <input
                ref={urlInputRef}
                type="url"
                dir="ltr"
                value={directUrl}
                onChange={(e) => {
                  setDirectUrl(e.target.value);
                  setDirectUrlError(null);
                  setJustSavedToast(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleApplyDirectUrl();
                  }
                }}
                placeholder="https://...logo.png"
                className="flex-1 min-h-[40px] px-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500"
              />
              <button
                type="button"
                onClick={handleApplyDirectUrl}
                className="min-h-[40px] px-3.5 rounded-xl bg-amber-500 text-zinc-950 text-xs font-display font-bold shrink-0 active:scale-95 transition-transform"
              >
                {tr('حفظ واعتماد', 'Utiliser')}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                dir={isFr ? 'ltr' : 'rtl'}
                value={directLabel}
                onChange={(e) => setDirectLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleApplyDirectUrl();
                  }
                }}
                placeholder={tr(
                  'اسم الشعار للحفظ (اختياري)',
                  'Nom du logo pour sauvegarde (optionnel)'
                )}
                className="flex-1 min-h-[36px] px-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500"
              />
              <button
                type="button"
                onClick={handleSaveDirectUrlOnly}
                className="min-h-[36px] px-3 rounded-xl border border-zinc-700 bg-zinc-900 hover:border-amber-500/70 hover:text-amber-300 text-zinc-200 text-xs font-display font-bold inline-flex items-center gap-1.5 shrink-0 active:scale-95 transition-all"
              >
                <Bookmark className="w-3.5 h-3.5" />
                <span>{tr('حفظ فقط', 'Enregistrer')}</span>
              </button>
            </div>

            {directUrlError && (
              <p className="text-[11px] text-red-400 font-body">
                {directUrlError}
              </p>
            )}

            {justSavedToast && (
              <p className="text-[11px] text-emerald-400 font-display font-bold inline-flex items-center gap-1">
                <Check className="w-3.5 h-3.5" />
                <span>
                  {tr(
                    'تم حفظ الرابط بنجاح في قائمة «المحفوظة»',
                    'Lien enregistré dans « Enregistrés »'
                  )}
                </span>
              </p>
            )}

            {isPreviewUrlValid && (
              <div className="flex items-center gap-2.5 pt-0.5">
                <div className="w-11 h-11 rounded-xl border border-zinc-700 bg-[conic-gradient(#27272a_90deg,#18181b_90deg_180deg,#27272a_180deg_270deg,#18181b_270deg)] bg-[length:10px_10px] flex items-center justify-center p-1.5 shrink-0">
                  <img
                    src={proxyImg(normalizedPreviewUrl)}
                    alt=""
                    className="w-full h-full object-contain"
                  />
                </div>
                <span className="text-[11px] text-zinc-400 font-body">
                  {tr(
                    'سيُحفظ الرابط تلقائياً عند الاعتماد للرجوع إليه في أي وقت',
                    'Le lien sera automatiquement enregistré pour être réutilisé'
                  )}
                </span>
              </div>
            )}

            {/* Quick strip of already-saved links */}
            {savedLinks.length > 0 && (
              <div className="pt-1.5 border-t border-zinc-800/70 space-y-1.5">
                <div className="flex items-center justify-between text-[10px] text-zinc-400">
                  <span className="font-display font-bold text-amber-300/90 inline-flex items-center gap-1">
                    <Bookmark className="w-3 h-3" />
                    <span>
                      {tr(
                        `الروابط المحفوظة (${savedLinks.length})`,
                        `Liens enregistrés (${savedLinks.length})`
                      )}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setFilterType('saved')}
                    className="text-zinc-400 hover:text-amber-300 underline underline-offset-2"
                  >
                    {tr('عرض الكل', 'Voir tout')}
                  </button>
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {savedLinks.slice(0, 10).map((saved) => (
                    <div
                      key={`quick:${saved.id}`}
                      className="inline-flex items-center gap-1.5 pl-1.5 pr-1 py-1 rounded-xl border border-zinc-800 bg-zinc-950 hover:border-amber-500/60 shrink-0 max-w-[170px]"
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectSavedLink(saved)}
                        className="inline-flex items-center gap-1.5 min-w-0 text-left"
                      >
                        <span className="w-6 h-6 rounded-md bg-white/95 p-0.5 flex items-center justify-center shrink-0">
                          <img
                            src={proxyImg(saved.url)}
                            alt={saved.name}
                            className="w-full h-full object-contain"
                          />
                        </span>
                        <span className="text-[11px] font-display font-bold text-zinc-200 truncate">
                          {saved.name}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSavedLink(saved.id)}
                        aria-label={tr('حذف', 'Supprimer')}
                        className="w-5 h-5 rounded-md text-zinc-500 hover:text-red-400 flex items-center justify-center shrink-0"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Category Tabs + Search + Country */}
        <div className="p-3.5 space-y-2.5 border-b border-zinc-800/80 bg-zinc-950">
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
            {tabs.map((tab) => {
              const active = filterType === tab.id;
              const isSavedTab = tab.id === 'saved';
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterType(tab.id)}
                  className={`${
                    isSavedTab ? 'col-span-2 sm:col-span-1' : ''
                  } min-h-[40px] px-2 rounded-xl border text-[11px] font-display font-bold flex items-center justify-center gap-1.5 transition-colors ${
                    active
                      ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                      : isSavedTab && savedLinks.length > 0
                      ? 'border-amber-500/30 bg-amber-500/5 text-amber-200/90 hover:border-amber-500/60'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {tab.icon}
                  <span className="truncate">{tab.label}</span>
                  {typeof tab.count === 'number' && (
                    <span
                      className={`${
                        isSavedTab ? 'inline' : 'hidden sm:inline'
                      } text-[10px] opacity-75 font-mono-tabular`}
                    >
                      ({tab.count})
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div
            className={`grid grid-cols-1 ${
              filterType !== 'tournaments' && filterType !== 'saved'
                ? 'sm:grid-cols-[1fr_190px]'
                : ''
            } gap-2`}
          >
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  filterType === 'saved'
                    ? tr(
                        'ابحث في الروابط المحفوظة بالاسم أو الرابط...',
                        'Rechercher dans vos liens enregistrés...'
                      )
                    : tr(
                        'ابحث بالعربية أو الإنجليزية (الرجاء، المغرب، Real Madrid...)',
                        'Rechercher un club, sélection, ligue...'
                      )
                }
                className="w-full min-h-[42px] pl-9 pr-8 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2.5 text-zinc-500 hover:text-zinc-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {filterType !== 'tournaments' && filterType !== 'saved' && (
              <select
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full min-h-[42px] px-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-200 focus:outline-none focus:border-amber-500"
              >
                <option value="all">
                  {tr('كل الدول (5300+ شعار)', 'Tous les pays')}
                </option>
                {(meta?.countries || []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.emoji} {isFr ? c.nameEn : c.nameAr} ({c.count})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span>
              {tr('النتائج المتاحة:', 'Résultats :')}{' '}
              <span className="font-mono-tabular text-zinc-200 font-semibold">
                {displayedTotal}
              </span>
            </span>
            <span className="text-[10px] text-zinc-500">
              {tr(
                'اضغط على أي شعار لتطبيقه بجودة عالية PNG',
                'Cliquez sur un logo pour l’appliquer en PNG HD'
              )}
            </span>
          </div>
        </div>

        {/* Grid Results */}
        <div className="flex-1 overflow-y-auto p-3.5">
          {filterType === 'saved' ? (
            matchingSavedLinks.length === 0 ? (
              <div className="py-12 text-center space-y-3 text-zinc-400">
                <Bookmark className="w-8 h-8 mx-auto text-amber-400/60" />
                <div className="space-y-1">
                  <p className="text-sm font-display font-bold text-zinc-200">
                    {savedLinks.length === 0
                      ? tr('لا توجد روابط محفوظة بعد', 'Aucun lien enregistré')
                      : tr('لا توجد نتائج مطابقة', 'Aucun lien trouvé')}
                  </p>
                  <p className="text-xs text-zinc-400">
                    {savedLinks.length === 0
                      ? tr(
                          'عند إدخال أي رابط شعار من زر «رابط PNG» سيتم حفظه هنا تلقائياً لاستخدامه لاحقاً.',
                          'Tout lien ajouté via « Lien PNG » est automatiquement sauvegardé ici.'
                        )
                      : tr(
                          'جرّب البحث باسم آخر.',
                          'Essayez un autre mot-clé.'
                        )}
                  </p>
                </div>
                {savedLinks.length === 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowUrlBar(true);
                      setTimeout(() => urlInputRef.current?.focus(), 60);
                    }}
                    className="min-h-[40px] px-4 rounded-xl bg-amber-500 text-zinc-950 text-xs font-display font-bold inline-flex items-center gap-1.5"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>{tr('إضافة رابط شعار جديد', 'Ajouter un lien logo')}</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                {matchingSavedLinks.map(renderSavedCard)}
              </div>
            )
          ) : loading ? (
            <div className="py-14 flex flex-col items-center justify-center gap-2 text-zinc-400">
              <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
              <span className="text-xs font-body">
                {tr('جارٍ جلب الشعارات...', 'Chargement des logos...')}
              </span>
            </div>
          ) : errorMsg ? (
            <div className="py-12 text-center text-xs text-red-400">
              {errorMsg}
            </div>
          ) : items.length === 0 && !showSavedAtTopOfAll ? (
            <div className="py-12 text-center space-y-1.5 text-zinc-400">
              <p className="text-sm font-display font-bold text-zinc-300">
                {tr('لا توجد نتائج مطابقة', 'Aucun logo trouvé')}
              </p>
              <p className="text-xs">
                {tr(
                  'جرّب البحث باسم آخر أو اختر دولة من القائمة.',
                  'Essayez un autre nom ou sélectionnez un pays.'
                )}
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                {showSavedAtTopOfAll && matchingSavedLinks.map(renderSavedCard)}
                {items.map((item) => {
                  const itemKey = `${item.categoryId}:${item.id}`;
                  const isResolving = resolvingKey === itemKey;
                  const badge = getTypeBadge(item.type);
                  return (
                    <button
                      key={itemKey}
                      type="button"
                      disabled={Boolean(resolvingKey)}
                      onClick={() => handlePickItem(item)}
                      className="group relative flex flex-col items-center p-2.5 rounded-2xl border border-zinc-800 bg-zinc-900/70 hover:border-amber-500/70 hover:bg-zinc-900 transition-all text-center active:scale-[0.98] disabled:opacity-60"
                    >
                      <span
                        className={`self-start text-[9px] font-display font-bold px-1.5 py-0.5 rounded-md border mb-1.5 ${badge.cls}`}
                      >
                        {badge.label}
                      </span>

                      <div
                        className={`w-16 h-16 flex items-center justify-center mb-2 ${
                          item.type === 'national-team' && item.circularFlagUrl
                            ? 'rounded-full overflow-hidden border border-zinc-700'
                            : 'rounded-xl bg-white/95 p-1.5 shadow-inner'
                        }`}
                      >
                        {isResolving ? (
                          <Loader2 className="w-5 h-5 animate-spin text-amber-600" />
                        ) : (
                          <img
                            src={proxyImg(
                              item.type === 'national-team' && item.circularFlagUrl
                                ? item.circularFlagUrl
                                : item.thumbUrl
                            )}
                            alt={item.name}
                            loading="lazy"
                            className={
                              item.type === 'national-team' && item.circularFlagUrl
                                ? 'w-full h-full rounded-full object-cover'
                                : 'w-full h-full object-contain'
                            }
                          />
                        )}
                      </div>

                      <div className="w-full min-w-0">
                        <div className="font-display font-bold text-[11px] text-zinc-100 truncate">
                          {isFr ? item.name : item.nameAr || item.name}
                        </div>
                        {!isFr && item.nameAr && item.nameAr !== item.name && (
                          <div className="text-[10px] text-zinc-400 truncate">
                            {item.name}
                          </div>
                        )}
                        <div className="text-[10px] text-zinc-500 truncate mt-0.5">
                          {item.emoji}{' '}
                          {isFr ? item.countryNameEn : item.countryNameAr}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {hasMore && (
                <div className="pt-4 flex justify-center">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={handleLoadMore}
                    className="min-h-[40px] px-5 rounded-xl border border-zinc-800 bg-zinc-900 text-xs font-display font-bold text-zinc-200 hover:border-amber-500 hover:text-amber-300 transition-colors inline-flex items-center gap-2"
                  >
                    {loadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{tr('عرض المزيد من الشعارات', 'Charger plus')}</span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

