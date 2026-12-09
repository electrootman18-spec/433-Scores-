export type ThemeTemplateId =
  | 'afcon-emerald'
  | 'serie-a-fixtures'
  | 'weekend-schedule-gold'
  | 'matchday-hero'
  | 'league-standings'
  | 'standings-yellow-overlay'
  | 'standings-orange-pills'
  | 'league-top-scorers'
  | 'top-scorers-gold-cards'
  | 'team-results-pro'
  | 'purple-gold-matchday'
  | 'emerald-dual-time'
  | 'expected-lineup'
  | 'official-lineup-blue'
  | 'lineup-ucl-navy'
  | 'fulltime-result-frame'
  | 'scores-gold-strip'
  | 'neon-matchday-frame'
  | 'knockout-bracket'
  | 'gold-vs-matchcard'
  | 'cyan-split-matchday';

export function isStandingsTemplate(tpl?: ThemeTemplateId): boolean {
  return (
    tpl === 'league-standings' ||
    tpl === 'standings-yellow-overlay' ||
    tpl === 'standings-orange-pills'
  );
}

export function isTopScorersTemplate(tpl?: ThemeTemplateId): boolean {
  return tpl === 'league-top-scorers' || tpl === 'top-scorers-gold-cards';
}

export interface StandingsMatchBarConfig {
  enabled: boolean;
  homeTeamName?: string;
  homeLogo?: string;
  homeScore: string;
  awayTeamName?: string;
  awayLogo?: string;
  awayScore: string;
}

export type LineupFormationId =
  | '4-3-3'
  | '4-2-3-1'
  | '4-4-2'
  | '3-5-2'
  | '3-4-3'
  | '5-3-2'
  | '4-1-4-1'
  | '4-3-1-2';

export type LineupFontId =
  | 'cairo'
  | 'changa'
  | 'tajawal'
  | 'almarai'
  | 'ibm-plex'
  | 'readex';

export type LineupPitchThemeId =
  | 'emerald-classic'
  | 'midnight-pitch'
  | 'obsidian-gold'
  | 'royal-navy';

export interface LineupPlayerSlot {
  id: string;
  name: string;
  number: string;
  positionCode: string;
  photoUrl?: string;
  isCaptain?: boolean;
  rating?: string;
  x?: number;
  y?: number;
}

export interface ExpectedLineupConfig {
  headline: string;
  subHeadline: string;
  teamName: string;
  teamNameEn?: string;
  teamId?: string;
  teamLogo?: string;
  opponentName?: string;
  opponentLogo?: string;
  matchMeta?: string;
  kickoffTime?: string;
  coachName: string;
  formation: LineupFormationId;
  fontFamily: LineupFontId;
  pitchTheme: LineupPitchThemeId;
  jerseyColor: string;
  jerseyTrimColor?: string;
  gkJerseyColor: string;
  playerDisplayMode?: 'auto' | 'jerseys' | 'photos';
  showNumbers: boolean;
  showPositions: boolean;
  showCoach: boolean;
  showRatings?: boolean;
  isOfficial?: boolean;
  sourceLabel?: string;
  teamSquad?: GoalApiSquadPlayer[];
  players: LineupPlayerSlot[];
}

export type ResultEventKind =
  | 'goal'
  | 'penalty'
  | 'own_goal'
  | 'missed_penalty'
  | 'red_card';

export interface ResultScorerItem {
  id: string;
  playerName: string;
  minute: string;
  kind: ResultEventKind;
}

export interface FulltimeResultConfig {
  competitionLabel: string;
  competitionLogo?: string;
  backgroundImageUrl?: string;
  backgroundScale?: number;
  backgroundOffsetX?: number;
  backgroundOffsetY?: number;
  scrimIntensity?: number;
  homeTeamName: string;
  homeFlag?: TeamFlagId;
  homeLogo?: string;
  homeScore: string;
  awayTeamName: string;
  awayFlag?: TeamFlagId;
  awayLogo?: string;
  awayScore: string;
  homeScorers: ResultScorerItem[];
  awayScorers: ResultScorerItem[];
  sourceMatchId?: string;
}

export type KnockoutBracketMode = '32' | '16';

export type KnockoutRoundKey =
  | 'r32'
  | 'r16'
  | 'qf'
  | 'sf'
  | 'final'
  | 'thirdPlace';

export interface KnockoutTeamSlot {
  name: string;
  nameEn?: string;
  teamId?: string;
  flagIso?: string;
  logoUrl?: string;
  isRectFlag?: boolean;
}

