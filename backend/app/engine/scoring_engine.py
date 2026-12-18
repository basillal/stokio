import math
import pandas as pd
from app.domain.enums import SetupCategory, SetupType, RiskRating, MarketRegime
from app.domain.models import StockAnalysis, TechnicalIndicators, TradeLevels, RegimeAnalysis
from app.engine.risk_engine import calculate_trade_levels


def evaluate_stock(
    symbol: str,
    df: pd.DataFrame,
    company_name: str = None,
    regime: RegimeAnalysis = None,
    mode: str = "swing",
) -> StockAnalysis:
    """
    Evaluates a stock's technical indicators and applies the multi-factor quantitative scoring model:
    - EMA Trend Alignment (20 / 50 / 200)
    - SuperTrend (10, 3) & VWAP / Bollinger Squeeze Confluence
    - RSI Momentum Corridor (50-68)
    - MACD Bullish Crossover & Zero-Line
    - Institutional Volume Surge
    - Price Action Setup (Breakout / Support Bounce / Momentum Continuation)
    - Defensive Guards (Upper Rejection Wick / Bull-Trap, EMA Overextension, Resistance Runway)
    """
    last = df.iloc[-1]
    prev = df.iloc[-2] if len(df) > 1 else last

    price = float(last["Close"])
    ema20 = float(last["EMA_20"])
    ema50 = float(last["EMA_50"])
    ema200 = float(last["EMA_200"])
    rsi_val = float(last["RSI"])
    macd = float(last["MACD"])
    macd_sig = float(last["MACD_SIGNAL"])
    macd_hist = float(last["MACD_HIST"])
    atr_val = float(last["ATR"])
    vol_ratio = float(last["VOL_RATIO"])
    supp = float(last["SUPPORT_20"]) if not math.isnan(last["SUPPORT_20"]) else (price * 0.95)
    res = float(last["RESISTANCE_20"]) if not math.isnan(last["RESISTANCE_20"]) else (price * 1.05)

    st_dir = int(last["SUPERTREND_DIR"]) if "SUPERTREND_DIR" in last and not math.isnan(last["SUPERTREND_DIR"]) else 0
    supertrend_bullish = st_dir == 1

    bb_squeeze = bool(last["BB_SQUEEZE"]) if "BB_SQUEEZE" in last and pd.notna(last["BB_SQUEEZE"]) else False
    prev_squeeze = bool(prev["BB_SQUEEZE"]) if "BB_SQUEEZE" in prev and pd.notna(prev["BB_SQUEEZE"]) else False

    vwap_val = float(last["VWAP"]) if "VWAP" in last and pd.notna(last["VWAP"]) and not math.isnan(last["VWAP"]) else None
    upper_wick_pct = float(last["UPPER_WICK_PCT"]) if "UPPER_WICK_PCT" in last and pd.notna(last["UPPER_WICK_PCT"]) else 0.0
    close_loc = float(last["CLOSE_LOC"]) if "CLOSE_LOC" in last and pd.notna(last["CLOSE_LOC"]) else 0.5

    dist_supp_pct = round(((price - supp) / supp) * 100, 2) if supp > 0 else 0.0
    room_res_pct = round(((res - price) / price) * 100, 2) if price > 0 else 0.0

    score = 0.0
    reasons = []
    warnings = []

    # 1. EMA Alignment (Up to 2.5 pts)
    if price > ema20:
        score += 1.0
        reasons.append("Price above 20 EMA")
    if ema20 > ema50:
        score += 0.75
        reasons.append("20 EMA above 50 EMA (Short-term uptrend)")
    if price > ema200:
        score += 0.75
        reasons.append("Price above 200 EMA (Long-term bull territory)")
    else:
        warnings.append("Trading below 200 EMA (Structural weakness)")

    # 2. SuperTrend & Volatility / VWAP Confluence (Up to 1.0 pt)
    if supertrend_bullish:
        score += 0.5
        reasons.append("SuperTrend (10,3) bullish trend")
    else:
        warnings.append("SuperTrend (10,3) bearish")

    if (mode or "").lower() == "intraday" and vwap_val is not None:
        if price >= vwap_val:
            score += 0.5
            reasons.append(f"Price above session VWAP (₹{vwap_val:.2f})")
        else:
            warnings.append(f"Trading below session VWAP (₹{vwap_val:.2f})")
    elif bb_squeeze or (prev_squeeze and price > ema20 and vol_ratio >= 1.2):
        score += 0.5
        reasons.append("Bollinger Band squeeze / volatility expansion setup")

    # 3. RSI Sweet Spot (Up to 1.5 pts)
    if 50.0 <= rsi_val <= 68.0:
        score += 1.5
        reasons.append(f"RSI ({rsi_val:.1f}) in ideal momentum zone [50-68]")
    elif 45.0 <= rsi_val < 50.0:
        score += 0.5
        reasons.append(f"RSI ({rsi_val:.1f}) recovering near neutral 50")
    elif rsi_val > 72.0:
        score = max(0.0, score - 0.5)
        warnings.append(f"Overbought RSI ({rsi_val:.1f}) — risk of near-term pullback")
    elif rsi_val < 40.0:
        warnings.append(f"Bearish momentum: RSI ({rsi_val:.1f})")

    # 4. MACD Momentum (Up to 1.5 pts)
    if macd > macd_sig:
        score += 1.0
        reasons.append("MACD bullish crossover")
    if macd > 0:
        score += 0.5
        reasons.append("MACD above zero line")

    # 5. Volume Surge (Up to 1.5 pts)
    if vol_ratio >= 1.5:
        score += 1.5
        reasons.append(f"Strong volume surge ({vol_ratio:.2f}x 20-day avg)")
    elif vol_ratio >= 1.2:
        score += 1.0
        reasons.append(f"Healthy volume ({vol_ratio:.2f}x 20-day avg)")

    # 6. Price Action Setup: Breakout vs Support Bounce (Up to 2.5 pts)
    setup_type = SetupType.NO_SETUP
    is_rejection_trap = (upper_wick_pct >= 40.0) and (close_loc < 0.55)
    is_breakout = (price >= res * 0.995) and (vol_ratio >= 1.1) and (not is_rejection_trap)
    is_support_bounce = (dist_supp_pct <= 2.5) and (price > ema20)

    if is_breakout:
        score += 2.5
        setup_type = SetupType.BREAKOUT
        reasons.append("20-Day High breakout with volume confirmation")
    elif is_support_bounce:
        score += 2.0
        setup_type = SetupType.SUPPORT_BOUNCE
        reasons.append("Support bounce near 20-day support in active uptrend")
    elif price > ema20 and ema20 > ema50:
        score += 1.0
        setup_type = SetupType.MOMENTUM_CONTINUATION
        reasons.append("Momentum continuation across moving averages")

    # 7. Defensive Guards
    if is_rejection_trap:
        score = max(0.0, score - 1.0)
        warnings.append(f"Upper rejection wick ({upper_wick_pct:.0f}%) — selling pressure at highs")

    ema_ext_pct = ((price - ema20) / ema20) * 100.0 if ema20 > 0 else 0.0
    ema_ext_atr = (price - ema20) / atr_val if atr_val > 0 else 0.0
    is_overextended = (ema_ext_pct > 5.5) or (ema_ext_pct > 3.5 and ema_ext_atr > 2.5)
    if is_overextended:
        score = max(0.0, score - 0.5)
        warnings.append(f"Overextended from 20 EMA (+{ema_ext_pct:.1f}%) — wait for pullback")

    if setup_type != SetupType.BREAKOUT and -1.0 < room_res_pct < 2.0:
        warnings.append(f"Limited upside room ({room_res_pct:.1f}%) before 20-day resistance")
        score = max(0.0, score - 1.0)

    score = round(min(10.0, max(0.0, score)), 1)

    # Trade Levels and Risk
    trade_levels, risk_rating = calculate_trade_levels(price, supp, res, atr_val)

    # Setup Category Classification
    if (
        score >= 7.0
        and trade_levels.risk_pct <= 4.5
        and price > ema200
        and rsi_val <= 70.0
        and not is_rejection_trap
        and not is_overextended
    ):
        category = SetupCategory.PRIME_BUY
    elif score >= 5.0 and trade_levels.risk_pct <= 6.5 and rsi_val < 75.0:
        category = SetupCategory.WATCHLIST
    else:
        category = SetupCategory.HIGH_RISK

    # Market regime penalty
    if regime and regime.regime == MarketRegime.BEARISH and category == SetupCategory.PRIME_BUY:
        warnings.append("Downgraded to Watchlist due to broad Bearish Market Regime")
        category = SetupCategory.WATCHLIST

    indicators = TechnicalIndicators(
        price=round(price, 2),
        ema_20=round(ema20, 2),
        ema_50=round(ema50, 2),
        ema_200=round(ema200, 2),
        rsi=round(rsi_val, 2),
        macd=round(macd, 2),
        macd_signal=round(macd_sig, 2),
        macd_hist=round(macd_hist, 2),
        atr=round(atr_val, 2),
        volume_ratio=round(vol_ratio, 2),
        support_20d=round(supp, 2),
        resistance_20d=round(res, 2),
        distance_to_support_pct=dist_supp_pct,
        room_to_resistance_pct=room_res_pct,
        supertrend_bullish=supertrend_bullish,
        bb_squeeze=bb_squeeze,
        vwap=round(vwap_val, 2) if vwap_val is not None else None,
    )

    return StockAnalysis(
        symbol=symbol,
        company_name=company_name or symbol,
        category=category,
        setup_type=setup_type,
        score=score,
        risk_rating=risk_rating,
        reasons=reasons,
        warnings=warnings,
        indicators=indicators,
        trade_levels=trade_levels,
    )
