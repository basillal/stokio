import { Component } from '@angular/core';
import { StockAnalysis } from '../../core/models/stock.models';
import { ScanStateService } from '../../core/services/scan-state.service';

@Component({
  selector: 'app-watchlist',
  templateUrl: './watchlist.component.html',
  styleUrls: ['./watchlist.component.scss']
})
export class WatchlistComponent {
  watchlist$ = this.scanState.watchlist$;
  results$ = this.scanState.results$;
  isScanning$ = this.scanState.isScanning$;

  newSymbol = '';

  constructor(private scanState: ScanStateService) {}

  addSymbol(): void {
    if (!this.newSymbol.trim()) {
      return;
    }
    this.scanState.addToWatchlist(this.newSymbol);
    this.newSymbol = '';
  }

  removeSymbol(symbol: string): void {
    this.scanState.removeFromWatchlist(symbol);
  }

  findAnalysis(symbol: string, results: StockAnalysis[]): StockAnalysis | undefined {
    const upper = symbol.toUpperCase();
    return results.find((r) => r.symbol.toUpperCase() === upper);
  }

  openStockDetail(stock: StockAnalysis): void {
    this.scanState.openStockDetail(stock);
  }

  runScan(): void {
    this.scanState.startScan('swing');
  }
}

