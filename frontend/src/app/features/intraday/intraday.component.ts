import { Component } from '@angular/core';
import { SetupType, StockAnalysis } from '../../core/models/stock.models';
import { ScanStateService } from '../../core/services/scan-state.service';

@Component({
  selector: 'app-intraday',
  templateUrl: './intraday.component.html',
  styleUrls: ['./intraday.component.scss']
})
export class IntradayComponent {
  indices$ = this.scanState.indices$;
  selectedIndices$ = this.scanState.selectedIndices$;
  results$ = this.scanState.results$;
  summary$ = this.scanState.summary$;
  progress$ = this.scanState.progress$;
  isScanning$ = this.scanState.isScanning$;

  intradayFilter: 'ALL' | 'HIGH_VOL' | 'BREAKOUT' = 'ALL';
  searchQuery = '';

  constructor(private scanState: ScanStateService) {}

  toggleIndex(idx: string): void {
    this.scanState.toggleIndex(idx);
  }

  startScan(): void {
    this.scanState.startScan('intraday');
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

  filterResults(results: StockAnalysis[]): StockAnalysis[] {
    let list = [...results].sort((a, b) => b.indicators.volume_ratio - a.indicators.volume_ratio);

    if (this.intradayFilter === 'HIGH_VOL') {
      list = list.filter((s) => s.indicators.volume_ratio >= 1.2);
    } else if (this.intradayFilter === 'BREAKOUT') {
      list = list.filter((s) => s.setup_type === SetupType.BREAKOUT);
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

  countHighVol(results: StockAnalysis[]): number {
    return results.filter((s) => s.indicators.volume_ratio >= 1.2).length;
  }

  countBreakouts(results: StockAnalysis[]): number {
    return results.filter((s) => s.setup_type === SetupType.BREAKOUT).length;
  }
}
