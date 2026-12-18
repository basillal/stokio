import { Component } from '@angular/core';
import { ScanStateService } from '../../../core/services/scan-state.service';

@Component({
  selector: 'app-stock-detail-modal',
  templateUrl: './stock-detail-modal.component.html',
  styleUrls: ['./stock-detail-modal.component.scss']
})
export class StockDetailModalComponent {
  selectedStock$ = this.scanState.selectedStock$;

  constructor(private scanState: ScanStateService) {}

  close(): void {
    this.scanState.closeStockDetail();
  }

  isWatchlisted(symbol: string): boolean {
    return this.scanState.isWatchlisted(symbol);
  }

  toggleWatchlist(symbol: string): void {
    this.scanState.toggleWatchlist(symbol);
  }
}

