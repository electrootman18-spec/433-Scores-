import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';
import type { AppLang } from './i18n';

export type TimezoneId =
  | 'local'
  | 'gmt'
  | 'morocco'
  | 'algeria'
  | 'egypt'
  | 'makkah'
  | 'uae'
  | 'europe';

export interface TimezonePreset {
  id: TimezoneId;
  iana?: string;
  offsetLabel: string;
  labelAr: string;
  labelFr: string;
  shortAr: string;
  shortFr: string;
  posterLabelAr: string;
  posterLabelFr: string;
  noteAr: string;
  noteFr: string;
}

export const TIMEZONE_PRESETS: TimezonePreset[] = [
  {
    id: 'local',
    offsetLabel: 'AUTO',
    labelAr: 'توقيت الجهاز (تلقائي)',
    labelFr: 'Heure locale (Auto)',
    shortAr: 'تلقائي',
    shortFr: 'Auto',
    posterLabelAr: 'التوقيت المحلي',
    posterLabelFr: 'Heure locale',
    noteAr: '',
    noteFr: '',
  },
  {
    id: 'gmt',
    iana: 'UTC',
    offsetLabel: 'GMT+0',
    labelAr: 'توقيت غرينتش (GMT)',
    labelFr: 'Heure GMT (UTC+0)',
    shortAr: 'GMT',
    shortFr: 'GMT',
    posterLabelAr: 'توقيت غرينتش',
    posterLabelFr: 'GMT',
    noteAr: 'بتوقيت غرينتش (GMT)',
    noteFr: 'Heure GMT',
  },
  {
    id: 'morocco',
    iana: 'Africa/Casablanca',
    offsetLabel: 'GMT+1',
    labelAr: 'توقيت المغرب',
    labelFr: 'Maroc (Rabat)',
    shortAr: 'المغرب',
    shortFr: 'Maroc',
    posterLabelAr: 'توقيت المغرب',
    posterLabelFr: 'Heure Maroc',
    noteAr: 'بتوقيت المغرب',
    noteFr: 'Heure Maroc',
  },
  {
    id: 'algeria',
    iana: 'Africa/Algiers',
    offsetLabel: 'GMT+1',
    labelAr: 'توقيت الجزائر وتونس',
    labelFr: 'Algérie / Tunisie',
    shortAr: 'الجزائر',
    shortFr: 'DZ/TN',
    posterLabelAr: 'توقيت الجزائر',
    posterLabelFr: 'Algérie / Tunisie',
    noteAr: 'بتوقيت الجزائر وتونس',
    noteFr: 'Heure Algérie / Tunisie',
  },
  {
    id: 'egypt',
    iana: 'Africa/Cairo',
    offsetLabel: 'GMT+2',
    labelAr: 'توقيت مصر (القاهرة)',
    labelFr: 'Égypte (Le Caire)',
    shortAr: 'مصر',
    shortFr: 'Égypte',
    posterLabelAr: 'توقيت مصر',
    posterLabelFr: 'Le Caire',
    noteAr: 'بتوقيت القاهرة',
    noteFr: 'Heure Le Caire',
  },
  {
    id: 'makkah',
    iana: 'Asia/Riyadh',
    offsetLabel: 'GMT+3',
    labelAr: 'توقيت مكة المكرمة',
    labelFr: 'La Mecque (Arabie)',
    shortAr: 'مكة',
    shortFr: 'Mecque',
    posterLabelAr: 'مكة المكرمة',
    posterLabelFr: 'La Mecque',
    noteAr: 'بتوقيت مكة المكرمة',
    noteFr: 'Heure La Mecque',
  },
  {
    id: 'uae',
    iana: 'Asia/Dubai',
    offsetLabel: 'GMT+4',
    labelAr: 'توقيت الإمارات (دبي)',
    labelFr: 'Émirats (Dubaï)',
    shortAr: 'الإمارات',
    shortFr: 'EAU',
    posterLabelAr: 'توقيت الإمارات',
    posterLabelFr: 'Dubaï',
    noteAr: 'بتوقيت الإمارات',
    noteFr: 'Heure Émirats',
  },
  {
    id: 'europe',
    iana: 'Europe/Paris',
    offsetLabel: 'CET',
    labelAr: 'توقيت وسط أوروبا',
    labelFr: 'Europe centrale (Paris)',
    shortAr: 'أوروبا',
    shortFr: 'CET',
    posterLabelAr: 'وسط أوروبا',
    posterLabelFr: 'Europe (CET)',
    noteAr: 'بتوقيت وسط أوروبا',
    noteFr: 'Heure Europe (CET)',
  },
];

const VALID_IDS = new Set<string>(TIMEZONE_PRESETS.map((p) => p.id));

const KNOWN_PRESET_NOTES = new Set<string>(
  TIMEZONE_PRESETS.flatMap((p) => [
    p.noteAr.trim(),
    p.noteFr.trim(),
    p.posterLabelAr.trim(),
    p.posterLabelFr.trim(),
  ]).filter(Boolean)
);

