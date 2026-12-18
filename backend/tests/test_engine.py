import pytest
import pandas as pd
import numpy as np

from app.engine.indicators import add_indicators, calculate_rsi, calculate_atr
from app.engine.risk_engine import calculate_trade_levels
from app.engine.scoring_engine import evaluate_stock
from app.domain.enums import SetupCategory, RiskRating

def generate_sample_ohlcv(days: int = 250, upward_trend: bool = True):
    dates = pd.date_range(end=pd.Timestamp.now(), periods=days, freq="B")
    base_price = 1000.0
    if upward_trend:
        # Steady uptrend
        prices = [base_price + i * 2.0 + np.random.normal(0, 1) for i in range(days)]
    else:
        # Downtrend
        prices = [base_price - i * 2.0 + np.random.normal(0, 1) for i in range(days)]

    df = pd.DataFrame({
        "Open": [p * 0.99 for p in prices],
        "High": [p * 1.01 for p in prices],
        "Low": [p * 0.98 for p in prices],
        "Close": prices,
        "Volume": [1000000 + int(np.random.uniform(-50000, 100000)) for _ in range(days)]
    }, index=dates)
    return df

def test_indicators_calculation():
    df = generate_sample_ohlcv(100)
    df_calc = add_indicators(df)
    
    assert "EMA_20" in df_calc.columns
    assert "EMA_50" in df_calc.columns
    assert "EMA_200" in df_calc.columns
    assert "RSI" in df_calc.columns
    assert "MACD" in df_calc.columns
    assert "ATR" in df_calc.columns
    assert "SUPERTREND" in df_calc.columns
    assert "SUPERTREND_DIR" in df_calc.columns
    assert "BB_SQUEEZE" in df_calc.columns
    assert "VWAP" in df_calc.columns
    assert "UPPER_WICK_PCT" in df_calc.columns
    assert "SUPPORT_20" in df_calc.columns

    last_rsi = df_calc.iloc[-1]["RSI"]
    assert 0 <= last_rsi <= 100


def test_rejection_wick_prevents_prime_buy():
    df = generate_sample_ohlcv(250, upward_trend=True)
    # Force last candle to have a huge upper rejection wick and weak close
    last_idx = df.index[-1]
    base_close = float(df.iloc[-2]["Close"])
    df.loc[last_idx, "Open"] = base_close
    df.loc[last_idx, "Low"] = base_close * 0.99
    df.loc[last_idx, "Close"] = base_close * 1.005
    df.loc[last_idx, "High"] = base_close * 1.08  # massive upper wick

    df_calc = add_indicators(df)
    analysis = evaluate_stock("TRAP_STOCK", df_calc, company_name="Trap Corp")
    assert analysis.category != SetupCategory.PRIME_BUY
    assert any("rejection wick" in w.lower() for w in analysis.warnings)


def test_batch_chunk_uses_cache(monkeypatch):
    from app.services.data_provider import DataProvider

    DataProvider.clear_cache()
    sample = generate_sample_ohlcv(60, upward_trend=True)
    calls = {"count": 0}

    def fake_download(tickers, **kwargs):
        calls["count"] += 1
        cols = pd.MultiIndex.from_product([tickers, ["Open", "High", "Low", "Close", "Volume"]])
        data = np.tile(sample[["Open", "High", "Low", "Close", "Volume"]].to_numpy(), (1, len(tickers)))
        return pd.DataFrame(data, index=sample.index, columns=cols)

    monkeypatch.setattr("app.services.data_provider.yf.download", fake_download)

    res1 = DataProvider.fetch_batch_chunk(["RELIANCE", "TCS"])
    assert len(res1) == 2 and res1["RELIANCE"] is not None
    assert calls["count"] == 1

    # Second call should be served 100% from cache without calling yf.download
    res2 = DataProvider.fetch_batch_chunk(["RELIANCE", "TCS"])
    assert len(res2) == 2 and res2["TCS"] is not None
    assert calls["count"] == 1


def test_get_index_constituents_nifty_100():
    from app.services.universe_service import get_index_constituents

    stocks = get_index_constituents(["NIFTY_100"])
    assert len(stocks) >= 95
    first = stocks[0]
    assert "symbol" in first
    assert "company_name" in first
    assert "industry" in first
    assert "isin" in first

def test_risk_engine_stop_loss():
    price = 1000.0
    support = 980.0
    resistance = 1050.0
    atr = 20.0
    levels, risk_rating = calculate_trade_levels(price, support, resistance, atr)
    
    assert levels.entry_price == 1000.0
    assert levels.stop_loss < 1000.0
    assert levels.target_1 > 1000.0
    assert levels.risk_pct > 0
    assert levels.risk_reward_ratio >= 1.0
    assert risk_rating in [RiskRating.LOW, RiskRating.MODERATE, RiskRating.HIGH]

def test_stock_scoring_uptrend():
    df = generate_sample_ohlcv(250, upward_trend=True)
    df_calc = add_indicators(df)
    analysis = evaluate_stock("TEST_STOCK", df_calc, company_name="Test Company")

    assert analysis.symbol == "TEST_STOCK"
    assert analysis.score > 0
    assert analysis.indicators.price > 0
    assert analysis.category in [SetupCategory.PRIME_BUY, SetupCategory.WATCHLIST, SetupCategory.HIGH_RISK]

