import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { GoalApiMatch, GoalApiMatchCenterData } from './types/poster';
import { pickLocalizedText, useLanguage } from './i18n';

export type MatchAlertKind =
  | 'pre-kickoff'
  | 'kickoff'
  | 'goal'
  | 'halftime'
  | 'fulltime'
  | 'lineup'
  | 'test';

export interface NotificationSettings {
  enabled: boolean;
  beforeKickoff: boolean;
  kickoff: boolean;
  goals: boolean;
  halftime: boolean;
  fulltime: boolean;
  officialLineup: boolean;
  sound: boolean;
  browserPush: boolean;
}

export interface MatchAlertTriggers {
  beforeKickoff: boolean;
  kickoff: boolean;
  goals: boolean;
  halftime: boolean;
  fulltime: boolean;
  officialLineup: boolean;
}

export interface WatchedMatchAlert {
  id: string;
  homeTeam: string;
  homeTeamEn?: string;
  awayTeam: string;
  awayTeamEn?: string;
  homeLogo?: string;
  awayLogo?: string;
  leagueName: string;
  leagueNameEn?: string;
  kickoffIso?: string;
  kickoffTime: string;
  status: GoalApiMatch['status'];
  statusText?: string;
  homeScore: number | null;
  awayScore: number | null;
  hasOfficialLineup?: boolean;
  triggers?: MatchAlertTriggers;
  addedAt: number;
  matchSnapshot: GoalApiMatch;
}

export interface MatchAlertItem {
  id: string;
  matchId?: string;
  kind: MatchAlertKind;
  title: string;
  body: string;
  homeLogo?: string;
  awayLogo?: string;
  createdAt: number;
  read: boolean;
  matchSnapshot?: GoalApiMatch;
}

export type BrowserPermissionState =
  | 'default'
  | 'granted'
  | 'denied'
  | 'unsupported';

const SETTINGS_STORAGE_KEY = 'lkooora_notification_settings_v1';
const WATCHED_STORAGE_KEY = 'lkooora_watched_matches_v1';
const ALERTS_STORAGE_KEY = 'lkooora_match_alerts_v1';
const SENT_KEYS_STORAGE_KEY = 'lkooora_sent_alert_keys_v1';

const DEFAULT_SETTINGS: NotificationSettings = {
  enabled: true,
  beforeKickoff: true,
  kickoff: true,
  goals: true,
  halftime: false,
  fulltime: true,
  officialLineup: true,
  sound: true,
  browserPush: false,
};

function readBrowserPermission(): BrowserPermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  const perm = window.Notification.permission;
  if (perm === 'granted' || perm === 'denied' || perm === 'default') {
    return perm;
  }
  return 'default';
}

function playNotificationChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [880, 1174.66];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.12, now + idx * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.3);
    });
    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 650);
  } catch {
    // Ignore autoplay / audio context restrictions
  }
}

function isHalftimeStatus(statusText?: string): boolean {
  const s = String(statusText || '').toLowerCase();
  return (
    s.includes('ht') ||
    s.includes('half') ||
    s.includes('استراحة') ||
    s.includes('الشوط الأول') ||
    s.includes('mi-temps')
  );
}

interface NotificationsContextValue {
  settings: NotificationSettings;
  watchedMatches: WatchedMatchAlert[];
  alerts: MatchAlertItem[];
  unreadCount: number;
  activeToast: MatchAlertItem | null;
  browserPermission: BrowserPermissionState;
  isMatchWatched: (matchId?: string) => boolean;
  getWatchedMatch: (matchId?: string) => WatchedMatchAlert | undefined;
  toggleWatchMatch: (match: GoalApiMatch) => boolean;
  toggleMatchTrigger: (
    match: GoalApiMatch,
    key: keyof MatchAlertTriggers
  ) => void;
  removeWatchedMatch: (matchId: string) => void;
  clearWatchedMatches: () => void;
  updateSettings: (patch: Partial<NotificationSettings>) => void;
  requestBrowserPermission: () => Promise<BrowserPermissionState>;
  markAllRead: () => void;
  markAlertRead: (alertId: string) => void;
  clearAlerts: () => void;
  dismissToast: () => void;
  triggerTestAlert: () => void;
}

