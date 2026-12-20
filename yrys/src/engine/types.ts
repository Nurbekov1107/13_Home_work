export type Lang = 'ru' | 'ky';
export interface T { ru: string; ky: string }

export type LocationId = 'bishkek' | 'osh' | 'village';
export type Phase = 'growth' | 'boom' | 'slowdown' | 'crisis';
export type StatKey = 'health' | 'stress' | 'family' | 'reputation';
export type SkillKey = 'prof' | 'biz' | 'fin' | 'lang';
export type Pillar = 'capital' | 'freedom' | 'health' | 'family' | 'respect' | 'happiness';
export type Housing = 'parents' | 'rentRoom' | 'rentFlat' | 'own';
export type Track = 'teacher' | 'doctor' | 'it' | 'gov' | 'bank' | 'construction' | 'taxi' | 'trade' | 'farm' | 'manager' | 'service';
export type Employer = 'local' | 'russia' | 'korea' | 'remote' | 'self';
export type GoalId = 'capitalist' | 'freedom' | 'family' | 'entrepreneur' | 'respected' | 'healthy' | 'returnHome' | 'patron';
export type BotStrategyId =
  | 'conservative' | 'aggressive' | 'entrepreneur' | 'careerist' | 'spender'
  | 'disciplined' | 'gambler' | 'family' | 'networker' | 'random';

export type LoanKind = 'consumer' | 'car' | 'mortgage' | 'gik' | 'business' | 'micro' | 'agro' | 'emergency' | 'relatives' | 'p2p' | 'collection';

export interface Loan {
  id: string;
  kind: LoanKind;
  principal: number;          // outstanding
  originalPrincipal: number;
  rate: number;               // annual, fixed
  yearsLeft: number;
  payment: number;            // annual annuity payment
  lenderId?: string;          // player id for p2p
  collateralAssetId?: string;
  createdYear: number;
  interestPaid: number;
  label?: string;
}

export type AssetKind = 'apartment' | 'house' | 'land' | 'commercial' | 'newbuild' | 'car'
  | 'gold' | 'stocks' | 'crypto' | 'usd' | 'livestock' | 'scam' | 'startup' | 'receivable' | 'npcShare';

export interface Asset {
  id: string;
  kind: AssetKind;
  location?: LocationId;
  units: number;              // m², index units, heads, etc.
  quality?: number;           // value multiplier for property (1 = market)
  costBasis: number;          // total som paid (incl. fees)
  boughtYear: number;
  rented?: boolean;
  isHome?: boolean;
  completeYear?: number;      // newbuild
  frozen?: boolean;
  model?: string;             // car model id
  value?: number;             // for directly valued assets (car, scam, startup, npcShare, receivable)
  income?: number;            // annual income for npcShare
  age?: number;
  label?: string;             // i18n key or template id
  loanId?: string;            // receivable → borrower loan id
  borrowerId?: string;
  multiple?: number;          // startup outcome
}

export interface Job {
  track: Track;
  level: number;              // 1..5
  base: number;               // monthly gross at level 1 in base currency units (som for local, RUB for russia, USD for korea/remote)
  employer: Employer;
  energy: number;             // energy points the job consumes
  partTime?: boolean;
  contractUntil?: number;     // year until which leaving costs a penalty
}

export interface Kid { age: number; privateSchool?: boolean; uni?: 'local' | 'abroad' | 'grant' | 'none' }

export interface EnergyPlan {
  overtime: number;
  business: Record<string, number>;
  study: Partial<Record<SkillKey, number>>;
  paidStudy: boolean;
  family: number;
  health: number;
  network: number;
}

export interface Recurring {
  id: string;
  label: string;              // template id for i18n
  amount: number;             // annual som at base prices (scaled by cpi)
  yearsLeft: number;
  energy: number;
  expense?: boolean;
}

export interface PendingEvent {
  uid: string;
  eventId: string;
  params: Record<string, number | string>;
  year: number;
}

export interface Scheduled { year: number; eventId: string; params?: Record<string, number | string> }

export interface LogEntry { year: number; key: string; params?: Record<string, number | string>; tone?: 'good' | 'bad' | 'info' }

export interface Decision {
  year: number;
  type: string;               // e.g. loan:car, buy:apartment, event:relative_surgery:pay
  amount: number;             // som (nominal) committed
  ref?: string;               // asset/loan/business id
  label?: string;
}

export interface YearSnapshot {
  year: number;
  age: number;
  cash: number;
  deposit: number;
  assets: number;
  debt: number;
  netWorth: number;
  netWorthReal: number;
  income: number;             // annual total
  passive: number;            // annual passive income
  expenses: number;
  salary: number;
  business: number;
  health: number;
  stress: number;
  family: number;
  reputation: number;
  happiness: number;
  energyFree: number;
  lifestyle: number;
  cpi: number;
  coverage: number;
}

