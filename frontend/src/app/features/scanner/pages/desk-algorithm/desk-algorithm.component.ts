import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { ScanStateService, TradingMode } from '../../../../core/services/scan-state.service';

interface AlgoRule {
  title: string;
  formula: string;
  detail: string;
}

@Component({
  selector: 'app-desk-algorithm',
  templateUrl: './desk-algorithm.component.html',
  styleUrls: ['./desk-algorithm.component.scss']
})
export class DeskAlgorithmComponent implements OnInit, OnDestroy {
  activeMode$ = this.scanState.activeMode$;
  private routeSub?: Subscription;

  constructor(
    private scanState: ScanStateService,
    private route: ActivatedRoute
  ) {}

  ngOnInit(): void {
    this.routeSub = (this.route.parent?.data || this.route.data).subscribe((data) => {
      const mode = data['mode'] as TradingMode | undefined;
      if (mode) {
        this.scanState.setMode(mode);
      }
    });
  }

  ngOnDestroy(): void {
    this.routeSub?.unsubscribe();
  }

  getModeLabel(mode: TradingMode): string {
    if (mode === 'intraday') return 'Intraday';
    if (mode === 'options') return 'Option Trade';
    return 'Swing';
  }

  getModeSummary(mode: TradingMode): string {
    if (mode === 'intraday') {
      return 'Filters NSE equities with elevated relative volume, active momentum candles, and tight ATR stop-loss levels for same-day execution.';
    }
    if (mode === 'options') {
      return 'Evaluates liquid NSE/BSE indices only (NIFTY 50, BANK NIFTY, FINNIFTY, MIDCPNIFTY, SENSEX), computes ATM strikes, CE/PE bias, and ATR expected move.';
    }
    return 'Identifies 3–15 day positional equity setups using multi-timeframe EMA alignment, RSI momentum sweet-spots, 20-day S/R levels, and 1.5R–2.5R targets.';
  }

  getModeRules(mode: TradingMode): AlgoRule[] {
    if (mode === 'intraday') {
      return [
        {
          title: 'Volume Surge Filter',
          formula: 'Volume Ratio >= 1.1x (20D Avg)',
          detail: 'Prioritizes stocks with active institutional or intraday participation.'
        },
        {
          title: 'Momentum Window',
          formula: 'RSI (14) between 50 and 68',
          detail: 'Captures directional strength while avoiding late overbought exhaustion (> 72).'
        },
        {
          title: 'Tight Stop Loss',
          formula: 'min(20D Support - 1%, Price - 1.5 * ATR)',
          detail: 'Protects intraday capital with volatility-adjusted stop placement.'
        },
        {
          title: 'Profit Targets',
          formula: 'Target 1 >= 1.5R | Target 2 = 2.5R',
          detail: 'Ensures asymmetric reward relative to intraday risk.'
        }
      ];
    }

    if (mode === 'options') {
      return [
        {
          title: 'Index-Only Universe',
          formula: 'NIFTY, BANKNIFTY, FINNIFTY, MIDCPNIFTY, SENSEX',
          detail: 'Excludes individual stocks so option liquidity and spreads remain tight.'
        },
        {
          title: 'ATM Strike Calculation',
          formula: 'round(Index Price / 50) * 50',
          detail: 'Automatically identifies the nearest At-The-Money strike for CE/PE selection.'
        },
        {
          title: 'CE / PE Directional Bias',
          formula: 'Price > 20 EMA & RSI >= 52 => Bullish (CE)',
          detail: 'Derives Bullish (CE), Bearish (PE), or Neutral (Iron Condor/Strangle) bias.'
        },
        {
          title: 'Expected Move Range',
          formula: 'Price +/- 1.0 * ATR (14)',
          detail: 'Estimates daily/swing index range for strike selection and hedging.'
        }
      ];
    }

    return [
      {
        title: 'Triple EMA Alignment',
        formula: 'Price > 20 EMA > 50 EMA > 200 EMA',
        detail: 'Confirms short, medium, and long-term uptrend structure.'
      },
      {
        title: 'RSI & MACD Confirmation',
        formula: 'RSI 50–68 & MACD > Signal Line',
        detail: 'Verifies healthy momentum continuation without overextension.'
      },
      {
        title: 'Downside Risk Ceiling',
        formula: 'Risk % <= 4.0% for Prime Buys',
        detail: 'Caps stop-loss distance to protect swing portfolio drawdown.'
      },
      {
        title: 'Macro Regime Gate',
        formula: 'NIFTY 50 Trend (Bullish / Rangebound / Bearish)',
        detail: 'Adjusts conviction based on broader market direction.'
      }
    ];
  }
}

