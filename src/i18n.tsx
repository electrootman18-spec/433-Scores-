import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { GoalApiMatch } from './types/poster';

export type AppLang = 'ar' | 'fr';

interface LanguageContextValue {
  lang: AppLang;
  isFr: boolean;
  dir: 'rtl' | 'ltr';
  setLang: (next: AppLang) => void;
  toggleLang: () => void;
  tr: (ar: string, fr: string) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'ar',
  isFr: false,
  dir: 'ltr',
  setLang: () => {},
  toggleLang: () => {},
  tr: (ar) => ar,
});

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [lang, setLangState] = useState<AppLang>(() => {
    try {
      const saved = window.localStorage.getItem('app_lang');
      return saved === 'fr' ? 'fr' : 'ar';
    } catch {
      return 'ar';
    }
  });

  const setLang = useCallback((next: AppLang) => {
    setLangState(next);
    try {
      window.localStorage.setItem('app_lang', next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === 'ar' ? 'fr' : 'ar');
  }, [lang, setLang]);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = 'ltr';
  }, [lang]);

  const tr = useCallback(
    (ar: string, fr: string) => (lang === 'fr' ? fr : ar),
    [lang]
  );

  return (
    <LanguageContext.Provider
      value={{
        lang,
        isFr: lang === 'fr',
        dir: 'ltr',
        setLang,
        toggleLang,
        tr,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
};

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}

export function pickLocalizedText(
  arText: string | undefined,
  enText: string | undefined,
  lang: AppLang
): string {
  if (lang === 'fr') {
    return (enText || arText || '').trim();
  }
  return (arText || enText || '').trim();
}

export function translateMatchStatus(m: GoalApiMatch, lang: AppLang): string {
  if (lang === 'ar') return m.statusLabelAr;
  const raw = (m.statusLabelAr || '').trim();
  if (m.status === 'FINISHED' || raw === 'انتهت') return 'Terminé';
  if (m.status === 'POSTPONED' || raw === 'مؤجلة') return 'Reporté';
  if (m.status === 'SCHEDULED' || raw === 'لم تبدأ') return 'À venir';
  if (raw === 'استراحة' || raw === 'بين الشوطين') return 'Mi-temps';
  if (raw === 'شوط أول') return '1re MT';
  if (raw === 'شوط ثاني') return '2e MT';
  if (raw === 'أشواط إضافية') return 'Prolong.';
  if (raw === 'ركلات ترجيح') return 'T.a.b.';
  if (m.status === 'LIVE') {
    return typeof m.minute === 'number' && m.minute > 0
      ? `${m.minute}'`
      : 'En direct';
  }
  return raw || 'À venir';
}

export function formatIsoDateForLang(iso: string, lang: AppLang): string {
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    const formatted = new Intl.DateTimeFormat(
      lang === 'fr' ? 'fr-FR' : 'ar-EG-u-nu-latn',
      {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }
    )
      .format(d)
      .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
      .replace(/[\u06F0-\u06F9]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0));
    return lang === 'fr'
      ? formatted.charAt(0).toUpperCase() + formatted.slice(1)
      : formatted;
  } catch {
    return iso;
  }
}

const STAT_LABEL_FR: Record<string, string> = {
  الاستحواذ: 'Possession',
  'نسبة الاستحواذ': 'Possession',
  التسديدات: 'Tirs totaux',
  'إجمالي التسديدات': 'Tirs totaux',
  'التسديدات على المرمى': 'Tirs cadrés',
  'تسديدات على المرمى': 'Tirs cadrés',
  'التسديدات خارج المرمى': 'Tirs non cadrés',
  'التسديدات المصدودة': 'Tirs bloqués',
  الركنيات: 'Corners',
  'الضربات الركنية': 'Corners',
  الأخطاء: 'Fautes',
  التسلل: 'Hors-jeu',
  'حالات التسلل': 'Hors-jeu',
  'البطاقات الصفراء': 'Cartons jaunes',
  'البطاقات الحمراء': 'Cartons rouges',
  التصديات: 'Arrêts',
  'تصديات الحارس': 'Arrêts',
  التمريرات: 'Passes',
  'إجمالي التمريرات': 'Passes',
  'التمريرات الصحيحة': 'Passes réussies',
  'دقة التمرير': 'Précision passes',
  'الهجمات الخطيرة': 'Attaques dangereuses',
  الهجمات: 'Attaques',
  'الفرص الكبيرة': 'Grosses occasions',
};

export function translateStatLabel(labelAr: string, lang: AppLang): string {
  if (lang === 'ar') return labelAr;
  return STAT_LABEL_FR[labelAr.trim()] || labelAr;
}

const POSITION_FR: Record<string, string> = {
  'حارس مرمى': 'Gardien',
  مدافع: 'Défenseur',
  وسط: 'Milieu',
  'خط وسط': 'Milieu',
  مهاجم: 'Attaquant',
  لاعبون: 'Joueurs',
};

