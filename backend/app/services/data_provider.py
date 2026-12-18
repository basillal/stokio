import concurrent.futures
import logging
import threading
import time
from typing import Dict, List, Optional, Tuple
import pandas as pd
import yfinance as yf

logger = logging.getLogger("stokio.data_provider")

CACHE_TTL_SECONDS = 300  # 5 minutes
YF_REQUEST_TIMEOUT = 15  # seconds per yfinance HTTP call
_CACHE_LOCK = threading.Lock()
_CACHE: Dict[Tuple[str, str, str], Tuple[float, Optional[pd.DataFrame]]] = {}


def _format_ticker(symbol: str, exchange_suffix: str = ".NS") -> str:
    if not exchange_suffix or symbol.endswith(exchange_suffix) or symbol.startswith("^"):
        return symbol
    return f"{symbol}{exchange_suffix}"


def _clean_ohlcv_df(df: Optional[pd.DataFrame]) -> Optional[pd.DataFrame]:
    if df is None or df.empty:
        return None
    if isinstance(df.columns, pd.MultiIndex):
        df = df.copy()
        df.columns = df.columns.get_level_values(0)
    # Drop rows where Close is NaN (common in batch downloads across different trading calendars)
    if "Close" not in df.columns:
        return None
    df = df.dropna(subset=["Close"])
    if len(df) < 30:
        return None
    return df


class DataProvider:
    @staticmethod
    def clear_cache() -> None:
        with _CACHE_LOCK:
            _CACHE.clear()

    @staticmethod
    def fetch_ticker_data(
        symbol: str,
        period: str = "1y",
        interval: str = "1d",
        exchange_suffix: str = ".NS",
    ) -> Optional[pd.DataFrame]:
        ticker = _format_ticker(symbol, exchange_suffix)
        cache_key = (ticker, period, interval)
        now = time.monotonic()

        with _CACHE_LOCK:
            cached = _CACHE.get(cache_key)
            if cached is not None:
                ts, cached_df = cached
                if now - ts < CACHE_TTL_SECONDS:
                    return cached_df.copy() if cached_df is not None else None

        try:
            df = yf.download(
                ticker,
                period=period,
                interval=interval,
                progress=False,
                auto_adjust=True,
                threads=False,
                timeout=YF_REQUEST_TIMEOUT,
            )
            cleaned = _clean_ohlcv_df(df)
            with _CACHE_LOCK:
                _CACHE[cache_key] = (now, cleaned.copy() if cleaned is not None else None)
            return cleaned
        except Exception as e:
            logger.warning(f"Failed fetching {ticker}: {e}")
            return None

    @staticmethod
    def fetch_nifty_50(period: str = "1y", interval: str = "1d") -> Optional[pd.DataFrame]:
        return DataProvider.fetch_ticker_data("^NSEI", period=period, interval=interval, exchange_suffix="")

    @staticmethod
    def fetch_batch_chunk(
        symbols: List[str],
        period: str = "1y",
        interval: str = "1d",
        exchange_suffix: str = ".NS",
    ) -> Dict[str, Optional[pd.DataFrame]]:
        """
        Fetches a chunk of symbols in a single batch yf.download() call,
        serving any fresh entries from the in-memory cache first.
        """
        results: Dict[str, Optional[pd.DataFrame]] = {}
        to_fetch: List[Tuple[str, str]] = []  # (original_symbol, formatted_ticker)
        now = time.monotonic()

        with _CACHE_LOCK:
            for sym in symbols:
                ticker = _format_ticker(sym, exchange_suffix)
                cache_key = (ticker, period, interval)
                cached = _CACHE.get(cache_key)
                if cached is not None:
                    ts, cached_df = cached
                    if now - ts < CACHE_TTL_SECONDS:
                        results[sym] = cached_df.copy() if cached_df is not None else None
                        continue
                to_fetch.append((sym, ticker))

        if not to_fetch:
            return results

        if len(to_fetch) == 1:
            sym, _ = to_fetch[0]
            results[sym] = DataProvider.fetch_ticker_data(
                sym, period=period, interval=interval, exchange_suffix=exchange_suffix
            )
            return results

        tickers_list = [t for _, t in to_fetch]
        try:
            raw = yf.download(
                tickers_list,
                period=period,
                interval=interval,
                group_by="ticker",
                progress=False,
                auto_adjust=True,
                threads=True,
                timeout=YF_REQUEST_TIMEOUT,
            )
        except Exception as e:
            logger.warning(f"Batch yf.download failed for {len(tickers_list)} tickers: {e}")
            for sym, _ in to_fetch:
                results[sym] = None
            return results

        if raw is None or raw.empty:
            with _CACHE_LOCK:
                for sym, ticker in to_fetch:
                    _CACHE[(ticker, period, interval)] = (now, None)
                    results[sym] = None
            return results

        is_multi = isinstance(raw.columns, pd.MultiIndex)
        top_level = set(raw.columns.get_level_values(0)) if is_multi else set()

        with _CACHE_LOCK:
            for sym, ticker in to_fetch:
                sub_df = None
                if is_multi and ticker in top_level:
                    sub_df = _clean_ohlcv_df(raw[ticker])
                elif not is_multi and len(to_fetch) == 1:
                    sub_df = _clean_ohlcv_df(raw)

                _CACHE[(ticker, period, interval)] = (now, sub_df.copy() if sub_df is not None else None)
                results[sym] = sub_df

        return results

    @staticmethod
    def fetch_batch_data(
        symbols: List[str],
        period: str = "1y",
        interval: str = "1d",
        exchange_suffix: str = ".NS",
        chunk_size: int = 40,
        max_workers: int = 4,
    ) -> Dict[str, pd.DataFrame]:
        results: Dict[str, pd.DataFrame] = {}
        chunks = [symbols[i:i + chunk_size] for i in range(0, len(symbols), chunk_size)]

        with concurrent.futures.ThreadPoolExecutor(max_workers=max_workers) as executor:
            futures = [
                executor.submit(
                    DataProvider.fetch_batch_chunk,
                    chunk,
                    period,
                    interval,
                    exchange_suffix,
                )
                for chunk in chunks
            ]
            for future in concurrent.futures.as_completed(futures):
                chunk_res = future.result()
                for sym, df in chunk_res.items():
                    if df is not None and not df.empty:
                        results[sym] = df

        return results
