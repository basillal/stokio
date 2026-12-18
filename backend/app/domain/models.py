from typing import Optional, List, Dict, Any
from datetime import datetime
from pydantic import BaseModel, Field
from app.domain.enums import MarketRegime, SetupCategory, SetupType, RiskRating

class RegimeAnalysis(BaseModel):
    regime: MarketRegime
    nifty_price: float
    ema_20: float
    ema_50: float
    ema_200: float
    rsi: float
    summary: str
    guidance: str

class TechnicalIndicators(BaseModel):
    price: float
    ema_20: float
    ema_50: float
    ema_200: float
    rsi: float
    macd: float
    macd_signal: float
    macd_hist: float
    atr: float
    volume_ratio: float
    support_20d: float
    resistance_20d: float
    distance_to_support_pct: float
    room_to_resistance_pct: float
    supertrend_bullish: Optional[bool] = None
    bb_squeeze: Optional[bool] = None
    vwap: Optional[float] = None

class TradeLevels(BaseModel):
    entry_price: float
    stop_loss: float
    target_1: float
    target_2: float
    risk_pct: float
    reward_to_target1_pct: float
    reward_to_target2_pct: float
    risk_reward_ratio: float

class StockAnalysis(BaseModel):
    symbol: str
    company_name: Optional[str] = None
    category: SetupCategory
    setup_type: SetupType
    score: float = Field(..., ge=0.0, le=10.0)
    risk_rating: RiskRating
    reasons: List[str] = []
    warnings: List[str] = []
    indicators: TechnicalIndicators
    trade_levels: TradeLevels
    analyzed_at: datetime = Field(default_factory=datetime.utcnow)

class ScanRequest(BaseModel):
    indices: List[str] = ["NIFTY_50"]
    custom_symbols: List[str] = []
    min_price: float = 50.0
    max_price: float = 10000.0
    mode: str = "swing"  # "swing" or "intraday"

class ScanSummary(BaseModel):
    total_scanned: int
    prime_buys_count: int
    watchlist_count: int
    high_risk_count: int
    market_regime: RegimeAnalysis
    scan_time_seconds: float
    completed_at: datetime

class ScanResponse(BaseModel):
    summary: ScanSummary
    results: List[StockAnalysis]

