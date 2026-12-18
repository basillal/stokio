import { Component } from '@angular/core';
import { Router } from '@angular/router';
import { SetupCategory, StockAnalysis } from '../../core/models/stock.models';
import { ScanStateService, TradingMode } from '../../core/services/scan-state.service';

@Component({
  selector: 'app-dashboard',
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.scss']
})
export class DashboardComponent {
  activeMode$ = this.scanState.activeMode$;
  regime$ = this.scanState.regime$;
  results$ = this.scanState.results$;
  summary$ = this.scanState.summary$;
  progress$ = this.scanState.progress$;
  isScanning$ = this.scanState.isScanning$;
  scanStatusMsg$ = this.scanState.scanStatusMsg$;
  watchlist$ = this.scanState.watchlist$;

  constructor(
    private scanState: ScanStateService,
    private router: Router
  ) { }

  selectMode(mode: TradingMode): void {
    this.scanState.setMode(mode);
  }

  openScreener(mode: TradingMode, event?: Event): void {
    event?.stopPropagation();
    this.scanState.setMode(mode);
    this.router.navigate(['/', mode, 'dashboard']);
  }

  startScan(): void {
    this.scanState.startScan(this.scanState.currentMode);
  }

  openStockDetail(stock: StockAnalysis): void {
    this.scanState.openStockDetail(stock);
  }

  getSwingSetups(results: StockAnalysis[]): StockAnalysis[] {
    return this.scanState.getSwingSetups(results);
  }

  getIntradaySetups(results: StockAnalysis[]): StockAnalysis[] {
    return this.scanState.getIntradaySetups(results);
  }

  getOptionSetups(results: StockAnalysis[]): StockAnalysis[] {
    return this.scanState.getOptionSetups(results);
  }

  getModeResults(results: StockAnalysis[], mode: TradingMode): StockAnalysis[] {
    if (mode === 'intraday') {
      const intraday = this.getIntradaySetups(results);
      return intraday.length > 0 ? intraday : results;
    }
    if (mode === 'options') {
      return this.getOptionSetups(results);
    }
    const swing = this.getSwingSetups(results);
    return swing.length > 0 ? swing : results;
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
}
