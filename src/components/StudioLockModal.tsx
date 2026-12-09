import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck, X } from 'lucide-react';
import { useLanguage } from '../i18n';

export type StudioLockModalMode = 'setup' | 'unlock' | 'change';

interface StudioLockModalProps {
  open: boolean;
  mode: StudioLockModalMode;
  studioToken: string | null;
  onClose: () => void;
  onSetupSuccess: (envManaged?: boolean) => void;
  onUnlockSuccess: (token: string) => void;
  onChangeSuccess: (token: string) => void;
}

export const StudioLockModal: React.FC<StudioLockModalProps> = ({
  open,
  mode,
  studioToken,
  onClose,
  onSetupSuccess,
  onUnlockSuccess,
  onChangeSuccess,
}) => {
  const { dir, tr } = useLanguage();
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setCurrentPassword('');
      setPassword('');
      setConfirmPassword('');
      setShowPassword(false);
      setError(null);
      setSubmitting(false);
    }
  }, [open, mode]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedPassword = password.trim();
    const trimmedConfirm = confirmPassword.trim();
    const trimmedCurrent = currentPassword.trim();

    if (mode === 'setup' || mode === 'change') {
      if (mode === 'change' && !trimmedCurrent) {
        setError(
          tr('يرجى إدخال كلمة السر الحالية.', 'Veuillez saisir le mot de passe actuel.')
        );
        return;
      }
      if (trimmedPassword.length < 4) {
        setError(
          tr(
            'كلمة السر يجب أن تكون 4 أحرف على الأقل.',
            'Le mot de passe doit contenir au moins 4 caractères.'
          )
        );
        return;
      }
      if (trimmedPassword !== trimmedConfirm) {
        setError(
          tr(
            'كلمتا السر غير متطابقتين.',
            'Les deux mots de passe ne correspondent pas.'
          )
        );
        return;
      }
    } else if (!trimmedPassword) {
      setError(
        tr('يرجى إدخال كلمة السر.', 'Veuillez saisir le mot de passe.')
      );
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'setup') {
        const res = await fetch('/api/studio-lock/setup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: trimmedPassword }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          code?: string;
          message?: string;
        };
        if (
          res.status === 409 &&
          (data.code === 'ENV_MANAGED' || data.code === 'ALREADY_CONFIGURED')
        ) {
          onSetupSuccess(data.code === 'ENV_MANAGED');
          return;
        }
        if (!res.ok || !data.ok) {
          setError(
            data.message ||
              tr(
                'تعذر حفظ كلمة السر. حاول مرة أخرى.',
                'Impossible de définir le mot de passe.'
              )
          );
          return;
        }
        onSetupSuccess(false);
      } else if (mode === 'unlock') {
        const res = await fetch('/api/studio-lock/unlock', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: trimmedPassword }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          token?: string;
          message?: string;
        };
        if (!res.ok || !data.ok || !data.token) {
          setError(
            data.message ||
              tr('كلمة السر غير صحيحة.', 'Mot de passe incorrect.')
          );
          return;
        }
        onUnlockSuccess(data.token);
      } else if (mode === 'change') {
        const res = await fetch('/api/studio-lock/change', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(studioToken ? { Authorization: `Bearer ${studioToken}` } : {}),
          },
          body: JSON.stringify({
            currentPassword: trimmedCurrent,
            newPassword: trimmedPassword,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          token?: string;
          message?: string;
        };
        if (!res.ok || !data.ok || !data.token) {
          setError(
            data.message ||
              tr(
                'تعذر تحديث كلمة السر.',
                'Impossible de modifier le mot de passe.'
              )
          );
          return;
        }
        onChangeSuccess(data.token);
      }
    } catch {
      setError(
        tr(
          'تعذر الاتصال بالخادم. حاول مرة أخرى.',
          'Erreur de connexion au serveur.'
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  const title =
    mode === 'setup'
      ? tr('تعيين كلمة سر للستوديو', 'Définir le mot de passe du Studio')
      : mode === 'change'
      ? tr('تغيير كلمة سر الستوديو', 'Modifier le mot de passe')
      : tr('فتح قسم ستوديو التصميم', 'Déverrouiller le Studio Design');

  const subtitle =
    mode === 'setup'
      ? tr(
          'اختر كلمة سر لحماية وإخفاء قسم ستوديو التصميم. ستُطلب كلمة السر عند الضغط على زر فتح الستوديو.',
          'Choisissez un mot de passe pour masquer et protéger le Studio Design.'
        )
      : mode === 'change'
      ? tr(
          'أدخل كلمة السر الحالية ثم اختر كلمة سر جديدة لفتح قسم الستوديو.',
          'Saisissez le mot de passe actuel puis le nouveau mot de passe.'
        )
      : tr(
          'أدخل كلمة السر لإظهار قسم ستوديو التصميم وجميع أدوات التصميم في المباريات.',
          'Saisissez le mot de passe pour afficher le Studio Design et ses outils.'
        );

  const submitLabel =
    mode === 'setup'
      ? tr('حفظ كلمة السر وقفل الستوديو', 'Enregistrer et verrouiller')
      : mode === 'change'
      ? tr('تحديث كلمة السر', 'Mettre à jour')
      : tr('فتح الستوديو', 'Déverrouiller le Studio');

  return (
    <div
      dir={dir}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="w-full max-w-[360px] rounded-2xl bg-[#111319] border border-zinc-800 shadow-[0_24px_70px_rgba(0,0,0,0.85)] overflow-hidden">
        {/* Header */}
        <div className="px-4 pt-4 pb-3 flex items-start justify-between gap-3 border-b border-zinc-800/80">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center shrink-0">
              {mode === 'setup' ? (
                <ShieldCheck className="w-4.5 h-4.5 text-amber-400" />
              ) : mode === 'change' ? (
                <KeyRound className="w-4.5 h-4.5 text-amber-400" />
              ) : (
                <Lock className="w-4.5 h-4.5 text-amber-400" />
              )}
            </div>
            <h2 className="font-display font-extrabold text-sm text-zinc-100 leading-snug">
              {title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label={tr('إغلاق', 'Fermer')}
            className="w-8 h-8 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-400 hover:text-zinc-100 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-4 space-y-3.5">
          <p className="font-body text-xs text-zinc-400 leading-relaxed">
            {subtitle}
          </p>

          {mode === 'change' && (
            <div className="space-y-1.5">
              <label className="block font-display font-bold text-[11px] text-zinc-300">
                {tr('كلمة السر الحالية', 'Mot de passe actuel')}
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoComplete="current-password"
                placeholder="••••••••"
                className="w-full h-11 px-3.5 rounded-xl bg-zinc-950 border border-zinc-800 focus:border-amber-500/70 focus:outline-none text-sm text-zinc-100 placeholder:text-zinc-600"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block font-display font-bold text-[11px] text-zinc-300">
              {mode === 'change'
                ? tr('كلمة السر الجديدة', 'Nouveau mot de passe')
                : tr('كلمة السر', 'Mot de passe')}
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoFocus
                autoComplete={mode === 'unlock' ? 'current-password' : 'new-password'}
                placeholder="••••••••"
                className="w-full h-11 px-3.5 pe-11 rounded-xl bg-zinc-950 border border-zinc-800 focus:border-amber-500/70 focus:outline-none text-sm text-zinc-100 placeholder:text-zinc-600"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={
                  showPassword
                    ? tr('إخفاء كلمة السر', 'Masquer')
                    : tr('إظهار كلمة السر', 'Afficher')
                }
                className="absolute inset-y-0 end-0 w-10 flex items-center justify-center text-zinc-400 hover:text-zinc-200"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {(mode === 'setup' || mode === 'change') && (
            <div className="space-y-1.5">
              <label className="block font-display font-bold text-[11px] text-zinc-300">
                {tr('تأكيد كلمة السر', 'Confirmer le mot de passe')}
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="••••••••"
                className="w-full h-11 px-3.5 rounded-xl bg-zinc-950 border border-zinc-800 focus:border-amber-500/70 focus:outline-none text-sm text-zinc-100 placeholder:text-zinc-600"
              />
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-red-500/10 border border-red-500/35 px-3 py-2 text-xs font-body text-red-300 leading-relaxed">
              {error}
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="min-h-[44px] px-4 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 font-display font-bold text-xs active:scale-95 transition-transform"
            >
              {tr('إلغاء', 'Annuler')}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 min-h-[44px] px-4 rounded-xl bg-amber-500 disabled:opacity-50 text-zinc-950 font-display font-extrabold text-xs inline-flex items-center justify-center gap-1.5 active:scale-95 transition-transform"
            >
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>
                {submitting
                  ? tr('جارٍ التحقق...', 'Vérification...')
                  : submitLabel}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
