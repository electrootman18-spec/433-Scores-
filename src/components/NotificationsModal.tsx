import React, { useEffect, useState } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  CheckCheck,
  Clock,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Trophy,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import {
  MatchAlertKind,
  NotificationSettings,
  useNotifications,
} from '../notifications';
import { pickLocalizedText, translateMatchStatus, useLanguage } from '../i18n';
import { useTimezone } from '../timezone';
import { GoalApiMatch } from '../types/poster';
import { isCircularFlagUrl } from './TeamFlag';

interface NotificationsModalProps {
  open: boolean;
  onClose: () => void;
  onOpenMatch?: (match: GoalApiMatch) => void;
}

type ModalTab = 'watched' | 'inbox' | 'settings';

const proxyUrl = (url?: string) =>
  url ? `/api/image-proxy?url=${encodeURIComponent(url)}` : '';

export const NotificationsModal: React.FC<NotificationsModalProps> = ({
  open,
  onClose,
  onOpenMatch,
}) => {
  const { lang, dir, tr } = useLanguage();
  const { formatKickoff } = useTimezone();
  const {
    settings,
    watchedMatches,
    alerts,
    unreadCount,
    browserPermission,
    removeWatchedMatch,
    clearWatchedMatches,
    updateSettings,
    requestBrowserPermission,
    markAllRead,
    markAlertRead,
    clearAlerts,
    triggerTestAlert,
  } = useNotifications();

  const [tab, setTab] = useState<ModalTab>('watched');

  useEffect(() => {
    if (!open) return;
    if (unreadCount > 0) {
      setTab('inbox');
    } else if (watchedMatches.length > 0) {
      setTab('watched');
    } else {
      setTab('settings');
    }
  }, [open, unreadCount, watchedMatches.length]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const formatAlertTime = (ts: number) => {
    try {
      return new Intl.DateTimeFormat(lang === 'fr' ? 'fr-FR' : 'ar-MA', {
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(ts));
    } catch {
      return '';
    }
  };

  const renderKindIcon = (kind: MatchAlertKind) => {
    switch (kind) {
      case 'goal':
        return <Trophy className="w-4 h-4 text-emerald-400 shrink-0" />;
      case 'lineup':
        return <Users className="w-4 h-4 text-sky-400 shrink-0" />;
      case 'pre-kickoff':
        return <Clock className="w-4 h-4 text-amber-400 shrink-0" />;
      case 'kickoff':
        return <BellRing className="w-4 h-4 text-emerald-400 shrink-0" />;
      case 'fulltime':
        return <CheckCheck className="w-4 h-4 text-amber-300 shrink-0" />;
      default:
        return <Bell className="w-4 h-4 text-amber-400 shrink-0" />;
    }
  };

  const toggleItems: Array<{
    key: keyof NotificationSettings;
    label: string;
    desc: string;
  }> = [
    {
      key: 'beforeKickoff',
      label: tr('قبل بداية المباراة بـ 15 دقيقة', 'Rappel 15 min avant'),
      desc: tr(
        'تذكير سريع قبل انطلاق المباريات المتابَعة',
        'Rappel automatique avant le coup d’envoi'
      ),
    },
    {
      key: 'kickoff',
      label: tr('بداية المباراة', 'Coup d’envoi'),
      desc: tr(
        'إشعار فوري لحظة انطلاق صافرة البداية',
        'Alerte au début du match'
      ),
    },
    {
      key: 'goals',
      label: tr('الأهداف وتغيّر النتيجة', 'Buts & score'),
      desc: tr(
        'تنبيه مباشر عند تسجيل أي هدف مع النتيجة',
        'Alerte instantanée à chaque but marqué'
      ),
    },
    {
      key: 'officialLineup',
      label: tr('إعلان التشكيلة الرسمية', 'Compo officielle'),
      desc: tr(
        'إشعار فور صدور التشكيلة الرسمية للمباراة',
        'Notification dès la publication du XI officiel'
      ),
    },
    {
      key: 'halftime',
      label: tr('نهاية الشوط الأول', 'Mi-temps'),
      desc: tr('نتيجة الشوط الأول عند الاستراحة', 'Score à la pause'),
    },
    {
      key: 'fulltime',
      label: tr('نهاية المباراة', 'Fin du match'),
      desc: tr('النتيجة النهائية فور صافرة الختام', 'Score final au coup de sifflet final'),
    },
    {
      key: 'sound',
      label: tr('صوت التنبيه', 'Son des alertes'),
      desc: tr('نغمة خفيفة عند وصول أي تنبيه', 'Bip discret lors d’une alerte'),
    },
  ];

  return (
    <div
      dir={dir}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md max-h-[86vh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-zinc-800 bg-zinc-950 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-zinc-800/90 flex items-center justify-between gap-2 bg-zinc-900/60">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                settings.enabled
                  ? 'border-amber-500/45 bg-amber-500/15 text-amber-300'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-500'
              }`}
            >
              {settings.enabled ? (
                <BellRing className="w-4 h-4" />
              ) : (
                <BellOff className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-extrabold text-sm text-zinc-100 truncate">
                {tr('التنبيهات وإشعارات المباريات', 'Alertes & Notifications')}
              </h2>
              <p className="font-body text-[11px] text-zinc-400 truncate">
                {watchedMatches.length > 0
                  ? tr(
                      `${watchedMatches.length} مباراة مفعّل لها التنبيه`,
                      `${watchedMatches.length} match(s) suivi(s)`
                    )
                  : tr(
                      'فعّل الجرس بجانب أي مباراة لتصلك التنبيهات',
                      'Activez la cloche sur un match pour être alerté'
                    )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={tr('إغلاق', 'Fermer')}
            className="w-9 h-9 rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-100 flex items-center justify-center active:scale-95 transition-all shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Segmented Tabs */}
        <div className="px-4 pt-3 pb-2 bg-zinc-950">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-zinc-900 border border-zinc-800">
            <button
              type="button"
              onClick={() => setTab('watched')}
              className={`min-h-[38px] px-2 rounded-lg text-[11px] font-display font-bold flex items-center justify-center gap-1 transition-colors ${
                tab === 'watched'
                  ? 'bg-zinc-800 text-amber-400'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Bell className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{tr('المتابَعة', 'Suivis')}</span>
              {watchedMatches.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-300 font-numeric text-[10px] leading-none">
                  {watchedMatches.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setTab('inbox')}
              className={`min-h-[38px] px-2 rounded-lg text-[11px] font-display font-bold flex items-center justify-center gap-1 transition-colors ${
                tab === 'inbox'
                  ? 'bg-zinc-800 text-amber-400'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <BellRing className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{tr('السجل', 'Alertes')}</span>
              {unreadCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-red-500 text-white font-numeric text-[10px] leading-none">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setTab('settings')}
              className={`min-h-[38px] px-2 rounded-lg text-[11px] font-display font-bold flex items-center justify-center gap-1 transition-colors ${
                tab === 'settings'
                  ? 'bg-zinc-800 text-amber-400'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{tr('الإعدادات', 'Réglages')}</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 pb-5 pt-2 space-y-3">
          {/* TAB 1: WATCHED MATCHES */}
          {tab === 'watched' && (
            <>
              {watchedMatches.length === 0 ? (
                <div className="rounded-2xl border border-zinc-800/80 bg-zinc-900/40 p-6 text-center space-y-2.5">
                  <div className="w-11 h-11 rounded-2xl bg-amber-500/12 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto">
                    <Bell className="w-5 h-5" />
                  </div>
                  <p className="font-display font-bold text-xs text-zinc-100">
                    {tr(
                      'لم تقم بتفعيل التنبيه لأي مباراة بعد',
                      'Aucun match suivi pour le moment'
                    )}
                  </p>
                  <p className="font-body text-[11px] text-zinc-400 leading-relaxed">
                    {tr(
                      'اضغط على أيقونة الجرس بجانب أي مباراة في جدول المباريات أو داخل تفاصيل المباراة ليصلك تنبيه عند البداية والأهداف وإعلان التشكيلة الرسمية.',
                      'Appuyez sur la cloche à côté d’un match ou dans ses détails pour recevoir les alertes de coup d’envoi, buts et compositions.'
                    )}
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between px-0.5">
                    <span className="font-display font-bold text-[11px] text-zinc-400">
                      {tr(
                        `المباريات المفعّل لها التنبيه (${watchedMatches.length})`,
                        `Matchs avec alertes (${watchedMatches.length})`
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={clearWatchedMatches}
                      className="text-[11px] font-display font-bold text-zinc-400 hover:text-red-400 inline-flex items-center gap-1 transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{tr('إلغاء الكل', 'Tout retirer')}</span>
                    </button>
                  </div>

                  <div className="divide-y divide-zinc-800/80 rounded-2xl border border-zinc-800 bg-zinc-900/50 overflow-hidden">
                    {watchedMatches.map((wm) => {
                      const homeName = pickLocalizedText(
                        wm.homeTeam,
                        wm.homeTeamEn,
                        lang
                      );
                      const awayName = pickLocalizedText(
                        wm.awayTeam,
                        wm.awayTeamEn,
                        lang
                      );
                      const hasScore =
                        typeof wm.homeScore === 'number' &&
                        typeof wm.awayScore === 'number';

                      return (
                        <div
                          key={wm.id}
                          className="p-3 flex items-center justify-between gap-2.5"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (onOpenMatch && wm.matchSnapshot) {
                                onOpenMatch(wm.matchSnapshot);
                                onClose();
                              }
                            }}
                            className="flex-1 min-w-0 text-start space-y-1 active:opacity-80"
                          >
                            <div className="flex items-center gap-1.5 text-[10px] font-body text-zinc-400 truncate">
                              <span className="truncate">
                                {pickLocalizedText(
                                  wm.leagueName,
                                  wm.leagueNameEn,
                                  lang
                                )}
                              </span>
                              <span>·</span>
                              <span
                                className={
                                  wm.status === 'LIVE'
                                    ? 'text-emerald-400 font-bold'
                                    : 'text-amber-400'
                                }
                              >
                                {hasScore
                                  ? `${wm.homeScore} - ${wm.awayScore} (${translateMatchStatus(
                                      wm.matchSnapshot,
                                      lang
                                    )})`
                                  : formatKickoff(wm.kickoffIso, wm.kickoffTime)}
                              </span>
                            </div>

                            <div className="flex items-center gap-2 min-w-0">
                              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                {wm.homeLogo ? (
                                  <img
                                    src={proxyUrl(wm.homeLogo)}
                                    alt=""
                                    referrerPolicy="no-referrer"
                                    className={
                                      isCircularFlagUrl(wm.homeLogo)
                                        ? 'w-5 h-5 rounded-full object-cover shrink-0'
                                        : 'w-5 h-5 rounded-full object-contain bg-white p-0.5 shrink-0'
                                    }
                                  />
                                ) : (
                                  <Shield className="w-4 h-4 text-zinc-500 shrink-0" />
                                )}
                                <span className="font-display font-bold text-xs text-zinc-100 truncate">
                                  {homeName}
                                </span>
                              </div>
                              <span className="text-[10px] font-numeric text-zinc-500 shrink-0">
                                vs
                              </span>
                              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                {wm.awayLogo ? (
                                  <img
                                    src={proxyUrl(wm.awayLogo)}
                                    alt=""
                                    referrerPolicy="no-referrer"
                                    className={
                                      isCircularFlagUrl(wm.awayLogo)
                                        ? 'w-5 h-5 rounded-full object-cover shrink-0'
                                        : 'w-5 h-5 rounded-full object-contain bg-white p-0.5 shrink-0'
                                    }
                                  />
                                ) : (
                                  <Shield className="w-4 h-4 text-zinc-500 shrink-0" />
                                )}
                                <span className="font-display font-bold text-xs text-zinc-100 truncate">
                                  {awayName}
                                </span>
                              </div>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => removeWatchedMatch(wm.id)}
                            aria-label={tr('إلغاء التنبيه', 'Désactiver l’alerte')}
                            className="w-8 h-8 rounded-xl border border-amber-500/40 bg-amber-500/12 text-amber-300 hover:bg-red-500/15 hover:border-red-500/40 hover:text-red-300 flex items-center justify-center shrink-0 transition-colors"
                          >
                            <BellOff className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </>
          )}

          {/* TAB 2: ALERTS INBOX */}
          {tab === 'inbox' && (
            <>
              {alerts.length === 0 ? (
                <div className="rounded-2xl border border-zinc-800/80 bg-zinc-900/40 p-6 text-center space-y-2.5">
                  <div className="w-11 h-11 rounded-2xl bg-zinc-900 border border-zinc-800 text-zinc-400 flex items-center justify-center mx-auto">
                    <BellRing className="w-5 h-5" />
                  </div>
                  <p className="font-display font-bold text-xs text-zinc-200">
                    {tr('لا توجد إشعارات جديدة حتى الآن', 'Aucune alerte pour le moment')}
                  </p>
                  <p className="font-body text-[11px] text-zinc-500">
                    {tr(
                      'عند حدوث هدف أو إعلان تشكيلة رسمية أو انطلاق مباراة متابَعة ستظهر هنا فوراً.',
                      'Les buts, compositions officielles et coups d’envoi apparaîtront ici.'
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={triggerTestAlert}
                    className="min-h-[38px] px-4 rounded-xl border border-amber-500/40 bg-amber-500/12 text-amber-300 text-xs font-display font-bold inline-flex items-center gap-1.5 active:scale-95 transition-transform"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{tr('تجربة التنبيه الآن', 'Tester une alerte')}</span>
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2 px-0.5">
                    {unreadCount > 0 ? (
                      <button
                        type="button"
                        onClick={markAllRead}
                        className="text-[11px] font-display font-bold text-amber-400 hover:text-amber-300 inline-flex items-center gap-1"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        <span>{tr('تحديد الكل كمقروء', 'Tout marquer lu')}</span>
                      </button>
                    ) : (
                      <span className="font-display font-bold text-[11px] text-zinc-500">
                        {tr('جميع الإشعارات مقروءة', 'Tout est lu')}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={clearAlerts}
                      className="text-[11px] font-display font-bold text-zinc-400 hover:text-red-400 inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{tr('مسح السجل', 'Vider')}</span>
                    </button>
                  </div>

                  <div className="space-y-2">
                    {alerts.map((al) => (
                      <button
                        key={al.id}
                        type="button"
                        onClick={() => {
                          markAlertRead(al.id);
                          if (onOpenMatch && al.matchSnapshot) {
                            onOpenMatch(al.matchSnapshot);
                            onClose();
                          }
                        }}
                        className={`w-full text-start p-3 rounded-2xl border transition-colors flex items-start gap-2.5 ${
                          al.read
                            ? 'border-zinc-800/80 bg-zinc-900/40'
                            : 'border-amber-500/40 bg-amber-500/8'
                        }`}
                      >
                        <div className="w-8 h-8 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-center shrink-0 mt-0.5">
                          {renderKindIcon(al.kind)}
                        </div>
                        <div className="flex-1 min-w-0 space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-display font-bold text-xs text-zinc-100 truncate">
                              {al.title}
                            </span>
                            <span
                              dir="ltr"
                              className="font-numeric text-[10px] text-zinc-500 shrink-0"
                            >
                              {formatAlertTime(al.createdAt)}
                            </span>
                          </div>
                          <p className="font-body text-[11px] text-zinc-300 leading-relaxed">
                            {al.body}
                          </p>
                        </div>
                        {!al.read && (
                          <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0 mt-1.5" />
                        )}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </>
          )}

          {/* TAB 3: SETTINGS */}
          {tab === 'settings' && (
            <div className="space-y-3">
              {/* Master Switch */}
              <div className="p-3.5 rounded-2xl border border-zinc-800 bg-zinc-900/60 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-display font-extrabold text-xs text-zinc-100">
                    {tr('تفعيل نظام التنبيهات', 'Activer les alertes')}
                  </div>
                  <div className="font-body text-[11px] text-zinc-400 mt-0.5">
                    {tr(
                      'استقبال تنبيهات المباريات التي قمت بمتابعتها',
                      'Recevoir les notifications des matchs suivis'
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.enabled}
                  onClick={() => updateSettings({ enabled: !settings.enabled })}
                  className={`w-12 h-7 rounded-full p-0.5 transition-colors shrink-0 ${
                    settings.enabled ? 'bg-amber-500' : 'bg-zinc-700'
                  }`}
                >
                  <span
                    className={`block w-6 h-6 rounded-full bg-white shadow transition-transform ${
                      settings.enabled
                        ? dir === 'rtl'
                          ? '-translate-x-5'
                          : 'translate-x-5'
                        : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Browser Push Permission Card */}
              <div className="p-3.5 rounded-2xl border border-zinc-800 bg-zinc-900/50 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-display font-bold text-xs text-zinc-100">
                      {tr('إشعارات المتصفح والهاتف', 'Notifications du navigateur')}
                    </div>
                    <div className="font-body text-[11px] text-zinc-400 mt-0.5">
                      {browserPermission === 'granted'
                        ? tr(
                            'الإذن مفعّل — ستصلك الإشعارات حتى في الخلفية',
                            'Autorisation accordée'
                          )
                        : browserPermission === 'denied'
                        ? tr(
                            'تم حظر الإشعارات من إعدادات المتصفح، لكن التنبيهات داخل التطبيق تعمل.',
                            'Bloquées par le navigateur, mais les alertes intégrées restent actives.'
                          )
                        : browserPermission === 'unsupported'
                        ? tr(
                            'المتصفح الحالي لا يدعم إشعارات النظام؛ ستصلك التنبيهات داخل التطبيق.',
                            'Non supporté ici ; les alertes intégrées restent actives.'
                          )
                        : tr(
                            'اسمح بالإشعارات لتصلك تنبيهات الأهداف والمباريات مباشرة',
                            'Autorisez les notifications pour être alerté en direct'
                          )}
                    </div>
                  </div>
                  {browserPermission === 'granted' && (
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.browserPush}
                      onClick={() =>
                        updateSettings({ browserPush: !settings.browserPush })
                      }
                      className={`w-12 h-7 rounded-full p-0.5 transition-colors shrink-0 ${
                        settings.browserPush ? 'bg-emerald-500' : 'bg-zinc-700'
                      }`}
                    >
                      <span
                        className={`block w-6 h-6 rounded-full bg-white shadow transition-transform ${
                          settings.browserPush
                            ? dir === 'rtl'
                              ? '-translate-x-5'
                              : 'translate-x-5'
                            : 'translate-x-0'
                        }`}
                      />
                    </button>
                  )}
                </div>

                {browserPermission === 'default' && (
                  <button
                    type="button"
                    onClick={() => void requestBrowserPermission()}
                    className="w-full min-h-[40px] rounded-xl bg-amber-500 text-zinc-950 font-display font-extrabold text-xs inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform"
                  >
                    <BellRing className="w-4 h-4" />
                    <span>
                      {tr('السماح بإشعارات المتصفح', 'Autoriser les notifications')}
                    </span>
                  </button>
                )}
              </div>

              {/* Per-Event Alert Toggles */}
              <div
                className={`divide-y divide-zinc-800/80 rounded-2xl border border-zinc-800 bg-zinc-900/40 overflow-hidden transition-opacity ${
                  settings.enabled ? 'opacity-100' : 'opacity-50 pointer-events-none'
                }`}
              >
                {toggleItems.map((item) => {
                  const checked = Boolean(settings[item.key]);
                  return (
                    <div
                      key={item.key}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="font-display font-bold text-xs text-zinc-100 flex items-center gap-1.5">
                          {item.key === 'sound' && (
                            <Volume2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          )}
                          <span>{item.label}</span>
                        </div>
                        <div className="font-body text-[10.5px] text-zinc-400">
                          {item.desc}
                        </div>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={checked}
                        onClick={() => updateSettings({ [item.key]: !checked })}
                        className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                          checked ? 'bg-amber-500' : 'bg-zinc-700'
                        }`}
                      >
                        <span
                          className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                            checked
                              ? dir === 'rtl'
                                ? '-translate-x-5'
                                : 'translate-x-5'
                              : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Test Alert Button */}
              <button
                type="button"
                onClick={triggerTestAlert}
                className="w-full min-h-[42px] rounded-xl border border-amber-500/45 bg-amber-500/12 text-amber-300 font-display font-bold text-xs inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform"
              >
                <Sparkles className="w-4 h-4" />
                <span>{tr('إرسال تنبيه تجريبي', 'Envoyer une alerte de test')}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