function toLatinDigitsTz(value?: string): string {
  if (!value) return '';
  return value
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

export function getTimezonePreset(id?: TimezoneId): TimezonePreset {
  return (
    TIMEZONE_PRESETS.find((p) => p.id === id) || TIMEZONE_PRESETS[0]
  );
}

export function isPresetTimezoneNote(note?: string): boolean {
  const trimmed = (note || '').trim();
  if (!trimmed) return true;
  return KNOWN_PRESET_NOTES.has(trimmed);
}

export function formatTimeDateInTimezone(
  d: Date,
  tzId: TimezoneId
): string {
  const preset = getTimezonePreset(tzId);
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      ...(preset.iana ? { timeZone: preset.iana } : {}),
    }).formatToParts(d);

    let hh = parts.find((p) => p.type === 'hour')?.value ?? '';
    const mm = parts.find((p) => p.type === 'minute')?.value ?? '';
    if (hh === '24') hh = '00';
    if (hh && mm) {
      return `${hh.padStart(2, '0')}:${mm.padStart(2, '0')}`;
    }
  } catch {
    // fallback below
  }

  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatKickoffInTimezone(
  isoValue?: string,
  fallbackTime?: string,
  tzId: TimezoneId = 'local'
): string {
  if (isoValue) {
    const d = new Date(isoValue);
    if (!Number.isNaN(d.getTime())) {
      return formatTimeDateInTimezone(d, tzId);
    }
  }
  return toLatinDigitsTz(fallbackTime) || '--:--';
}

export function formatMatchDateInTimezone(
  isoValue?: string,
  fallbackDate?: string,
  tzId: TimezoneId = 'local',
  lang: AppLang = 'ar'
): string {
  if (isoValue) {
    const d = new Date(isoValue);
    if (!Number.isNaN(d.getTime())) {
      const preset = getTimezonePreset(tzId);
      try {
        const formatted = toLatinDigitsTz(
          new Intl.DateTimeFormat(lang === 'fr' ? 'fr-FR' : 'ar-EG-u-nu-latn', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            ...(preset.iana ? { timeZone: preset.iana } : {}),
          }).format(d)
        );
        return lang === 'fr'
          ? formatted.charAt(0).toUpperCase() + formatted.slice(1)
          : formatted;
      } catch {
        // fallback below
      }
    }
  }
  return toLatinDigitsTz(fallbackDate) || (lang === 'fr' ? "Aujourd'hui" : 'اليوم');
}

export function formatCurrentClockInTimezone(tzId: TimezoneId): string {
  return formatTimeDateInTimezone(new Date(), tzId);
}

interface TimezoneContextValue {
  timezoneId: TimezoneId;
  preset: TimezonePreset;
  setTimezoneId: (next: TimezoneId) => void;
  formatKickoff: (isoValue?: string, fallbackTime?: string) => string;
  formatMatchDate: (
    isoValue?: string,
    fallbackDate?: string,
    lang?: AppLang
  ) => string;
}

const TimezoneContext = createContext<TimezoneContextValue>({
  timezoneId: 'local',
  preset: TIMEZONE_PRESETS[0],
  setTimezoneId: () => {},
  formatKickoff: (iso, fb) => formatKickoffInTimezone(iso, fb, 'local'),
  formatMatchDate: (iso, fb, lang) =>
    formatMatchDateInTimezone(iso, fb, 'local', lang || 'ar'),
});

export const TimezoneProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [timezoneId, setTimezoneIdState] = useState<TimezoneId>(() => {
    try {
      const saved = window.localStorage.getItem('app_timezone');
      if (saved && VALID_IDS.has(saved)) {
        return saved as TimezoneId;
      }
    } catch {
      // ignore storage errors
    }
    return 'local';
  });

  const setTimezoneId = useCallback((next: TimezoneId) => {
    setTimezoneIdState(next);
    try {
      window.localStorage.setItem('app_timezone', next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const preset = useMemo(() => getTimezonePreset(timezoneId), [timezoneId]);

  const formatKickoff = useCallback(
    (isoValue?: string, fallbackTime?: string) =>
      formatKickoffInTimezone(isoValue, fallbackTime, timezoneId),
    [timezoneId]
  );

  const formatMatchDate = useCallback(
    (isoValue?: string, fallbackDate?: string, lang: AppLang = 'ar') =>
      formatMatchDateInTimezone(isoValue, fallbackDate, timezoneId, lang),
    [timezoneId]
  );

  const value = useMemo(
    () => ({
      timezoneId,
      preset,
      setTimezoneId,
      formatKickoff,
      formatMatchDate,
    }),
    [timezoneId, preset, setTimezoneId, formatKickoff, formatMatchDate]
  );

  return (
    <TimezoneContext.Provider value={value}>
      {children}
    </TimezoneContext.Provider>
  );
};

export function useTimezone(): TimezoneContextValue {
  return useContext(TimezoneContext);
}
