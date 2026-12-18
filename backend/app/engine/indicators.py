import numpy as np
import pandas as pd


def calculate_rsi(series: pd.Series, period: int = 14) -> pd.Series:
    """Computes Wilder-smoothed Relative Strength Index (RSI)."""
    delta = series.diff()
    gain = delta.clip(lower=0)
    loss = -delta.clip(upper=0)
    avg_gain = gain.ewm(alpha=1.0 / period, min_periods=period, adjust=False).mean()
    avg_loss = loss.ewm(alpha=1.0 / period, min_periods=period, adjust=False).mean()
    rs = avg_gain / avg_loss.replace(0, np.nan)
    rsi_series = 100.0 - (100.0 / (1.0 + rs))
    return rsi_series.fillna(50.0)


def calculate_atr(df: pd.DataFrame, period: int = 14) -> pd.Series:
    """Computes Wilder-smoothed Average True Range (ATR)."""
    high = df["High"]
    low = df["Low"]
    close = df["Close"]
    prev_close = close.shift(1)
    tr = pd.concat([
        high - low,
        (high - prev_close).abs(),
        (low - prev_close).abs()
    ], axis=1).max(axis=1)
    val = tr.ewm(alpha=1.0 / period, min_periods=period, adjust=False).mean()
    return val.bfill().fillna(high - low)


def calculate_supertrend(
    df: pd.DataFrame, period: int = 10, multiplier: float = 3.0
) -> tuple[pd.Series, pd.Series]:
    """
    Computes SuperTrend line and direction (+1 bullish, -1 bearish)
    using precomputed numpy arrays for fast execution.
    """
    high = df["High"].to_numpy(dtype=float)
    low = df["Low"].to_numpy(dtype=float)
    close = df["Close"].to_numpy(dtype=float)
    atr_arr = calculate_atr(df, period).to_numpy(dtype=float)

    n = len(close)
    hl2 = (high + low) * 0.5
    upper_basic = hl2 + multiplier * atr_arr
    lower_basic = hl2 - multiplier * atr_arr

    final_upper = upper_basic.copy()
    final_lower = lower_basic.copy()
    direction = np.ones(n, dtype=np.int8)
    supertrend = np.empty(n, dtype=float)

    for i in range(1, n):
        if upper_basic[i] < final_upper[i - 1] or close[i - 1] > final_upper[i - 1]:
            final_upper[i] = upper_basic[i]
        else:
            final_upper[i] = final_upper[i - 1]

        if lower_basic[i] > final_lower[i - 1] or close[i - 1] < final_lower[i - 1]:
            final_lower[i] = lower_basic[i]
        else:
            final_lower[i] = final_lower[i - 1]

        if direction[i - 1] == 1:
            direction[i] = -1 if close[i] < final_lower[i] else 1
        else:
            direction[i] = 1 if close[i] > final_upper[i] else -1

        supertrend[i] = final_lower[i] if direction[i] == 1 else final_upper[i]

    if n > 0:
        supertrend[0] = final_lower[0]

    return (
        pd.Series(supertrend, index=df.index),
        pd.Series(direction, index=df.index),
    )


def calculate_vwap(df: pd.DataFrame) -> pd.Series:
    """Computes session-anchored Volume Weighted Average Price (VWAP)."""
    typical_price = (df["High"] + df["Low"] + df["Close"]) / 3.0
    vol = df["Volume"]
    if isinstance(df.index, pd.DatetimeIndex):
        cum_vp = (typical_price * vol).groupby(df.index.date).cumsum()
        cum_v = vol.groupby(df.index.date).cumsum()
    else:
        cum_vp = (typical_price * vol).cumsum()
        cum_v = vol.cumsum()
    return cum_vp / cum_v.replace(0, np.nan)


def add_indicators(df: pd.DataFrame, config: dict = None) -> pd.DataFrame:
    df = df.copy()
    close = df["Close"]
    high = df["High"]
    low = df["Low"]
    open_p = df["Open"] if "Open" in df.columns else close
    volume = df["Volume"]

    # EMAs
    df["EMA_20"] = close.ewm(span=20, adjust=False).mean()
    df["EMA_50"] = close.ewm(span=50, adjust=False).mean()
    df["EMA_200"] = close.ewm(span=200, adjust=False).mean()

    # RSI
    df["RSI"] = calculate_rsi(close, 14)

    # MACD
    ema_12 = close.ewm(span=12, adjust=False).mean()
    ema_26 = close.ewm(span=26, adjust=False).mean()
    df["MACD"] = ema_12 - ema_26
    df["MACD_SIGNAL"] = df["MACD"].ewm(span=9, adjust=False).mean()
    df["MACD_HIST"] = df["MACD"] - df["MACD_SIGNAL"]

    # ATR
    df["ATR"] = calculate_atr(df, 14)

    # SuperTrend (10, 3)
    st_val, st_dir = calculate_supertrend(df, period=10, multiplier=3.0)
    df["SUPERTREND"] = st_val
    df["SUPERTREND_DIR"] = st_dir

    # Bollinger Bands (20, 2) & Squeeze
    bb_mid = close.rolling(window=20, min_periods=5).mean()
    bb_std = close.rolling(window=20, min_periods=5).std()
    df["BB_UPPER"] = bb_mid + 2.0 * bb_std
    df["BB_LOWER"] = bb_mid - 2.0 * bb_std
    bb_width_pct = ((df["BB_UPPER"] - df["BB_LOWER"]) / bb_mid.replace(0, np.nan)) * 100.0
    df["BB_WIDTH_PCT"] = bb_width_pct
    bb_thresh = bb_width_pct.rolling(window=60, min_periods=20).quantile(0.25)
    df["BB_SQUEEZE"] = (bb_width_pct <= bb_thresh) | (bb_width_pct < 5.0)

    # Volume Ratio
    vol_sma_20 = volume.rolling(window=20, min_periods=1).mean()
    df["VOL_RATIO"] = (volume / vol_sma_20.replace(0, np.nan)).fillna(1.0)

    # VWAP
    df["VWAP"] = calculate_vwap(df)

    # Candlestick Anatomy (for rejection wick / bull-trap detection)
    candle_range = (high - low).replace(0, np.nan)
    body_top = pd.concat([open_p, close], axis=1).max(axis=1)
    df["UPPER_WICK_PCT"] = (((high - body_top) / candle_range) * 100.0).fillna(0.0)
    df["CLOSE_LOC"] = ((close - low) / candle_range).fillna(0.5)

    # 20-Day Support & Resistance (rolling low/high of completed previous candles)
    df["SUPPORT_20"] = low.shift(1).rolling(window=20, min_periods=5).min()
    df["RESISTANCE_20"] = high.shift(1).rolling(window=20, min_periods=5).max()

    return df
