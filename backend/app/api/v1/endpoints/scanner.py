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

