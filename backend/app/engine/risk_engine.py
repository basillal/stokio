import math
from app.domain.enums import RiskRating
from app.domain.models import TradeLevels

def calculate_trade_levels(price: float, support_20: float, resistance_20: float, atr_val: float) -> tuple[TradeLevels, RiskRating]:
    """
    Computes Stop Loss, Targets, and Risk-Reward.
    Stop loss: min(Support - 1%, Price - 1.5 * ATR)
    Risk %: (Price - SL) / Price * 100
    Target 1: Price + 1.5 * (Price - SL) (or Resistance if higher)
    Target 2: Price + 2.5 * (Price - SL)
    """
    atr_buffer = 1.5 * atr_val if (atr_val and not math.isnan(atr_val)) else (price * 0.03)
    sl_atr = price - atr_buffer
    sl_support = (support_20 * 0.99) if (support_20 and not math.isnan(support_20)) else sl_atr
    
    # Sensible stop loss
    stop_loss = max(min(sl_support, sl_atr), price * 0.88)
    stop_loss = round(stop_loss, 2)
    
    risk_amount = price - stop_loss
    risk_pct = round((risk_amount / price) * 100, 2)

    # Targets based on 1.5R and 2.5R minimum
    t1 = price + (1.5 * risk_amount)
    if resistance_20 and not math.isnan(resistance_20) and resistance_20 > price:
        t1 = max(t1, resistance_20)
    target_1 = round(t1, 2)
    target_2 = round(price + (2.5 * risk_amount), 2)

    reward_t1_pct = round(((target_1 - price) / price) * 100, 2)
    reward_t2_pct = round(((target_2 - price) / price) * 100, 2)
    rr_ratio = round(reward_t1_pct / max(risk_pct, 0.1), 2)

    if risk_pct <= 4.0:
        risk_rating = RiskRating.LOW
    elif risk_pct <= 6.5:
        risk_rating = RiskRating.MODERATE
    else:
        risk_rating = RiskRating.HIGH

    levels = TradeLevels(
        entry_price=round(price, 2),
        stop_loss=stop_loss,
        target_1=target_1,
        target_2=target_2,
        risk_pct=risk_pct,
        reward_to_target1_pct=reward_t1_pct,
        reward_to_target2_pct=reward_t2_pct,
        risk_reward_ratio=rr_ratio
    )

    return levels, risk_rating

