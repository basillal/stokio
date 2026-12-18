import asyncio
import logging
import time
from datetime import datetime, timezone
from typing import AsyncGenerator, Dict, Any, List, Optional

from app.domain.models import ScanRequest, ScanResponse, ScanSummary, StockAnalysis, RegimeAnalysis
from app.domain.enums import MarketRegime, SetupCategory
from app.services.universe_service import resolve_symbols_for_indices, resolve_option_indices
from app.services.data_provider import DataProvider
from app.engine.indicators import add_indicators
from app.engine.regime_engine import analyze_market_regime
from app.engine.scoring_engine import evaluate_stock

logger = logging.getLogger("stokio.scanner_service")

BATCH_SIZE = 40
REGIME_TIMEOUT_SECONDS = 12.0
BATCH_FETCH_TIMEOUT_SECONDS = 25.0


class ScannerService:
    def __init__(self):
        self.latest_result: Optional[ScanResponse] = None
        self.is_scanning: bool = False
        self._cancel_requested: bool = False

    def cancel_scan(self) -> bool:
        if self.is_scanning:
            self._cancel_requested = True
            return True
        return False

    async def run_scan_stream(self, request: ScanRequest) -> AsyncGenerator[Dict[str, Any], None]:
        if self.is_scanning:
            yield {"type": "error", "message": "A scan is already in progress"}
            return

        self.is_scanning = True
        self._cancel_requested = False
        start_time = time.time()

        try:
            mode = (request.mode or "swing").lower()
            if mode == "intraday":
                period, interval = "1mo", "15m"
            else:
                period, interval = "1y", "1d"

            yield {"type": "status", "message": "Resolving index universe..."}
            if mode in ("option", "options"):
                symbol_map = resolve_option_indices(request.indices)
            else:
                symbol_map = resolve_symbols_for_indices(request.indices, request.custom_symbols)

            symbols = list(symbol_map.keys())
            total = len(symbols)
            yield {"type": "universe_ready", "total": total, "indices": request.indices}

            # 1. Macro Regime Check (bounded timeout so it never hangs)
            yield {"type": "status", "message": "Analyzing NIFTY 50 macro regime..."}
            loop = asyncio.get_running_loop()
            df_nifty = None
            try:
                df_nifty = await asyncio.wait_for(
                    loop.run_in_executor(None, DataProvider.fetch_nifty_50),
                    timeout=REGIME_TIMEOUT_SECONDS,
                )
            except asyncio.TimeoutError:
                logger.warning("NIFTY 50 regime fetch timed out; using fallback")
            except Exception as e:
                logger.warning(f"NIFTY 50 regime fetch error: {e}")

            if df_nifty is not None and not df_nifty.empty:
                regime = analyze_market_regime(df_nifty)
            else:
                regime = RegimeAnalysis(
                    regime=MarketRegime.RANGEBOUND,
                    nifty_price=0.0,
                    ema_20=0.0,
                    ema_50=0.0,
                    ema_200=0.0,
                    rsi=50.0,
                    summary="NIFTY Data Unavailable (Offline fallback)",
                    guidance="Proceeding with normal risk parameters.",
                )

            yield {"type": "regime", "data": regime.model_dump()}

            # 2. Fast Batched Market Data Fetch + Vectorized Evaluation
            processed = 0
            analyzed_stocks: List[StockAnalysis] = []
            batches = [symbols[i:i + BATCH_SIZE] for i in range(0, total, BATCH_SIZE)]

            for batch_idx, batch in enumerate(batches, start=1):
                if self._cancel_requested:
                    yield {"type": "error", "message": "Scan cancelled by user"}
                    return

                yield {
                    "type": "status",
                    "message": f"Fetching batch {batch_idx}/{len(batches)} ({len(batch)} symbols)...",
                }

                batch_data: Dict[str, Any] = {}
                try:
                    batch_data = await asyncio.wait_for(
                        loop.run_in_executor(
                            None,
                            DataProvider.fetch_batch_chunk,
                            batch,
                            period,
                            interval,
                            ".NS",
                        ),
                        timeout=BATCH_FETCH_TIMEOUT_SECONDS,
                    )
                except asyncio.TimeoutError:
                    logger.warning(f"Batch {batch_idx} timed out after {BATCH_FETCH_TIMEOUT_SECONDS}s")
                    yield {
                        "type": "status",
                        "message": f"Batch {batch_idx} timed out — continuing with remaining symbols...",
                    }
                except Exception as e:
                    logger.warning(f"Batch {batch_idx} error: {e}")

                for sym in batch:
                    if self._cancel_requested:
                        yield {"type": "error", "message": "Scan cancelled by user"}
                        return

                    c_name = symbol_map.get(sym, sym)
                    df = batch_data.get(sym)
                    analysis: Optional[StockAnalysis] = None

                    if df is not None and len(df) >= 30:
                        try:
                            df_calc = add_indicators(df)
                            last_price = float(df_calc.iloc[-1]["Close"])
                            if request.min_price <= last_price <= request.max_price:
                                analysis = evaluate_stock(
                                    sym, df_calc, company_name=c_name, regime=regime, mode=mode
                                )
                        except Exception as e:
                            logger.debug(f"Evaluation failed for {sym}: {e}")

                    processed += 1
                    yield {
                        "type": "progress",
                        "current_symbol": sym,
                        "company_name": c_name,
                        "completed": processed,
                        "total": total,
                        "percent": round((processed / total) * 100, 1) if total > 0 else 0,
                    }

                    if analysis is not None:
                        analyzed_stocks.append(analysis)
                        yield {"type": "stock_analyzed", "data": analysis.model_dump()}

                # Yield control briefly between batches so SSE flushes promptly
                await asyncio.sleep(0)

            # 3. Final summary compilation
            analyzed_stocks.sort(key=lambda s: s.score, reverse=True)
            prime_count = sum(1 for s in analyzed_stocks if s.category == SetupCategory.PRIME_BUY)
            watch_count = sum(1 for s in analyzed_stocks if s.category == SetupCategory.WATCHLIST)
            risk_count = sum(1 for s in analyzed_stocks if s.category == SetupCategory.HIGH_RISK)

            summary = ScanSummary(
                total_scanned=len(analyzed_stocks),
                prime_buys_count=prime_count,
                watchlist_count=watch_count,
                high_risk_count=risk_count,
                market_regime=regime,
                scan_time_seconds=round(time.time() - start_time, 2),
                completed_at=datetime.now(timezone.utc),
            )

            self.latest_result = ScanResponse(summary=summary, results=analyzed_stocks)

            yield {
                "type": "complete",
                "summary": summary.model_dump(),
                "total_results": len(analyzed_stocks),
            }

        except asyncio.CancelledError:
            logger.info("Scan stream cancelled by client disconnect")
            raise
        except Exception as e:
            logger.exception("Scan failed")
            yield {"type": "error", "message": str(e)}
        finally:
            self.is_scanning = False
            self._cancel_requested = False


scanner_service = ScannerService()