export interface KnockoutBracketConfig {
  mode: KnockoutBracketMode;
  finalTitle: string;
  thirdPlaceTitle: string;
  showThirdPlace: boolean;
  showTrophy: boolean;
  customTrophyUrl?: string;
  /** Optional metadata when auto-calculated from a tournament */
  source?: 'manual' | 'knockout_matches' | 'projected_standings';
  sourceLeagueId?: string;
  sourceLeagueName?: string;
  knockoutMatchesCount?: number;
  completedKnockoutTies?: number;
  /** 32 slots (indices 0..15 left wing, 16..31 right wing) */
  r32: Array<KnockoutTeamSlot | null>;
  /** 16 slots (indices 0..7 left wing, 8..15 right wing) */
  r16: Array<KnockoutTeamSlot | null>;
  /** 8 slots (indices 0..3 left wing, 4..7 right wing) */
  qf: Array<KnockoutTeamSlot | null>;
  /** 4 slots (indices 0..1 left wing, 2..3 right wing) */
  sf: Array<KnockoutTeamSlot | null>;
  /** 2 slots (index 0 left finalist, index 1 right finalist) */
  final: Array<KnockoutTeamSlot | null>;
  /** 2 slots (index 0 left SF loser, index 1 right SF loser) */
  thirdPlace: Array<KnockoutTeamSlot | null>;
}

export type AspectFormat = '1:1' | '4:5' | '9:16';

export type PortraitStyle = 'blended' | 'framed';

export type TeamFlagId =
  | 'neutral'
  | 'algeria'
  | 'togo'
  | 'morocco'
  | 'niger'
  | 'egypt'
  | 'tunisia'
  | 'senegal'
  | 'nigeria'
  | 'ivory-coast'
  | 'cameroon'
  | 'france'
  | 'spain'
  | 'verona'
  | 'napoli'
  | 'juventus'
  | 'sassuolo'
  | 'milan'
  | 'udinese'
  | 'monza'
  | 'torino'
  | 'sampdoria'
  | 'atalanta'
  | 'lazio'
  | 'bologna'
  | 'fiorentina'
  | 'cremonese'
  | 'spezia'
  | 'empoli'
  | 'lecce'
  | 'inter'
  | 'salernitana'
  | 'roma';

export interface MatchItem {
  id: string;
  sourceGoalId?: string;
  leagueId?: string;
  leagueName?: string;
  leagueLogo?: string;
  roundLabel: string;
  homeTeam: string;
  homeTeamId?: string;
  homeTeamEn?: string;
  homeFlag: TeamFlagId;
  homeCustomLogo?: string;
  awayTeam: string;
  awayTeamId?: string;
  awayTeamEn?: string;
  awayFlag: TeamFlagId;
  awayCustomLogo?: string;
  kickoffTime: string;
  kickoffIso?: string;
  matchDate: string;
  venue?: string;
  status?: 'LIVE' | 'SCHEDULED' | 'FINISHED' | 'POSTPONED';
  statusLabelAr?: string;
  homeScore?: number | null;
  awayScore?: number | null;
  broadcaster: string;
  channelNumber: string;
  commentatorName: string;
  portraitSource: 'none' | 'default-1' | 'default-2' | 'custom';
  customPortraitUrl?: string;
  homePlayerUrl?: string;
  awayPlayerUrl?: string;
  homePlayerTransform?: PlayerTransform;
  awayPlayerTransform?: PlayerTransform;
}

export interface PlayerTransform {
  scale?: number;
  x?: number;
  y?: number;
  flipX?: boolean;
}

export interface ImageToneAdjustment {
  brightness: number;
  contrast: number;
}

export type BackdropTexturePreset =
  | 'default'
  | 'stadium'
  | 'studio'
  | 'none'
  | 'custom';

export type BackgroundColorPresetId =
  | 'default'
  | 'obsidian'
  | 'royal-blue'
  | 'emerald-night'
  | 'crimson-arena'
  | 'amber-dusk'
  | 'ivory-paper'
  | 'transparent'
  | 'custom';

export interface TemplateBackgroundConfig {
  colorPreset: BackgroundColorPresetId;
  customColor?: string;
  barColor?: string;
  backdropType: BackdropTexturePreset;
  customBackdropUrl?: string;
  backdropOpacity?: number;
}