export interface Breakdown {
  salary: number; spouse: number; business: number; rent: number; interest: number; side: number; p2pIn: number; other: number;
  living: number; housing: number; kids: number; loans: number; car: number; study: number; network: number; abroad: number; insurance: number; p2pOut: number; otherExp: number;
  income: number; expenses: number; passive: number; net: number;
}

export interface YearResult {
  year: number;
  breakdown: Breakdown;
  deltas: Partial<Record<StatKey | 'happiness', number>>;
  log: LogEntry[];
  netWorthBefore: number;
  netWorthAfter: number;
}

export interface Player {
  id: string;
  slot: number;
  name: string;
  isBot: boolean;
  bot?: BotStrategyId;
  avatar: number;
  connected: boolean;
  profession?: string;
  goal?: GoalId;
  goalOptions: GoalId[];
  professionOptions: string[];
  setupDone: boolean;
  age: number;
  location: LocationId;
  cash: number;
  deposit: number;
  depositStart: number;
  job: Job | null;
  abroad: null | 'russia' | 'korea';
  abroadYears: number;
  housing: Housing;
  homeAssetId?: string;
  lifestyle: number;
  lifestyleRef: number;
  married: boolean;
  dating: boolean;
  spouseIncome: number;       // monthly gross base
  spouseWorks: boolean;
  wantsKids: boolean;
  kids: Kid[];
  health: number;
  stress: number;
  family: number;
  reputation: number;
  happiness: number;
  skills: Record<SkillKey, number>;
  xp: Record<SkillKey, number>;
  plan: EnergyPlan;
  loans: Loan[];
  assets: Asset[];
  recurring: Recurring[];
  insurance: { health: boolean; property: boolean };
  flags: Record<string, number>;
  pending: PendingEvent[];
  scheduled: Scheduled[];
  privateOffers: Opportunity[];
  jobOffers: JobOffer[];
  ready: boolean;
  history: YearSnapshot[];
  log: LogEntry[];
  decisions: Decision[];
  lastResult: YearResult | null;
  achievements: string[];
  stats: { helped: number; donated: number; defaults: number; p2pDefaults: number; tois: number; interestPaid: number; statusSpent: number; scamLost: number; bribes: number; dealsDone: number; burnouts: number; yearsUnemployed: number };
  eventHappy: number;
  eventEnergy: number;        // energy modifier applied next resolution
}

export interface JobOffer {
  id: string;
  track: Track;
  level: number;
  base: number;
  employer: Employer;
  energy: number;
  location: LocationId;
  label: string;              // template key
  cost?: number;              // upfront cost (documents, tickets)
  needsMove?: boolean;
}

export interface BusinessOwner { playerId: string; share: number }

export interface Business {
  id: string;
  type: string;
  location: LocationId;
  owners: BusinessOwner[];
  managerId?: string;
  hiredManager: boolean;
  relativeHired?: boolean;
  openedYear: number;
  invested: number;
  age: number;
  level: number;
  gray: boolean;
  lastRevenue: number;
  lastProfit: number;
  profitAvg?: number;         // smoothed profit used for valuation
  cumProfit: number;
  quality: number;
  lossYears: number;
  closed?: boolean;
  stage?: number;             // IT stage
  fixedMult?: number;
  name?: string;
}

export interface Opportunity {
  id: string;
  template: string;
  kind: 'auction' | 'private';
  params: Record<string, number | string>;
  price: number;              // reserve price for auctions, ask price for private
  trueValue: number;          // hidden from views
  redFlags: string[];         // keys; revealed by Finance skill
  hidden?: Record<string, number | string>; // hidden facts
  year: number;
  bids?: Record<string, number>;
  ownerId?: string;           // for private offers
  winnerId?: string;
  resolved?: boolean;
}

export interface DealSide { cash?: number; assetIds?: string[]; bizShares?: { bizId: string; share: number }[] }

export interface Deal {
  id: string;
  from: string;
  to: string;
  year: number;
  status: 'open' | 'accepted' | 'rejected' | 'cancelled' | 'failed';
  kind: 'trade' | 'loan' | 'gift';
  give: DealSide;
  get: DealSide;
  loan?: { amount: number; rate: number; years: number; collateralAssetId?: string };
  note?: string;
}

export interface ChatMsg { id: string; from: string; to?: string; text: string; ts: number; year: number }

export interface FeedItem { year: number; key: string; params: Record<string, number | string>; playerId?: string }

export interface NewsItem { id: string; params?: Record<string, number | string> }

