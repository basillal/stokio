import pandas as pd
from app.domain.enums import MarketRegime
from app.domain.models import RegimeAnalysis
from app.engine.indicators import add_indicators

def analyze_market_regime(df_nifty: pd.DataFrame) -> RegimeAnalysis:
    """
    Evaluates NIFTY 50 broad market trend regime.
    - BULLISH: Price > 20 EMA > 50 EMA, Price > 200 EMA, RSI >= 50
    - BEARISH: Price < 50 EMA or Price < 200 EMA, or 20 EMA < 50 EMA
    - RANGEBOUND: Consolidating or pullback mode
    """
    df_calc = add_indicators(df_nifty)
    last = df_calc.iloc[-1]
    
    price = float(last["Close"])
    ema20 = float(last["EMA_20"])
    ema50 = float(last["EMA_50"])
    ema200 = float(last["EMA_200"])
    rsi_val = float(last["RSI"])

    is_above_20 = price > ema20
    is_20_above_50 = ema20 > ema50
    is_above_200 = price > ema200
    is_healthy_rsi = rsi_val >= 50.0

    if is_above_20 and is_20_above_50 and is_above_200 and is_healthy_rsi:
        regime = MarketRegime.BULLISH
        summary = "BULLISH REGIME: Strong market tailwinds, broad trend alignment."
        guidance = "Aggressive swing setups favored. Full position sizing on Prime Buys."
    elif (price < ema50) or (price < ema200) or (ema20 < ema50 and not is_above_20):
        regime = MarketRegime.BEARISH
        summary = "BEARISH REGIME: Index trading below critical support moving averages."
        guidance = "High risk of breakout failure. Defensive posture, reduce trade sizes or sit in cash."
    else:
        regime = MarketRegime.RANGEBOUND
        summary = "RANGEBOUND / CAUTIOUS: Consolidation or healthy pullback mode."
        guidance = "Trade selectively. Focus strictly on support bounces with tight risk management."

    return RegimeAnalysis(
        regime=regime,
        nifty_price=round(price, 2),
        ema_20=round(ema20, 2),
        ema_50=round(ema50, 2),
        ema_200=round(ema200, 2),
        rsi=round(rsi_val, 2),
        summary=summary,
        guidance=guidance
    )

