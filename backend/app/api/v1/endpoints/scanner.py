import json
import asyncio
from fastapi import APIRouter, HTTPException, Query
from sse_starlette.sse import EventSourceResponse

from app.domain.models import ScanRequest, ScanResponse, RegimeAnalysis, StockAnalysis
from app.services.scanner_service import scanner_service
from app.services.universe_service import get_available_indices, get_index_constituents
from app.services.data_provider import DataProvider
from app.engine.regime_engine import analyze_market_regime
from app.engine.indicators import add_indicators
from app.engine.scoring_engine import evaluate_stock

router = APIRouter(prefix="/scanner", tags=["scanner"])

@router.get("/indices")
def list_indices():
    return {"indices": get_available_indices()}

@router.get("/universe")
def list_universe_stocks(indices: str = Query(default="NIFTY_50", description="Comma-separated index names")):
    idx_list = [i.strip() for i in indices.split(",") if i.strip()]
    stocks = get_index_constituents(idx_list)
    return {"indices": idx_list, "total": len(stocks), "stocks": stocks}

@router.get("/regime", response_model=RegimeAnalysis)
async def get_market_regime():
    loop = asyncio.get_event_loop()
    df_nifty = await loop.run_in_executor(None, DataProvider.fetch_nifty_50)
    if df_nifty is None or df_nifty.empty:
        raise HTTPException(status_code=503, detail="Unable to retrieve NIFTY 50 data from market data provider")
    return analyze_market_regime(df_nifty)

@router.get("/latest", response_model=ScanResponse)
def get_latest_scan_results():
    if not scanner_service.latest_result:
        raise HTTPException(status_code=404, detail="No scan results available yet. Run a scan first.")
    return scanner_service.latest_result

@router.post("/cancel")
def cancel_active_scan():
    cancelled = scanner_service.cancel_scan()
    return {"cancelled": cancelled}

@router.post("/stream")
async def stream_scan(request: ScanRequest):
    async def event_generator():
        async for event in scanner_service.run_scan_stream(request):
            yield {
                "event": "message",
                "data": json.dumps(event, default=str)
            }

    return EventSourceResponse(event_generator())


@router.get("/history/{symbol}")
async def get_symbol_history(
    symbol: str,
    interval: str = Query(default="5m", description="Chart interval: 1m, 5m, 10m, 30m, 1d"),
):
    """Fetches OHLCV candlestick bars for TradingView lightweight-charts, supporting 1m, 5m, 10m, 30m, 1d."""
    valid_map = {
        "1m": ("5d", "1m", False),
        "5m": ("1mo", "5m", False),
        "10m": ("1mo", "5m", True),
        "30m": ("1mo", "30m", False),
        "1d": ("6mo", "1d", False),
    }
    if interval not in valid_map:
        raise HTTPException(status_code=400, detail="Unsupported interval. Use 1m, 5m, 10m, 30m, or 1d.")

    period, yf_interval, resample_10m = valid_map[interval]
    loop = asyncio.get_event_loop()
    df = await loop.run_in_executor(None, DataProvider.fetch_ticker_data, symbol, period, yf_interval)

    if df is None or df.empty:
        raise HTTPException(status_code=404, detail=f"No historical candles found for {symbol} ({interval})")

    if resample_10m:
        agg = {"Open": "first", "High": "max", "Low": "min", "Close": "last"}
        if "Volume" in df.columns:
            agg["Volume"] = "sum"
        df = df.resample("10min").agg(agg).dropna(subset=["Close"])

    candles = []
    for idx, row in df.iterrows():
        ts = int(idx.timestamp()) if hasattr(idx, "timestamp") else 0
        if ts <= 0:
            continue
        candles.append({
            "time": ts,
            "open": round(float(row["Open"]), 2),
            "high": round(float(row["High"]), 2),
            "low": round(float(row["Low"]), 2),
            "close": round(float(row["Close"]), 2),
            "volume": int(row["Volume"]) if "Volume" in df.columns and row["Volume"] == row["Volume"] else 0,
        })

    return {"symbol": symbol, "interval": interval, "candles": candles}


@router.get("/stock/{symbol}", response_model=StockAnalysis)
async def analyze_single_stock(
    symbol: str,
    mode: str = Query(default="swing", description="Trading mode: swing, intraday, or options"),
):
    """Fetches and evaluates any individual NSE/BSE stock or index symbol (e.g. SWIGGY or SWIGGY.NS)."""
    raw = symbol.strip().upper()
    if not raw:
        raise HTTPException(status_code=400, detail="Symbol is required")

    candidates = [raw] if (raw.endswith(".NS") or raw.endswith(".BO") or raw.startswith("^")) else [f"{raw}.NS", raw]
    loop = asyncio.get_event_loop()

    df = None
    resolved_sym = candidates[0]
    for cand in candidates:
        fetched = await loop.run_in_executor(None, DataProvider.fetch_ticker_data, cand, "6mo", "1d")
        if fetched is not None and len(fetched) >= 15:
            df = fetched
            resolved_sym = cand
            break

    if df is None or df.empty:
        raise HTTPException(status_code=404, detail=f"No market data found for '{symbol}'")

    df_nifty = await loop.run_in_executor(None, DataProvider.fetch_nifty_50)
    regime = analyze_market_regime(df_nifty) if (df_nifty is not None and not df_nifty.empty) else None

    df_calc = add_indicators(df)
    clean_name = resolved_sym.replace(".NS", "").replace(".BO", "")
    analysis = evaluate_stock(resolved_sym, df_calc, company_name=clean_name, regime=regime, mode=mode)
    return analysis


