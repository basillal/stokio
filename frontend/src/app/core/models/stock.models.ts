export enum MarketRegime {
  BULLISH = 'BULLISH',
  RANGEBOUND = 'RANGEBOUND',
  BEARISH = 'BEARISH'
}

export enum SetupCategory {
  PRIME_BUY = 'PRIME_BUY',
  WATCHLIST = 'WATCHLIST',
  HIGH_RISK = 'HIGH_RISK'
}

export enum SetupType {
  BREAKOUT = 'BREAKOUT',
  SUPPORT_BOUNCE = 'SUPPORT_BOUNCE',
  MOMENTUM_CONTINUATION = 'MOMENTUM_CONTINUATION',
  NO_SETUP = 'NO_SETUP'
}

export enum RiskRating {
  LOW = 'LOW',
  MODERATE = 'MODERATE',
  HIGH = 'HIGH'
}

export interface RegimeAnalysis {
  regime: MarketRegime;
  nifty_price: number;
  ema_20: number;
  ema_50: number;
  ema_200: number;
  rsi: number;
  summary: string;
  guidance: string;
}

export interface TechnicalIndicators {
  price: number;
  ema_20: number;
  ema_50: number;
  ema_200: number;
  rsi: number;
  macd: number;
  macd_signal: number;
  macd_hist: number;
  atr: number;
  volume_ratio: number;
  support_20d: number;
  resistance_20d: number;
  distance_to_support_pct: number;
  room_to_resistance_pct: number;
}

export interface TradeLevels {
  entry_price: number;
  stop_loss: number;
  target_1: number;
  target_2: number;
  risk_pct: number;
  reward_to_target1_pct: number;
  reward_to_target2_pct: number;
  risk_reward_ratio: number;
}

export interface StockAnalysis {
  symbol: string;
  company_name: string;
  category: SetupCategory;
  setup_type: SetupType;
  score: number;
  risk_rating: RiskRating;
  reasons: string[];
  warnings: string[];
  indicators: TechnicalIndicators;
  trade_levels: TradeLevels;
  analyzed_at: string;
}

export interface ScanRequest {
  indices: string[];
  custom_symbols?: string[];
  min_price?: number;
  max_price?: number;
  mode?: string;
}

export interface ScanSummary {
  total_scanned: number;
  prime_buys_count: number;
  watchlist_count: number;
  high_risk_count: number;
  market_regime: RegimeAnalysis;
  scan_time_seconds: number;
  completed_at: string;
}

export interface ScanProgress {
  current_symbol: string;
  company_name: string;
  completed: number;
  total: number;
  percent: number;
}

export interface UniverseStock {
  symbol: string;
  company_name: string;
  industry: string;
  series: string;
  isin: string;
  index: string;
}

export interface UniverseResponse {
  indices: string[];
  total: number;
  stocks: UniverseStock[];
}

