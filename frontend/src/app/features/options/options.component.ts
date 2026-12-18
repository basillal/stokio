import { Component } from '@angular/core';
import { StockAnalysis } from '../../core/models/stock.models';
import { ScanStateService } from '../../core/services/scan-state.service';

@Component({
  selector: 'app-options',
  templateUrl: './options.component.html',
  styleUrls: ['./options.component.scss']
})
export class OptionsComponent {
  indices$ = this.scanState.indices$;
  selectedIndices$ = this.scanState.selectedIndices$;
  results$ = this.scanState.results$;
  summary$ = this.scanState.summary$;
  progress$ = this.scanState.progress$;
  isScanning$ = this.scanState.isScanning$;

  biasFilter: 'ALL' | 'ce' | 'pe' | 'neutral' = 'ALL';
  searchQuery = '';

  constructor(private scanState: ScanStateService) {}

  toggleIndex(idx: string): void {
    this.scanState.toggleIndex(idx);
  }

  startScan(): void {
    this.scanState.startScan('options');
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

  getAtmStrike(price: number): number {
    return this.scanState.getAtmStrike(price);
  }

  getOptionBias(stock: StockAnalysis): { label: string; type: 'ce' | 'pe' | 'neutral' } {
    return this.scanState.getOptionBias(stock);
  }

  filterResults(results: StockAnalysis[]): StockAnalysis[] {
    let list = [...results].sort((a, b) => b.score - a.score);

    if (this.biasFilter !== 'ALL') {
      list = list.filter((s) => this.getOptionBias(s).type === this.biasFilter);
    }

    const q = this.searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (s) =>
          s.symbol.toLowerCase().includes(q) ||
          s.company_name.toLowerCase().includes(q)
      );
    }
    return list;
  }

  countBias(results: StockAnalysis[], type: 'ce' | 'pe' | 'neutral'): number {
    return results.filter((s) => this.getOptionBias(s).type === type).length;
  }
}