@router.get("/intel/{symbol}")
async def get_stock_intel(symbol: str):
    """Fetches latest news and key market fundamentals (52W range, Market Cap, P/E, Sector) for a symbol."""
    import yfinance as yf
    from datetime import datetime, timezone

    raw = symbol.strip().upper()
    if not raw:
        raise HTTPException(status_code=400, detail="Symbol is required")
    sym = raw if (raw.endswith(".NS") or raw.endswith(".BO") or raw.startswith("^")) else f"{raw}.NS"

    def _fetch():
        ticker = yf.Ticker(sym)
        info = {}
        try:
            info = ticker.info or {}
        except Exception:
            info = {}

        raw_news = []
        try:
            raw_news = ticker.news or []
        except Exception:
            raw_news = []

        news_items = []
        for item in raw_news[:6]:
            if not isinstance(item, dict):
                continue
            content = item.get("content") if isinstance(item.get("content"), dict) else None
            if content:
                title = content.get("title") or ""
                provider = content.get("provider") or {}
                publisher = provider.get("displayName") if isinstance(provider, dict) else "Market News"
                canon = content.get("canonicalUrl") or content.get("clickThroughUrl") or {}
                link = canon.get("url") if isinstance(canon, dict) else ""
                pub_date = content.get("pubDate") or ""
                published_str = pub_date[:16].replace("T", " ") if pub_date else ""
            else:
                title = item.get("title") or ""
                publisher = item.get("publisher") or "Market News"
                link = item.get("link") or ""
                ts = item.get("providerPublishTime")
                published_str = (
                    datetime.fromtimestamp(ts, tz=timezone.utc).strftime("%d %b %H:%M")
                    if isinstance(ts, (int, float)) and ts > 0
                    else ""
                )
            if title:
                news_items.append({
                    "title": title,
                    "publisher": publisher or "Market News",
                    "link": link or "",
                    "published_at": published_str,
                })

        mcap = info.get("marketCap")
        mcap_cr = round(mcap / 1e7, 0) if isinstance(mcap, (int, float)) and mcap > 0 else None
        pe = info.get("trailingPE")
        pe_val = round(float(pe), 2) if isinstance(pe, (int, float)) else None
        w52h = info.get("fiftyTwoWeekHigh")
        w52l = info.get("fiftyTwoWeekLow")
        day_h = info.get("dayHigh")
        day_l = info.get("dayLow")
        prev_o = None
        prev_h = None
        prev_l = None
        prev_c = info.get("previousClose")

        try:
            hist = ticker.history(period="5d", interval="1d")
            if hist is not None and not hist.empty:
                last_row = hist.iloc[-1]
                if day_h is None:
                    day_h = float(last_row["High"])
                if day_l is None:
                    day_l = float(last_row["Low"])
                if len(hist) >= 2:
                    prev_row = hist.iloc[-2]
                    prev_o = float(prev_row["Open"])
                    prev_h = float(prev_row["High"])
                    prev_l = float(prev_row["Low"])
                    prev_c = float(prev_row["Close"])
        except Exception:
            pass

        return {
            "symbol": sym,
            "fundamentals": {
                "sector": info.get("sector") or ("Index" if sym.startswith("^") else "NSE Equity"),
                "industry": info.get("industry") or "",
                "market_cap_cr": mcap_cr,
                "pe_ratio": pe_val,
                "week_52_high": round(float(w52h), 2) if isinstance(w52h, (int, float)) else None,
                "week_52_low": round(float(w52l), 2) if isinstance(w52l, (int, float)) else None,
                "day_high": round(float(day_h), 2) if isinstance(day_h, (int, float)) else None,
                "day_low": round(float(day_l), 2) if isinstance(day_l, (int, float)) else None,
                "prev_open": round(float(prev_o), 2) if isinstance(prev_o, (int, float)) else None,
                "prev_high": round(float(prev_h), 2) if isinstance(prev_h, (int, float)) else None,
                "prev_low": round(float(prev_l), 2) if isinstance(prev_l, (int, float)) else None,
                "prev_close": round(float(prev_c), 2) if isinstance(prev_c, (int, float)) else None,
            },
            "news": news_items,
        }

    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(None, _fetch)