export function translatePositionLabel(posAr: string, lang: AppLang): string {
  if (lang === 'ar') return posAr;
  return POSITION_FR[posAr.trim()] || posAr;
}

const TEMPLATE_TEXT_FR: Record<string, { name: string; subtitle: string }> = {
  'afcon-emerald': {
    name: 'Affiche Match Duel',
    subtitle: 'Fond noir, lignes blanches, titre or, deux portraits joueurs, drapeaux cerclés, date jaune néon, Maroc & Mecque, beIN et commentateur',
  },
  'serie-a-fixtures': {
    name: 'Programme Royal',
    subtitle: 'Tableau complet de la journée en bleu royal avec écussons',
  },
  'weekend-schedule-gold': {
    name: 'Capsules Or',
    subtitle: 'Lignes blanches élégantes avec horaire doré central et dates',
  },
  'matchday-hero': {
    name: 'Affiche Duel Royal',
    subtitle: 'Bandeau supérieur, fond bleu nuit, anneaux cyan et portrait joueur',
  },
  'league-standings': {
    name: 'Classement',
    subtitle: 'Classement officiel du championnat avec points, diff et écussons',
  },
  'standings-yellow-overlay': {
    name: 'Classement Jaune & Noir',
    subtitle: 'Tableau broadcast noir et jaune, top 3 vert, points citron italique et bandeau de score',
  },
  'league-top-scorers': {
    name: 'Classement Buteurs',
    subtitle: 'Tableau des meilleurs buteurs avec photos des joueurs, clubs, buts et passes',
  },
  'top-scorers-gold-cards': {
    name: 'Buteurs Or & Noir',
    subtitle: 'Cartes noires à bordure dorée, grand bloc buts or et portraits joueurs en relief',
  },
  'team-results-pro': {
    name: 'Résultats Équipe Pro',
    subtitle: 'Fond noir pur, capsules de scores, badges victoire/défaite et espace portrait joueur',
  },
  'purple-gold-matchday': {
    name: 'Violet & Or Royal',
    subtitle: 'Fond prune profond, bannière dorée, écussons cerclés de blanc, capsule date verte et portrait à droite',
  },
  'emerald-dual-time': {
    name: 'Cartes GMT & La Mecque',
    subtitle: 'Fond noir pur, bandeau doré, cartes vert émeraude avec double horaire GMT / La Mecque et drapeaux',
  },
  'expected-lineup': {
    name: 'Compo Probable',
    subtitle: 'Terrain tactique pro avec photos et noms modifiables, choix de formation et police',
  },
  'official-lineup-blue': {
    name: 'Compo Officielle Bleue',
    subtitle: 'Terrain 3D bleu royal, bandeau jaune, bloc horaire/écussons et maillots réalistes',
  },
  'lineup-ucl-navy': {
    name: 'Compo Stade Nuit Or',
    subtitle: 'Stade nocturne bleu roi, titre or métallique, terrain 3D incurvé et portraits soulignés',
  },
  'fulltime-result-frame': {
    name: 'Score Final (Cadre Match)',
    subtitle: 'Photo plein écran, cadre blanc inférieur, score jaune néon italique, écussons et buteurs par minute',
  },
  'scores-gold-strip': {
    name: 'Bande Scores Or',
    subtitle: 'Overlay transparent épuré avec drapeaux/écussons circulaires et blocs de scores dorés à chiffres bleu marine',
  },
  'standings-orange-pills': {
    name: 'Classement Capsules Orange',
    subtitle: 'Fond orange vif avec cellules blanches arrondies pour rang, écusson, club, joués, diff et points',
  },
  'neon-matchday-frame': {
    name: 'Match du Jour Néon',
    subtitle: 'Fond noir, cadre vert néon lumineux, bandeau jaune, écussons, horaire doré, stade et chaîne',
  },
  'knockout-bracket': {
    name: 'Tableau Élimination Directe',
    subtitle: 'Arbre complet des phases finales (16es ou 8es jusqu’à la Finale et 3e place) sur fond stade bleu royal avec trophée doré',
  },
  'gold-vs-matchcard': {
    name: 'Carte Duel Cadre Or',
    subtitle: 'Fond noir, cadre doré, bandeau bordeaux, cartes écussons bleu nuit avec insigne VS doré, barre blanche/rouge et stade',
  },
  'cyan-split-matchday': {
    name: 'Duel Split Cyan',
    subtitle: 'Double affiche séparée par une barre cyan lumineuse, fond bleu nuit texturé, écussons cerclés blancs, horaire doré et portraits joueurs',
  },
};

export function getTemplateLabel(
  id: string,
  fallbackNameAr: string,
  fallbackSubAr: string,
  lang: AppLang
): { name: string; subtitle: string } {
  if (lang === 'fr' && TEMPLATE_TEXT_FR[id]) {
    return TEMPLATE_TEXT_FR[id];
  }
  return { name: fallbackNameAr, subtitle: fallbackSubAr };
}