const NotificationsContext = createContext<NotificationsContextValue>({
  settings: DEFAULT_SETTINGS,
  watchedMatches: [],
  alerts: [],
  unreadCount: 0,
  activeToast: null,
  browserPermission: 'default',
  isMatchWatched: () => false,
  getWatchedMatch: () => undefined,
  toggleWatchMatch: () => false,
  toggleMatchTrigger: () => {},
  removeWatchedMatch: () => {},
  clearWatchedMatches: () => {},
  updateSettings: () => {},
  requestBrowserPermission: async () => 'unsupported',
  markAllRead: () => {},
  markAlertRead: () => {},
  clearAlerts: () => {},
  dismissToast: () => {},
  triggerTestAlert: () => {},
});

export const NotificationsProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { lang, tr } = useLanguage();

  const [settings, setSettings] = useState<NotificationSettings>(() => {
    try {
      const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (raw) {
        return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<NotificationSettings>) };
      }
    } catch {
      // ignore
    }
    return DEFAULT_SETTINGS;
  });

  const [watchedMatches, setWatchedMatches] = useState<WatchedMatchAlert[]>(() => {
    try {
      const raw = localStorage.getItem(WATCHED_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed as WatchedMatchAlert[];
      }
    } catch {
      // ignore
    }
    return [];
  });

  const [alerts, setAlerts] = useState<MatchAlertItem[]>(() => {
    try {
      const raw = localStorage.getItem(ALERTS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed as MatchAlertItem[];
      }
    } catch {
      // ignore
    }
    return [];
  });

  const [activeToast, setActiveToast] = useState<MatchAlertItem | null>(null);
  const [browserPermission, setBrowserPermission] = useState<BrowserPermissionState>(
    () => readBrowserPermission()
  );

  const sentKeysRef = useRef<Set<string>>(new Set());
  const toastTimerRef = useRef<number | null>(null);
  const watchedRef = useRef<WatchedMatchAlert[]>(watchedMatches);
  const settingsRef = useRef<NotificationSettings>(settings);

  useEffect(() => {
    watchedRef.current = watchedMatches;
  }, [watchedMatches]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(SENT_KEYS_STORAGE_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          sentKeysRef.current = new Set(arr.slice(-250).map(String));
        }
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(WATCHED_STORAGE_KEY, JSON.stringify(watchedMatches));
    } catch {
      // ignore
    }
  }, [watchedMatches]);

  useEffect(() => {
    try {
      localStorage.setItem(ALERTS_STORAGE_KEY, JSON.stringify(alerts.slice(0, 40)));
    } catch {
      // ignore
    }
  }, [alerts]);

  const persistSentKeys = useCallback(() => {
    try {
      localStorage.setItem(
        SENT_KEYS_STORAGE_KEY,
        JSON.stringify(Array.from(sentKeysRef.current).slice(-250))
      );
    } catch {
      // ignore
    }
  }, []);

  const showToast = useCallback((item: MatchAlertItem) => {
    setActiveToast(item);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setActiveToast((curr) => (curr?.id === item.id ? null : curr));
    }, 6500);
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setActiveToast(null);
  }, []);

  const pushAlert = useCallback(
    (
      payload: Omit<MatchAlertItem, 'id' | 'createdAt' | 'read'>,
      dedupeKey?: string
    ) => {
      if (dedupeKey) {
        if (sentKeysRef.current.has(dedupeKey)) return;
        sentKeysRef.current.add(dedupeKey);
        persistSentKeys();
      }

      const item: MatchAlertItem = {
        ...payload,
        id: `alert-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        createdAt: Date.now(),
        read: false,
      };

      setAlerts((prev) => [item, ...prev].slice(0, 40));
      showToast(item);

      const curSettings = settingsRef.current;
      if (curSettings.sound) {
        playNotificationChime();
      }

      if (
        curSettings.browserPush &&
        typeof window !== 'undefined' &&
        'Notification' in window &&
        window.Notification.permission === 'granted'
      ) {
        try {
          new window.Notification(item.title, {
            body: item.body,
            tag: dedupeKey || item.id,
          });
        } catch {
          // Some iframe/browser environments disallow new Notification()
        }
      }
    },
    [persistSentKeys, showToast]
  );

  const isMatchWatched = useCallback(
    (matchId?: string) => {
      if (!matchId) return false;
      return watchedMatches.some((w) => w.id === matchId);
    },
    [watchedMatches]
  );

  const getWatchedMatch = useCallback(
    (matchId?: string) => {
      if (!matchId) return undefined;
      return watchedMatches.find((w) => w.id === matchId);
    },
    [watchedMatches]
  );

  const buildDefaultTriggers = useCallback(
    (src: NotificationSettings): MatchAlertTriggers => ({
      beforeKickoff: src.beforeKickoff,
      kickoff: src.kickoff,
      goals: src.goals,
      halftime: src.halftime,
      fulltime: src.fulltime,
      officialLineup: src.officialLineup,
    }),
    []
  );

  const toggleWatchMatch = useCallback(
    (match: GoalApiMatch): boolean => {
      let added = false;
      setWatchedMatches((prev) => {
        const exists = prev.some((w) => w.id === match.id);
        if (exists) {
          added = false;
          return prev.filter((w) => w.id !== match.id);
        }
        added = true;
        const entry: WatchedMatchAlert = {
          id: match.id,
          homeTeam: match.homeTeam,
          homeTeamEn: match.homeTeamEn,
          awayTeam: match.awayTeam,
          awayTeamEn: match.awayTeamEn,
          homeLogo: match.homeLogo,
          awayLogo: match.awayLogo,
          leagueName: match.leagueName,
          leagueNameEn: match.leagueNameEn,
          kickoffIso: match.kickoffIso,
          kickoffTime: match.kickoffTime,
          status: match.status,
          statusText: match.statusLabelAr,
          homeScore: typeof match.homeScore === 'number' ? match.homeScore : null,
          awayScore: typeof match.awayScore === 'number' ? match.awayScore : null,
          hasOfficialLineup: false,
          triggers: buildDefaultTriggers(settingsRef.current),
          addedAt: Date.now(),
          matchSnapshot: match,
        };
        return [entry, ...prev].slice(0, 30);
      });
      return added;
    },
    [buildDefaultTriggers]
  );

  const toggleMatchTrigger = useCallback(
    (match: GoalApiMatch, key: keyof MatchAlertTriggers) => {
      setWatchedMatches((prev) => {
        const existing = prev.find((w) => w.id === match.id);
        if (!existing) {
          const onlySelected: MatchAlertTriggers = {
            beforeKickoff: false,
            kickoff: false,
            goals: false,
            halftime: false,
            fulltime: false,
            officialLineup: false,
            [key]: true,
          };
          const entry: WatchedMatchAlert = {
            id: match.id,
            homeTeam: match.homeTeam,
            homeTeamEn: match.homeTeamEn,
            awayTeam: match.awayTeam,
            awayTeamEn: match.awayTeamEn,
            homeLogo: match.homeLogo,
            awayLogo: match.awayLogo,
            leagueName: match.leagueName,
            leagueNameEn: match.leagueNameEn,
            kickoffIso: match.kickoffIso,
            kickoffTime: match.kickoffTime,
            status: match.status,
            statusText: match.statusLabelAr,
            homeScore: typeof match.homeScore === 'number' ? match.homeScore : null,
            awayScore: typeof match.awayScore === 'number' ? match.awayScore : null,
            hasOfficialLineup: false,
            triggers: onlySelected,
            addedAt: Date.now(),
            matchSnapshot: match,
          };
          return [entry, ...prev].slice(0, 30);
        }

        const currentTriggers =
          existing.triggers || buildDefaultTriggers(settingsRef.current);
        const nextTriggers: MatchAlertTriggers = {
          ...currentTriggers,
          [key]: !currentTriggers[key],
        };
        const anyEnabled = Object.values(nextTriggers).some(Boolean);
        if (!anyEnabled) {
          return prev.filter((w) => w.id !== match.id);
        }
        return prev.map((w) =>
          w.id === match.id ? { ...w, triggers: nextTriggers } : w
        );
      });
    },
    [buildDefaultTriggers]
  );

  const removeWatchedMatch = useCallback((matchId: string) => {
    setWatchedMatches((prev) => prev.filter((w) => w.id !== matchId));
  }, []);

  const clearWatchedMatches = useCallback(() => {
    setWatchedMatches([]);
  }, []);

  const updateSettings = useCallback((patch: Partial<NotificationSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const requestBrowserPermission = useCallback(async (): Promise<BrowserPermissionState> => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setBrowserPermission('unsupported');
      return 'unsupported';
    }
    try {
      const res = await window.Notification.requestPermission();
      const state: BrowserPermissionState =
        res === 'granted' || res === 'denied' ? res : 'default';
      setBrowserPermission(state);
      if (state === 'granted') {
        setSettings((prev) => ({ ...prev, browserPush: true, enabled: true }));
      }
      return state;
    } catch {
      const current = readBrowserPermission();
      setBrowserPermission(current);
      return current;
    }
  }, []);

  const markAllRead = useCallback(() => {
    setAlerts((prev) => prev.map((a) => (a.read ? a : { ...a, read: true })));
  }, []);

  const markAlertRead = useCallback((alertId: string) => {
    setAlerts((prev) =>
      prev.map((a) => (a.id === alertId ? { ...a, read: true } : a))
    );
  }, []);

  const clearAlerts = useCallback(() => {
    setAlerts([]);
  }, []);

  const triggerTestAlert = useCallback(() => {
    const sample = watchedRef.current[0];
    const home = sample
      ? pickLocalizedText(sample.homeTeam, sample.homeTeamEn, lang)
      : tr('المنتخب المغربي', 'Maroc');
    const away = sample
      ? pickLocalizedText(sample.awayTeam, sample.awayTeamEn, lang)
      : tr('إسبانيا', 'Espagne');
    pushAlert({
      matchId: sample?.id,
      kind: 'test',
      title: tr('تنبيه تجريبي · التنبيهات مفعّلة', 'Test · Notifications actives'),
      body: tr(
        `ستصلك تنبيهات الأهداف وبداية المباراة والتشكيلة الرسمية لـ ${home} ضد ${away}.`,
        `Vous recevrez les alertes de buts, coup d'envoi et compo officielle pour ${home} vs ${away}.`
      ),
      homeLogo: sample?.homeLogo,
      awayLogo: sample?.awayLogo,
      matchSnapshot: sample?.matchSnapshot,
    });
  }, [lang, pushAlert, tr]);

  // 1. Pre-kickoff reminder check (runs every 30s locally without network calls)
  useEffect(() => {
    if (!settings.enabled || watchedMatches.length === 0) {
      return;
    }

    const checkPreKickoff = () => {
      const now = Date.now();
      for (const wm of watchedRef.current) {
        const allowPreKickoff = wm.triggers
          ? wm.triggers.beforeKickoff
          : settingsRef.current.beforeKickoff;
        if (!allowPreKickoff) continue;
        if (wm.status !== 'SCHEDULED' || !wm.kickoffIso) continue;
        const koMs = new Date(wm.kickoffIso).getTime();
        if (!Number.isFinite(koMs)) continue;
        const diffMin = (koMs - now) / 60000;
        if (diffMin > 0 && diffMin <= 15) {
          const home = pickLocalizedText(wm.homeTeam, wm.homeTeamEn, lang);
          const away = pickLocalizedText(wm.awayTeam, wm.awayTeamEn, lang);
          const mins = Math.max(1, Math.round(diffMin));
          pushAlert(
            {
              matchId: wm.id,
              kind: 'pre-kickoff',
              title: tr(
                `تبقى ${mins} دقيقة على انطلاق المباراة`,
                `Coup d'envoi dans ${mins} min`
              ),
              body: `${home} 🆚 ${away}${
                wm.leagueName
                  ? ` · ${pickLocalizedText(wm.leagueName, wm.leagueNameEn, lang)}`
                  : ''
              }`,
              homeLogo: wm.homeLogo,
              awayLogo: wm.awayLogo,
              matchSnapshot: wm.matchSnapshot,
            },
            `pre15:${wm.id}`
          );
        }
      }
    };

    checkPreKickoff();
    const id = window.setInterval(checkPreKickoff, 30000);
    return () => window.clearInterval(id);
  }, [settings.enabled, settings.beforeKickoff, watchedMatches.length, lang, pushAlert, tr]);

  // 2. Live match watcher (polls active/imminent watched matches every 45s)
  useEffect(() => {
    if (!settings.enabled || watchedMatches.length === 0) return;

    let cancelled = false;

    const pollActiveMatches = async () => {
      const now = Date.now();
      const candidates = watchedRef.current
        .filter((wm) => {
          if (wm.status === 'FINISHED') return false;
          if (wm.status === 'LIVE') return true;
          if (!wm.kickoffIso) return true;
          const koMs = new Date(wm.kickoffIso).getTime();
          if (!Number.isFinite(koMs)) return true;
          // Watch from 65 min before kickoff (for official lineups) to 4 hours after kickoff
          return now >= koMs - 65 * 60000 && now <= koMs + 240 * 60000;
        })
        .slice(0, 6);

      if (candidates.length === 0) return;

      for (const wm of candidates) {
        if (cancelled) return;
        try {
          const res = await fetch(`/api/goalapi/match/${encodeURIComponent(wm.id)}`);
          if (!res.ok) continue;
          const json = (await res.json()) as {
            ok?: boolean;
            matchCenter?: GoalApiMatchCenterData;
          };
          if (!json?.ok || !json.matchCenter?.fixture) continue;

          const mc = json.matchCenter;
          const fx = mc.fixture;
          const curSettings = settingsRef.current;
          const home = pickLocalizedText(fx.homeTeam, fx.homeTeamEn, lang);
          const away = pickLocalizedText(fx.awayTeam, fx.awayTeamEn, lang);
          const newHomeScore = typeof fx.homeScore === 'number' ? fx.homeScore : null;
          const newAwayScore = typeof fx.awayScore === 'number' ? fx.awayScore : null;
          const hasOfficialNow = Boolean(
            (mc.lineups?.home?.starting && mc.lineups.home.starting.length > 0) ||
              (mc.lineups?.away?.starting && mc.lineups.away.starting.length > 0)
          );

          const wantLineup = wm.triggers
            ? wm.triggers.officialLineup
            : curSettings.officialLineup;
          const wantKickoff = wm.triggers
            ? wm.triggers.kickoff
            : curSettings.kickoff;
          const wantGoals = wm.triggers
            ? wm.triggers.goals
            : curSettings.goals;
          const wantHalftime = wm.triggers
            ? wm.triggers.halftime
            : curSettings.halftime;
          const wantFulltime = wm.triggers
            ? wm.triggers.fulltime
            : curSettings.fulltime;

          // A. Official Lineup Announced
          if (wantLineup && hasOfficialNow && !wm.hasOfficialLineup) {
            pushAlert(
              {
                matchId: wm.id,
                kind: 'lineup',
                title: tr('إعلان التشكيلة الرسمية', 'Composition officielle annoncée'),
                body: `${home} 🆚 ${away}`,
                homeLogo: fx.homeLogo || wm.homeLogo,
                awayLogo: fx.awayLogo || wm.awayLogo,
                matchSnapshot: fx,
              },
              `lineup:${wm.id}`
            );
          }

          // B. Kickoff
          if (wantKickoff && wm.status === 'SCHEDULED' && fx.status === 'LIVE') {
            pushAlert(
              {
                matchId: wm.id,
                kind: 'kickoff',
                title: tr('انطلاق المباراة الآن', 'Coup d’envoi !'),
                body: `${home} 🆚 ${away}`,
                homeLogo: fx.homeLogo || wm.homeLogo,
                awayLogo: fx.awayLogo || wm.awayLogo,
                matchSnapshot: fx,
              },
              `ko:${wm.id}`
            );
          }

          // C. Goal / Score Change
          if (
            wantGoals &&
            newHomeScore !== null &&
            newAwayScore !== null &&
            wm.homeScore !== null &&
            wm.awayScore !== null &&
            (newHomeScore > wm.homeScore || newAwayScore > wm.awayScore)
          ) {
            const scoringTeam = newHomeScore > wm.homeScore ? home : away;
            const latestGoal = [...(mc.events || [])]
              .reverse()
              .find((ev) => ev.type === 'goal' || ev.type === 'penalty_goal' || ev.type === 'own_goal');
            const scorerHint = latestGoal?.playerName
              ? ` (${latestGoal.playerName}${latestGoal.minute ? ` ${latestGoal.minute}'` : ''})`
              : '';
            pushAlert(
              {
                matchId: wm.id,
                kind: 'goal',
                title: tr(`هدف لصالح ${scoringTeam}!`, `BUT pour ${scoringTeam} !`),
                body: `${home} ${newHomeScore} - ${newAwayScore} ${away}${scorerHint}`,
                homeLogo: fx.homeLogo || wm.homeLogo,
                awayLogo: fx.awayLogo || wm.awayLogo,
                matchSnapshot: fx,
              },
              `goal:${wm.id}:${newHomeScore}-${newAwayScore}`
            );
          }

          // D. Halftime
          if (
            wantHalftime &&
            fx.status === 'LIVE' &&
            isHalftimeStatus(fx.statusLabelAr) &&
            !isHalftimeStatus(wm.statusText)
          ) {
            pushAlert(
              {
                matchId: wm.id,
                kind: 'halftime',
                title: tr('نهاية الشوط الأول', 'Mi-temps'),
                body: `${home} ${newHomeScore ?? 0} - ${newAwayScore ?? 0} ${away}`,
                homeLogo: fx.homeLogo || wm.homeLogo,
                awayLogo: fx.awayLogo || wm.awayLogo,
                matchSnapshot: fx,
              },
              `ht:${wm.id}`
            );
          }

          // E. Fulltime
          if (wantFulltime && wm.status !== 'FINISHED' && fx.status === 'FINISHED') {
            pushAlert(
              {
                matchId: wm.id,
                kind: 'fulltime',
                title: tr('نهاية المباراة', 'Fin du match'),
                body: `${home} ${newHomeScore ?? 0} - ${newAwayScore ?? 0} ${away}`,
                homeLogo: fx.homeLogo || wm.homeLogo,
                awayLogo: fx.awayLogo || wm.awayLogo,
                matchSnapshot: fx,
              },
              `ft:${wm.id}`
            );
          }

          // Update stored snapshot
          if (!cancelled) {
            setWatchedMatches((prev) =>
              prev.map((item) =>
                item.id !== wm.id
                  ? item
                  : {
                      ...item,
                      status: fx.status,
                      statusText: fx.statusLabelAr,
                      homeScore: newHomeScore,
                      awayScore: newAwayScore,
                      hasOfficialLineup: item.hasOfficialLineup || hasOfficialNow,
                      matchSnapshot: fx,
                    }
              )
            );
          }
        } catch {
          // Non-fatal network glitch; retry next interval
        }
      }
    };

    const initialTimer = window.setTimeout(() => {
      void pollActiveMatches();
    }, 5000);
    const intervalId = window.setInterval(() => {
      void pollActiveMatches();
    }, 45000);

    return () => {
      cancelled = true;
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
    };
  }, [settings.enabled, watchedMatches.length, lang, pushAlert, tr]);

  const unreadCount = useMemo(
    () => alerts.reduce((acc, a) => acc + (a.read ? 0 : 1), 0),
    [alerts]
  );

  const value = useMemo<NotificationsContextValue>(
    () => ({
      settings,
      watchedMatches,
      alerts,
      unreadCount,
      activeToast,
      browserPermission,
      isMatchWatched,
      getWatchedMatch,
      toggleWatchMatch,
      toggleMatchTrigger,
      removeWatchedMatch,
      clearWatchedMatches,
      updateSettings,
      requestBrowserPermission,
      markAllRead,
      markAlertRead,
      clearAlerts,
      dismissToast,
      triggerTestAlert,
    }),
    [
      settings,
      watchedMatches,
      alerts,
      unreadCount,
      activeToast,
      browserPermission,
      isMatchWatched,
      getWatchedMatch,
      toggleWatchMatch,
      toggleMatchTrigger,
      removeWatchedMatch,
      clearWatchedMatches,
      updateSettings,
      requestBrowserPermission,
      markAllRead,
      markAlertRead,
      clearAlerts,
      dismissToast,
      triggerTestAlert,
    ]
  );

  return (
    <NotificationsContext.Provider value={value}>
      {children}
    </NotificationsContext.Provider>
  );
};

export function useNotifications(): NotificationsContextValue {
  return useContext(NotificationsContext);
}
