from enum import Enum

class MarketRegime(str, Enum):
    BULLISH = "BULLISH"
    RANGEBOUND = "RANGEBOUND"
    BEARISH = "BEARISH"

class SetupCategory(str, Enum):
    PRIME_BUY = "PRIME_BUY"
    WATCHLIST = "WATCHLIST"
    HIGH_RISK = "HIGH_RISK"

class SetupType(str, Enum):
    BREAKOUT = "BREAKOUT"
    SUPPORT_BOUNCE = "SUPPORT_BOUNCE"
    MOMENTUM_CONTINUATION = "MOMENTUM_CONTINUATION"
    NO_SETUP = "NO_SETUP"

class RiskRating(str, Enum):
    LOW = "LOW"
    MODERATE = "MODERATE"
    HIGH = "HIGH"

