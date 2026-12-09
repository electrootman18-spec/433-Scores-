import React, { useCallback, useEffect, useState } from 'react';
import {
  Clock,
  Globe,
  MapPin,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { useLanguage } from '../i18n';

export interface StudioSecurityAlertItem {
  id: string;
  timestamp: string;
  attempts: number;
  deviceName: string;
  osName: string;
  browserName: string;
  locationLabel: string;
  isp?: string;
  ip: string;
}

interface StudioSecurityAlertsModalProps {
  open: boolean;
  studioToken: string | null;
  onClose: () => void;
  onCountChange: (count: number) => void;
}

export const StudioSecurityAlertsModal: React.FC<
  StudioSecurityAlertsModalProps
> = ({ open, studioToken, onClose, onCountChange }) => {
  const { lang, dir, tr } = useLanguage();
  const [alerts, setAlerts] = useState<StudioSecurityAlertItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAlerts = useCallback(async () => {
    if (!studioToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/studio-lock/alerts', {
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${studioToken}`,
        },
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        alerts?: StudioSecurityAlertItem[];
        message?: string;
      };
      if (!res.ok || !data.ok) {
        setError(
          data.message ||
            tr('تعذر تحميل سجل التنبيهات.', 'Impossible de charger les alertes.')
        );
        return;
      }
      const list = Array.isArray(data.alerts) ? data.alerts : [];
      setAlerts(list);
      onCountChange(list.length);
    } catch {
      setError(
        tr('تعذر الاتصال بالخادم.', 'Erreur de connexion au serveur.')
      );
    } finally {
      setLoading(false);
    }
  }, [studioToken, onCountChange, tr]);

  useEffect(() => {
    if (open) {
      loadAlerts();
    }
  }, [open, loadAlerts]);

  const handleClear = async () => {
    if (!studioToken || clearing) return;
    setClearing(true);
    setError(null);
    try {
      const res = await fetch('/api/studio-lock/alerts', {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${studioToken}`,
        },
      });
      if (res.ok) {
        setAlerts([]);
        onCountChange(0);
      } else {
        setError(
          tr('تعذر مسح السجل.', 'Impossible de vider le journal.')
        );
      }
    } catch {
      setError(
        tr('تعذر الاتصال بالخادم.', 'Erreur de connexion au serveur.')
      );
    } finally {
      setClearing(false);
    }
  };

  const formatTimestamp = (iso: string) => {
    try {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return iso;
      return new Intl.DateTimeFormat(
        lang === 'fr' ? 'fr-FR' : 'ar-MA-u-nu-latn',
        {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }
      ).format(d);
    } catch {
      return iso;
    }
  };

  if (!open) return null;

  return (
    <div
      dir={dir}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[390px] max-h-[82dvh] flex flex-col rounded-2xl bg-[#111319] border border-zinc-800 shadow-[0_24px_70px_rgba(0,0,0,0.85)] overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3.5 flex items-center justify-between gap-2 border-b border-zinc-800/80 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-red-500/15 border border-red-500/35 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-4.5 h-4.5 text-red-400" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-extrabold text-sm text-zinc-100 truncate">
                {tr('تنبيهات المحاولات الخاطئة', 'Alertes de sécurité')}
              </h2>
              <p className="font-body text-[11px] text-zinc-400 truncate">
                {tr(
                  'تُسجَّل تلقائياً بعد 5 أخطاء متتالية في كلمة السر',
                  'Enregistré après 5 essais erronés consécutifs'
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={tr('إغلاق', 'Fermer')}
            className="w-8 h-8 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-400 hover:text-zinc-100 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
          {error && (
            <div className="rounded-xl bg-red-500/10 border border-red-500/35 px-3 py-2 text-xs font-body text-red-300">
              {error}
            </div>
          )}

          {loading ? (
            <div className="py-10 flex flex-col items-center justify-center gap-2 text-zinc-400 text-xs font-body">
              <RefreshCw className="w-5 h-5 animate-spin text-amber-400" />
              <span>{tr('جارٍ تحميل السجل...', 'Chargement...')}</span>
            </div>
          ) : alerts.length === 0 ? (
            <div className="py-10 px-4 text-center space-y-2">
              <div className="w-11 h-11 mx-auto rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center">
                <ShieldAlert className="w-5 h-5 text-emerald-400" />
              </div>
              <p className="font-display font-bold text-xs text-zinc-200">
                {tr(
                  'لا توجد محاولات دخول فاشلة مسجلة',
                  'Aucune tentative suspecte enregistrée'
                )}
              </p>
              <p className="font-body text-[11px] text-zinc-500 leading-relaxed">
                {tr(
                  'عند إدخال كلمة سر خاطئة 5 مرات متتالية، سيظهر هنا اسم الهاتف أو الجهاز والموقع التقريبي ووقت المحاولة.',
                  "Après 5 mots de passe incorrects, l'appareil, la position approximative et l'heure apparaîtront ici."
                )}
              </p>
            </div>
          ) : (
            alerts.map((item) => (
              <div
                key={item.id}
                className="rounded-xl bg-zinc-950/90 border border-zinc-800/90 p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Smartphone className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span className="font-display font-bold text-xs text-zinc-100 truncate">
                      {item.deviceName}
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded-md bg-red-500/15 border border-red-500/30 text-[10px] font-display font-bold text-red-300 whitespace-nowrap shrink-0">
                    {item.attempts} {tr('أخطاء', 'échecs')}
                  </span>
                </div>

                <div className="text-[11px] font-body text-zinc-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span>{item.osName}</span>
                  <span>•</span>
                  <span>{item.browserName}</span>
                </div>

                <div className="flex items-start gap-1.5 text-xs font-body text-zinc-200">
                  <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="break-words">{item.locationLabel}</div>
                    {item.isp && (
                      <div className="text-[10px] text-zinc-500 truncate">
                        {item.isp}
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-1.5 border-t border-zinc-800/70 flex items-center justify-between gap-2 text-[10px] font-mono-tabular text-zinc-500">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3 h-3 shrink-0" />
                    {formatTimestamp(item.timestamp)}
                  </span>
                  <span className="inline-flex items-center gap-1 truncate">
                    <Globe className="w-3 h-3 shrink-0" />
                    {item.ip}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-zinc-800/80 bg-zinc-950/50 space-y-2 shrink-0">
          <p className="font-body text-[10px] text-zinc-500 leading-relaxed">
            {tr(
              'ملاحظة: الموقع يعتمد على الشبكة وعنوان IP (موقع تقريبي للمدينة والدولة)، واسم الهاتف يُستخرج من بيانات المتصفح.',
              'Note : la localisation est approximative (ville/pays via IP) et le modèle provient du navigateur.'
            )}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadAlerts}
              disabled={loading}
              className="flex-1 min-h-[40px] px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-200 font-display font-bold text-xs inline-flex items-center justify-center gap-1.5 active:scale-95 transition-transform"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
              />
              <span>{tr('تحديث', 'Actualiser')}</span>
            </button>
            {alerts.length > 0 && (
              <button
                type="button"
                onClick={handleClear}
                disabled={clearing}
                className="min-h-[40px] px-3.5 rounded-xl bg-red-500/15 border border-red-500/35 text-red-300 font-display font-bold text-xs inline-flex items-center justify-center gap-1.5 active:scale-95 transition-transform"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{tr('مسح السجل', 'Vider')}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
