#!/usr/bin/env python3
"""
Stokio Standalone CLI Scanner
"""
import sys
import argparse
import asyncio
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent / "backend"
sys.path.insert(0, str(BASE_DIR))

from app.domain.models import ScanRequest
from app.services.scanner_service import scanner_service

async def run_cli(indices, min_price, max_price):
    print(f"\n[STOKIO] Initializing scan on {indices}...")
    req = ScanRequest(indices=indices, min_price=min_price, max_price=max_price)
    
    async for event in scanner_service.run_scan_stream(req):
        ev_type = event.get("type")
        if ev_type == "status":
            print(f"[*] {event.get('message')}")
        elif ev_type == "regime":
            r = event.get("data", {})
            print(f"\n=======================================================")
            print(f" MARKET REGIME: {r.get('regime')} (NIFTY 50: ₹{r.get('nifty_price')})")
            print(f" Summary: {r.get('summary')}")
            print(f" Guidance: {r.get('guidance')}")
            print(f"=======================================================\n")
        elif ev_type == "progress":
            sym = event.get("current_symbol")
            comp = event.get("completed")
            tot = event.get("total")
            pct = event.get("percent")
            print(f"[{comp}/{tot} - {pct}%] Analyzing: {sym:<12}", end="\r")
        elif ev_type == "stock_analyzed":
            s = event.get("data", {})
            cat = s.get("category")
            if cat == "PRIME_BUY":
                sym = s.get("symbol")
                score = s.get("score")
                price = s.get("indicators", {}).get("price")
                levels = s.get("trade_levels", {})
                print(f"\n🟢 PRIME BUY: {sym:<10} | Price: ₹{price} | Score: {score}/10 | SL: ₹{levels.get('stop_loss')} | T1: ₹{levels.get('target_1')} (Risk: {levels.get('risk_pct')}%)")
        elif ev_type == "complete":
            summary = event.get("summary", {})
            print(f"\n\n================ SCAN COMPLETED ================")
            print(f"Total Analyzed: {summary.get('total_scanned')}")
            print(f"🟢 Prime Buys:   {summary.get('prime_buys_count')}")
            print(f"🟡 Watchlist:    {summary.get('watchlist_count')}")
            print(f"🔴 High Risk:    {summary.get('high_risk_count')}")
            print(f"Time Taken:     {summary.get('scan_time_seconds')}s")
            print(f"================================================\n")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Stokio CLI Scanner")
    parser.add_argument("--indices", nargs="+", default=["NIFTY_50"], help="Indices to scan")
    parser.add_argument("--min-price", type=float, default=50.0, help="Minimum stock price")
    parser.add_argument("--max-price", type=float, default=10000.0, help="Maximum stock price")
    args = parser.parse_args()

    asyncio.run(run_cli(args.indices, args.min_price, args.max_price))

