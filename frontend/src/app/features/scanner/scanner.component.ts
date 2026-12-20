import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { SetupCategory, StockAnalysis, UniverseStock } from '../../core/models/stock.models';
import { ScanStateService, TradingMode } from '../../core/services/scan-state.service';

@Component({
  selector: 'app-scanner',
  templateUrl: './scanner.component.html',
  styleUrls: ['./scanner.component.scss']
})
export class ScannerComponent implements OnInit, OnDestroy {
  activeMode$ = this.scanState.activeMode$;
  indices$ = this.scanState.indices$;
  selectedIndices$ = this.scanState.selectedIndices$;
  optionIndices$ = this.scanState.optionIndices$;
  selectedOptionIndices$ = this.scanState.selectedOptionIndices$;
  results$ = this.scanState.results$;
  summary$ = this.scanState.summary$;
  progress$ = this.scanState.progress$;
  isScanning$ = this.scanState.isScanning$;
  universeStocks$ = this.scanState.universeStocks$;

  selectedFilter: 'ALL' | 'PRIME_BUY' | 'WATCHLIST' | 'HIGH_RISK' | 'SELL' = 'ALL';
  searchQuery = '';
  universeSearchQuery = '';
  showUniverseList = false;
  private routeSub?: Subscription;

  constructor(
    private scanState: ScanStateService,
    private route: ActivatedRoute,
    private router: Router
  ) { }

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

  setMode(mode: TradingMode): void {
    this.scanState.setMode(mode);
    this.router.navigate(['/', mode]);
  }

  toggleIndex(idx: string): void {
    this.scanState.toggleIndex(idx);
  }

  startScan(): void {
    this.scanState.startScan(this.scanState.currentMode);
  }

  openStockDetail(stock: StockAnalysis): void {
    this.scanState.openStockDetail(stock);
  }

  toggleWatchlist(symbol: string, event: Event): void {
    event.stopPropagation();
    this.scanState.toggleWatchlist(symbol);
  }

  isWatchlisted(symbol: string): boolean {
    return this.scanState.isWatchlisted(symbol);
  }

  filterResults(results: StockAnalysis[], mode: TradingMode): StockAnalysis[] {
    let list = results;

    if (mode === 'intraday') {
      const intraday = this.scanState.getIntradaySetups(results);
      list = intraday.length > 0 ? intraday : results;
    } else if (mode === 'options') {
      list = this.scanState.getOptionSetups(results);
    }

    if (this.selectedFilter === 'SELL') {
      list = list
        .filter((s) => this.isSellSignal(s))
        .sort((a, b) => a.score - b.score || a.indicators.rsi - b.indicators.rsi);
    } else if (this.selectedFilter !== 'ALL') {
      list = list.filter((s) => s.category === this.selectedFilter);
    }

    const q = this.searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (s) =>
          s.symbol.toLowerCase().includes(q) ||
          s.company_name.toLowerCase().includes(q) ||
          s.setup_type.toLowerCase().includes(q)
      );
    }
    return list;
  }

  getOptionSetups(results: StockAnalysis[]): StockAnalysis[] {
    return this.scanState.getOptionSetups(results);
  }

  getAtmStrike(price: number): number {
    return this.scanState.getAtmStrike(price);
  }

  getOptionBias(stock: StockAnalysis): { label: string; type: 'ce' | 'pe' | 'neutral' } {
    return this.scanState.getOptionBias(stock);
  }

  countPrime(results: StockAnalysis[]): number {
    return this.scanState.countByCategory(results, SetupCategory.PRIME_BUY);
  }

  countWatch(results: StockAnalysis[]): number {
    return this.scanState.countByCategory(results, SetupCategory.WATCHLIST);
  }

  countRisk(results: StockAnalysis[]): number {
    return this.scanState.countByCategory(results, SetupCategory.HIGH_RISK);
  }

  isSellSignal(s: StockAnalysis): boolean {
    return (
      s.category === SetupCategory.HIGH_RISK ||
      s.score <= 4.0 ||
      (s.indicators.price < s.indicators.ema_20 && (s.indicators.rsi < 45 || s.indicators.macd_hist < 0))
    );
  }

  countSell(results: StockAnalysis[]): number {
    return results.filter((s) => this.isSellSignal(s)).length;
  }

  toggleUniverseList(): void {
    this.showUniverseList = !this.showUniverseList;
  }

  filterUniverseStocks(stocks: UniverseStock[]): UniverseStock[] {
    const q = this.universeSearchQuery.trim().toLowerCase();
    if (!q) {
      return stocks;
    }
    return stocks.filter(
      (s) =>
        s.symbol.toLowerCase().includes(q) ||
        s.company_name.toLowerCase().includes(q) ||
        s.industry.toLowerCase().includes(q) ||
        s.isin.toLowerCase().includes(q)
    );
  }

  findScannedStock(symbol: string, results: StockAnalysis[]): StockAnalysis | undefined {
    return results.find((r) => r.symbol.toUpperCase() === symbol.toUpperCase());
  }
}