export interface PosterConfig {
  template: ThemeTemplateId;
  aspect: AspectFormat;
  portraitStyle: PortraitStyle;
  brandName: string;
  kickerTitle: string;
  tournamentTitle: string;
  leagueBadgeText: string;
  leagueId?: string;
  leagueLogo?: string;
  roundHeading: string;
  dateHeading: string;
  timezoneNote: string;
  timezoneId?: import('../timezone').TimezoneId;
  socialHandle: string;
  showFlags: boolean;
  showWatermark: boolean;
  showStadiumBackdrop: boolean;
  showBroadcastBadge?: boolean;
  showCommentatorBadge?: boolean;
  accentColorOverride?: string;
  templateAdjustments?: Partial<Record<ThemeTemplateId, ImageToneAdjustment>>;
  templateBackgrounds?: Partial<Record<ThemeTemplateId, TemplateBackgroundConfig>>;
  templateLogoScales?: Partial<Record<ThemeTemplateId, number>>;
  matches: MatchItem[];
  standings?: GoalApiStandingRow[];
  standingsTitle?: string;
  standingsGroup?: string;
  standingsRange?: 'all' | 'top10' | 'bottom10' | 'custom';
  standingsStartRank?: number;
  standingsEndRank?: number;
  standingsMatchBar?: StandingsMatchBarConfig;
  topScorers?: GoalApiTopScorer[];
  topScorersTitle?: string;
  topScorersLimit?: number;
  topScorersShowAssists?: boolean;
  focusTeam?: {
    id?: string;
    name: string;
    logo?: string;
  };
  purplePlayerScale?: number;
  cyanSplitShow433?: boolean;
  cornerBrandBadge?: CornerBrandBadgeId;
  contentAlign?: ContentAlignment;
  teamResultsPlayerUrl?: string;
  teamResultsPlayerTransform?: PlayerTransform;
  expectedLineup?: ExpectedLineupConfig;
  fulltimeResult?: FulltimeResultConfig;
  knockoutBracket?: KnockoutBracketConfig;
  lang?: 'ar' | 'fr';
}

export type CornerBrandBadgeId = 'none' | '433' | 'lkooora-one';

export function resolveCornerBrandBadge(
  config: Pick<PosterConfig, 'cornerBrandBadge' | 'cyanSplitShow433'>
): CornerBrandBadgeId {
  if (
    config.cornerBrandBadge === 'none' ||
    config.cornerBrandBadge === '433' ||
    config.cornerBrandBadge === 'lkooora-one'
  ) {
    return config.cornerBrandBadge;
  }
  return config.cyanSplitShow433 ? '433' : 'none';
}

export type ContentAlignment = 'default' | 'left' | 'center' | 'right';

export interface TemplateDefinition {
  id: ThemeTemplateId;
  nameAr: string;
  subtitleAr: string;
  paletteSwatches: [string, string, string];
  defaultAccent: string;
}

export interface TeamPreset {
  id: TeamFlagId;
  nameAr: string;
  code: string;
  category: 'national' | 'club';
}

export interface GoalApiTvChannel {
  name: string;
  nameEn?: string;
  network: string;
  accentColor?: string;
  isExactChannel?: boolean;
  region?: string;
  commentator?: string;
}

export interface GoalApiMatch {
  id: string;
  leagueId: string;
  leagueName: string;
  leagueNameEn?: string;
  leagueCountry: string;
  leagueCountryEn?: string;
  leagueLogo: string;
  round: string;
  kickoffIso: string;
  kickoffTime: string;
  matchDateFormatted: string;
  status: 'LIVE' | 'SCHEDULED' | 'FINISHED' | 'POSTPONED';
  statusLabelAr: string;
  minute?: number | null;
  homeTeam: string;
  homeTeamId?: string;
  homeTeamEn?: string;
  homeLogo: string;
  homeScore?: number | null;
  homeHalftimeScore?: number | null;
  awayTeam: string;
  awayTeamId?: string;
  awayTeamEn?: string;
  awayLogo: string;
  awayScore?: number | null;
  awayHalftimeScore?: number | null;
  venue?: string;
  referee?: string;
  stageName?: string;
  groupName?: string;
  season?: string;
  tvChannels?: GoalApiTvChannel[];
}

export interface GoalApiLeague {
  id: string;
  name: string;
  nameEn?: string;
  country: string;
  countryEn?: string;
  logo: string;
  type?: string;
  isActive?: boolean;
}

export interface GoalApiStatRow {
  key: string;
  labelAr: string;
  homeDisplay: string;
  awayDisplay: string;
  homeValue: number;
  awayValue: number;
}

export interface GoalApiMatchEvent {
  id: string;
  minute: string;
  minuteNum: number;
  type: 'goal' | 'own_goal' | 'penalty_goal' | 'missed_penalty' | 'yellow_card' | 'red_card' | 'substitution' | 'var' | 'other';
  teamSide: 'home' | 'away';
  playerName: string;
  assistOrOutName?: string;
  detailAr: string;
  scoreText?: string;
}

