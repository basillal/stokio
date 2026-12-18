import { Component } from '@angular/core';
import { SetupCategory, StockAnalysis } from '../../core/models/stock.models';
import { ScanStateService } from '../../core/services/scan-state.service';

@Component({
  selector: 'app-swing',
  templateUrl: './swing.component.html',
  styleUrls: ['./swing.component.scss']
})
export class SwingComponent {
  indices$ = this.scanState.indices$;
  selectedIndices$ = this.scanState.selectedIndices$;
  results$ = this.scanState.results$;
  summary$ = this.scanState.summary$;
  progress$ = this.scanState.progress$;
  isScanning$ = this.scanState.isScanning$;

  selectedFilter: 'ALL' | 'PRIME_BUY' | 'WATCHLIST' | 'HIGH_RISK' = 'ALL';
  searchQuery = '';

  constructor(private scanState: ScanStateService) {}

  toggleIndex(idx: string): void {
    this.scanState.toggleIndex(idx);
  }

  startScan(): void {
    this.scanState.startScan('swing');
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
    let list =
      this.selectedFilter === 'ALL'
        ? results
        : results.filter((s) => s.category === this.selectedFilter);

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

  countPrime(results: StockAnalysis[]): number {
    return this.scanState.countByCategory(results, SetupCategory.PRIME_BUY);
  }

  countWatch(results: StockAnalysis[]): number {
    return this.scanState.countByCategory(results, SetupCategory.WATCHLIST);
  }

  countRisk(results: StockAnalysis[]): number {
    return this.scanState.countByCategory(results, SetupCategory.HIGH_RISK);
  }
}