export interface Macro {
  year: number;               // calendar year
  phase: Phase;
  nextPhase: Phase;           // pre-rolled, hidden (forecast source)
  inflation: number;          // realized inflation of the previous year (shown) / expectation
  policyRate: number;
  usCpi: number; // US price level (USD-priced goods)
  cpi: number;
  wageIdx: number;
  rubWage: number;            // RUB wage index for migrants
  fx: number;
  rub: number;
  re: Record<LocationId, number>;
  rentIdx: number;
  gold: number;
  stocks: number;
  crypto: number;
  demand: number;
  layoffMult: number;
  news: NewsItem[];
  flags: Record<string, number>;
  reDemand: Record<LocationId, number>; // player-driven housing demand pressure this year
}

export interface MacroSnapshot {
  year: number; phase: Phase; inflation: number; policyRate: number; cpi: number; fx: number; rub: number;
  re: number; gold: number; stocks: number; crypto: number; wageIdx: number; news: string[];
}

export interface GameConfig {
  years: number;
  timerSec: number;           // 0 = no timer
  maxPlayers: number;
  fillBots: number;           // bots to add on start
  lang: Lang;
  allowP2P: boolean;
}

export interface GameState {
  id: string;
  code: string;
  seed: string;
  version: number;
  config: GameConfig;
  phase: 'lobby' | 'setup' | 'year' | 'finished';
  year: number;               // 1-based game year
  macro: Macro;
  macroHistory: MacroSnapshot[];
  players: Player[];
  businesses: Business[];
  auctions: Opportunity[];
  deals: Deal[];
  chat: ChatMsg[];
  feed: FeedItem[];
  hostId: string;
  createdAt: number;
  updatedAt: number;
  deadline: number | null;
  idc: number;
  final?: FinalResult;
}

export interface PillarScores { capital: number; freedom: number; health: number; family: number; respect: number; happiness: number }

export interface FinalPlayerResult {
  playerId: string;
  pillars: PillarScores;
  weights: PillarScores;
  achievements: { id: string; done: boolean }[];
  handicap: number;
  total: number;
  rank: number;
}

export interface FinalResult { results: FinalPlayerResult[]; endedYear: number }

export type Action =
  | { t: 'setup'; profession: string; goal: GoalId }
  | { t: 'plan'; plan: EnergyPlan }
  | { t: 'lifestyle'; level: number }
  | { t: 'wantsKids'; value: boolean }
  | { t: 'event'; uid: string; option: string }
  | { t: 'deposit'; amount: number }
  | { t: 'withdraw'; amount: number }
  | { t: 'loan'; kind: 'consumer' | 'micro' | 'business' | 'agro'; amount: number; years: number; collateralAssetId?: string }
  | { t: 'repay'; loanId: string; amount: number }
  | { t: 'buyInstrument'; kind: 'gold' | 'stocks' | 'crypto' | 'usd'; amount: number }
  | { t: 'sellInstrument'; kind: 'gold' | 'stocks' | 'crypto' | 'usd'; amount: number }
  | { t: 'buyProperty'; kind: 'apartment' | 'house' | 'land' | 'commercial'; location: LocationId; size: number; finance: 'cash' | 'mortgage' | 'gik'; down: number; asHome: boolean }
  | { t: 'sellAsset'; assetId: string }
  | { t: 'rentOut'; assetId: string; value: boolean }
  | { t: 'moveHome'; housing: Housing; assetId?: string; location?: LocationId }
  | { t: 'buyCar'; model: string; finance: 'cash' | 'loan'; down: number }
  | { t: 'openBusiness'; type: string; location: LocationId; loan: number }
  | { t: 'bizManage'; bizId: string; hiredManager?: boolean; gray?: boolean; expand?: boolean }
  | { t: 'sellBusiness'; bizId: string }
  | { t: 'closeBusiness'; bizId: string }
  | { t: 'acceptJob'; offerId: string }
  | { t: 'quitJob' }
  | { t: 'returnHome' }
  | { t: 'insurance'; health?: boolean; property?: boolean }
  | { t: 'buyOffer'; offerId: string; finance?: 'cash' | 'mortgage' }
  | { t: 'bid'; auctionId: string; amount: number }
  | { t: 'donate'; amount: number; cause: string }
  | { t: 'deal'; deal: Omit<Deal, 'id' | 'from' | 'year' | 'status'> }
  | { t: 'dealRespond'; dealId: string; accept: boolean }
  | { t: 'dealCancel'; dealId: string }
  | { t: 'p2pDefault'; loanId: string }
  | { t: 'chat'; text: string; to?: string }
  | { t: 'ready'; value: boolean };

export interface ActionResult { ok: boolean; error?: string; info?: Record<string, unknown> }