export interface GoalApiLineupPlayer {
  id: string;
  name: string;
  number: string;
  positionAr: string;
  isCaptain?: boolean;
}

export interface GoalApiTeamLineup {
  formation: string;
  coach: string;
  starting: GoalApiLineupPlayer[];
  substitutes: GoalApiLineupPlayer[];
}

export interface GoalApiH2HData {
  totalMatches: number;
  homeWins: number;
  draws: number;
  awayWins: number;
  homeGoals: number;
  awayGoals: number;
  recentMatches: GoalApiMatch[];
}

export interface GoalApiMatchCenterData {
  fixture: GoalApiMatch;
  events: GoalApiMatchEvent[];
  statistics: {
    fullTime: GoalApiStatRow[];
    firstHalf: GoalApiStatRow[];
    secondHalf: GoalApiStatRow[];
  };
  lineups: {
    home: GoalApiTeamLineup;
    away: GoalApiTeamLineup;
  } | null;
  h2h: GoalApiH2HData | null;
}

export interface GoalApiStandingRow {
  rank: number;
  teamId: string;
  teamName: string;
  teamNameEn?: string;
  teamLogo: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDiff: number;
  points: number;
  form: Array<'W' | 'D' | 'L'>;
  zoneLabelAr?: string;
  zoneType?: 'champions' | 'europa' | 'conference' | 'promotion' | 'relegation' | 'playoff' | 'neutral';
  groupName?: string;
}

export interface GoalApiTopScorer {
  rank: number;
  playerId: string;
  playerName: string;
  playerPhoto: string;
  teamId: string;
  teamName: string;
  teamLogo: string;
  goals: number;
  assists: number;
  penalties?: number;
  appearances: number;
}

export interface GoalApiAvailableSeason {
  key: string;
  label: string;
  isCurrent: boolean;
  matchesCount: number;
}

export interface GoalApiStandingsMeta {
  calculatedFromMatches: number;
  totalSeasonMatches: number;
  liveMatchesCount: number;
  tiebreakerRule: 'h2h_first' | 'gd_first';
  tiebreakerProfile?: 'h2h_first' | 'gd_first' | 'uefa_league_phase' | 'brasileirao_wins';
  seasonKey?: string;
  seasonLabel?: string;
  availableSeasons?: GoalApiAvailableSeason[];
  matchesFingerprint?: string;
  isPartialData?: boolean;
  maxRoundPlayed?: number;
}

export interface GoalApiScorersMeta {
  analyzedMatches: number;
  totalScoringMatches: number;
  isComplete: boolean;
  source: 'calculated' | 'official';
}

export interface GoalApiComputedKnockoutBracket {
  mode: '32' | '16';
  source: 'knockout_matches' | 'projected_standings' | 'empty';
  knockoutMatchesCount: number;
  completedKnockoutTies: number;
  detectedRounds: KnockoutRoundKey[];
  showThirdPlace: boolean;
  r32: Array<KnockoutTeamSlot | null>;
  r16: Array<KnockoutTeamSlot | null>;
  qf: Array<KnockoutTeamSlot | null>;
  sf: Array<KnockoutTeamSlot | null>;
  final: Array<KnockoutTeamSlot | null>;
  thirdPlace: Array<KnockoutTeamSlot | null>;
}

export interface GoalApiLeagueCenterData {
  league: GoalApiLeague;
  standings: GoalApiStandingRow[];
  liveStandings?: GoalApiStandingRow[];
  standingsMeta?: GoalApiStandingsMeta;
  topScorers: GoalApiTopScorer[];
  scorersMeta?: GoalApiScorersMeta;
  fixtures: GoalApiMatch[];
  results: GoalApiMatch[];
  knockoutBracket?: GoalApiComputedKnockoutBracket;
}

export interface GoalApiTeamStats {
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  cleanSheets: number;
  homeWins?: number;
  awayWins?: number;
  winPercentage?: number;
  avgGoalsScored?: number;
  avgGoalsConceded?: number;
  form: Array<'W' | 'D' | 'L'>;
}

export interface GoalApiSquadPlayer {
  id: string;
  name: string;
  number: string;
  positionAr: string;
  nationality: string;
  photo: string;
}

export interface GoalApiTeamProfileData {
  team: {
    id: string;
    name: string;
    logo: string;
    country: string;
    venue: string;
    coach: string;
    founded?: string;
  };
  statistics: GoalApiTeamStats | null;
  recentResults: GoalApiMatch[];
  upcomingFixtures: GoalApiMatch[];
  squad: GoalApiSquadPlayer[];
}

