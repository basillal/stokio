# 🎯 Stokio — Stock Market Quantitative Intelligence Platform

Stokio is a high-performance, algorithmic stock screening and risk intelligence platform for Indian Equities (NSE). It replaces and modernizes legacy monolithic scanners with a decoupled, asynchronous **FastAPI** backend and an interactive **Angular 16+** trading dashboard.

---

## ⚡ Quick Start

### 1. Launch Both Backend & Frontend
Run the all-in-one development orchestrator:
```bash
./scripts/dev.sh
```
- **Web Dashboard**: [http://localhost:4200](http://localhost:4200)
- **Backend API Docs (Swagger)**: [http://localhost:8000/docs](http://localhost:8000/docs)

### 2. Standalone CLI Scanner
You can also run scans directly from the terminal without launching the web server:
```bash
# Scan NIFTY 50
./scripts/run_cli_scan.py --indices NIFTY_50

# Scan multiple indices (e.g. NIFTY 100 + Bank Nifty)
./scripts/run_cli_scan.py --indices NIFTY_100 BANK_NIFTY
```

---

## 🏗️ Architecture

```
stokio/
├── backend/                        # Python 3.12 + FastAPI + Pydantic v2
│   ├── app/
│   │   ├── api/v1/endpoints/       # REST & Server-Sent Events (SSE) streaming
│   │   ├── domain/                 # Type-safe models (StockAnalysis, Indicators, Levels)
│   │   ├── engine/                 # Quantitative calculations (RSI, ATR, EMAs, MACD, Score)
│   │   ├── services/               # Data fetching (yfinance), Universe resolvers, SSE pubsub
│   │   └── data/indices/           # NSE index constituents (NIFTY 50, 100, 200, 500, Sectorals)
│   └── tests/                      # Pytest suite
│
├── frontend/                       # Modern Angular 16+ Application
│   ├── src/app/
│   │   ├── core/                   # Models, HTTP & SSE streaming service
│   │   ├── app.component.html      # Responsive trading terminal UI
│   │   └── styles.scss             # Dark-mode financial theme & variables
│
└── scripts/
    ├── dev.sh                      # Dual-service launcher
    └── run_cli_scan.py             # CLI runner
```

---

## 🔍 The 9 Quantitative Pillars
1. **Trend Alignment**: Price > 20 EMA > 50 EMA, Price > 200 EMA baseline.
2. **RSI Momentum**: 50–68 momentum sweet-spot, avoiding overbought traps (>72).
3. **MACD Divergence**: Bullish signal line crossover and positive zero-line filter.
4. **Volume Footprint**: $\ge 1.2\times$ 20-day average volume confirmation.
5. **Support & Resistance**: 20-day high breakouts and low support bounces.
6. **Dynamic Stop-Loss**: ATR-based trailing buffers (`min(Support - 1%, Price - 1.5 ATR)`).
7. **Risk-to-Reward**: Target 1 minimum $1.5R$, Target 2 $2.5R$.
8. **Downside Risk Ceiling**: Maximum 4.0% downside for 🟢 **Prime Buys**.
9. **Macro NIFTY 50 Regime**: Automatically evaluates parent index trend to prevent buying into high-risk broad market corrections.

---

## 🧪 Testing

### Backend Unit Tests
```bash
cd backend
PYTHONPATH=. ../.venv/bin/pytest tests/ -v
```

### Frontend Build
```bash
cd frontend
npm run build
```

# stokio
