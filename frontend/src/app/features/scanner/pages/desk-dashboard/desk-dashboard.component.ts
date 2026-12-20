import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { SetupCategory, SetupType, StockAnalysis } from '../../../../core/models/stock.models';
import { OptionTradePlan, ScanStateService, TradingMode } from '../../../../core/services/scan-state.service';

@Component({
  selector: 'app-desk-dashboard',
  templateUrl: './desk-dashboard.component.html',
  styleUrls: ['./desk-dashboard.component.scss']
})
export class DeskDashboardComponent implements OnInit, OnDestroy {
  activeMode$ = this.scanState.activeMode$;
  regime$ = this.scanState.regime$;
  results$ = this.scanState.results$;
  progress$ = this.scanState.progress$;
  isScanning$ = this.scanState.isScanning$;
  activeFilter: 'all' | 'going_breakout' | 'prime' | 'sell' = 'all';
  selectedOptionSymbol = '^NSEI';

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

  startScan(): void {
    this.scanState.startScan(this.scanState.currentMode);
  }

  openDetail(stock: StockAnalysis): void {
    this.scanState.openStockDetail(stock);
  }

  getModeResults(results: StockAnalysis[], mode: TradingMode): StockAnalysis[] {
    if (mode === 'intraday') {
      const intraday = this.scanState.getIntradaySetups(results);
      return intraday.length > 0 ? intraday : results;
    }
    if (mode === 'options') {
      return this.scanState.getOptionSetups(results);
    }
    const swing = this.scanState.getSwingSetups(results);
    return swing.length > 0 ? swing : results;
  }

  getModeLabel(mode: TradingMode): string {
    if (mode === 'intraday') return 'Intraday';
    if (mode === 'options') return 'Option Trade';
    return 'Swing';
  }

  getModeDescription(mode: TradingMode): string {
    if (mode === 'intraday') {
      return 'Same-day momentum setups with elevated relative volume and tight ATR stop losses.';
    }
    if (mode === 'options') {
      return 'Index-only option setups with ATM strike, CE/PE directional bias, and ATR expected move.';
    }
    return '3–15 day positional equity setups with EMA alignment and 1.5R–2.5R swing targets.';
  }

  countPrime(list: StockAnalysis[]): number {
    return list.filter((s) => s.category === SetupCategory.PRIME_BUY).length;
  }

  countWatch(list: StockAnalysis[]): number {
    return list.filter((s) => s.category === SetupCategory.WATCHLIST).length;
  }

  avgScore(list: StockAnalysis[]): string {
    if (!list.length) return '0.0';
    return (list.reduce((acc, s) => acc + s.score, 0) / list.length).toFixed(1);
  }

  countHighVolume(list: StockAnalysis[]): number {
    return list.filter((s) => s.indicators.volume_ratio >= 1.2).length;
  }

  setFilter(filter: 'all' | 'going_breakout' | 'prime' | 'sell'): void {
    this.activeFilter = filter;
  }

  isGoingBreakout(s: StockAnalysis): boolean {
    if (s.setup_type === SetupType.BREAKOUT) return true;
    const room = s.indicators.room_to_resistance_pct;
    return (
      room >= 0 &&
      room <= 4.0 &&
      s.indicators.price >= s.indicators.ema_20 &&
      s.indicators.rsi >= 50
    );
  }

  isSellSignal(s: StockAnalysis): boolean {
    return (
      s.category === SetupCategory.HIGH_RISK ||
      s.score <= 4.0 ||
      (s.indicators.price < s.indicators.ema_20 && (s.indicators.rsi < 45 || s.indicators.macd_hist < 0))
    );
  }

  countGoingBreakout(list: StockAnalysis[]): number {
    return list.filter((s) => this.isGoingBreakout(s)).length;
  }

  countSellSignals(list: StockAnalysis[]): number {
    return list.filter((s) => this.isSellSignal(s)).length;
  }

  getFilteredResults(list: StockAnalysis[]): StockAnalysis[] {
    if (this.activeFilter === 'going_breakout') {
      return list
        .filter((s) => this.isGoingBreakout(s))
        .sort((a, b) => a.indicators.room_to_resistance_pct - b.indicators.room_to_resistance_pct || b.score - a.score);
    }
    if (this.activeFilter === 'prime') {
      return list.filter((s) => s.category === SetupCategory.PRIME_BUY);
    }
    if (this.activeFilter === 'sell') {
      return list
        .filter((s) => this.isSellSignal(s))
        .sort((a, b) => a.score - b.score || a.indicators.rsi - b.indicators.rsi);
    }
    return list;
  }

  getOptionBias(stock: StockAnalysis) {
    return this.scanState.getOptionBias(stock);
  }

  getAtmStrike(price: number): number {
    return this.scanState.getAtmStrike(price);
  }

  selectOptionIndex(stock: StockAnalysis): void {
    this.selectedOptionSymbol = stock.symbol;
  }

  getActiveOptionPlan(list: StockAnalysis[]): OptionTradePlan | null {
    if (!list.length) return null;
    const match =
      list.find((s) => s.symbol === this.selectedOptionSymbol) ||
      list.find((s) => s.symbol === '^NSEI') ||
      list[0];
    return match ? this.scanState.getOptionTradePlan(match) : null;
  }
}

