import { Component, OnDestroy, OnInit } from '@angular/core';
import { Subscription } from 'rxjs';
import { StockAnalysis } from '../../../core/models/stock.models';
import { ScanStateService } from '../../../core/services/scan-state.service';
import { ScannerService, StockIntelResponse } from '../../../core/services/scanner.service';

@Component({
  selector: 'app-stock-detail-modal',
  templateUrl: './stock-detail-modal.component.html',
  styleUrls: ['./stock-detail-modal.component.scss']
})
export class StockDetailModalComponent implements OnInit, OnDestroy {
  selectedStock$ = this.scanState.selectedStock$;
  intel: StockIntelResponse | null = null;
  intelLoading = false;
  riskBudget = 1000;

  private stockSub?: Subscription;
  private intelSub?: Subscription;
  private lastSymbol = '';

  constructor(
    private scanState: ScanStateService,
    private scannerService: ScannerService
  ) {}

  ngOnInit(): void {
    this.stockSub = this.selectedStock$.subscribe((stock) => {
      if (!stock) {
        this.intel = null;
        this.lastSymbol = '';
        return;
      }
      if (stock.symbol !== this.lastSymbol) {
        this.lastSymbol = stock.symbol;
        this.loadIntel(stock.symbol);
      }
    });
  }

  ngOnDestroy(): void {
    this.stockSub?.unsubscribe();
    this.intelSub?.unsubscribe();
  }

  private loadIntel(symbol: string): void {
    this.intelSub?.unsubscribe();
    this.intelLoading = true;
    this.intel = null;
    this.intelSub = this.scannerService.getStockIntel(symbol).subscribe({
      next: (res) => {
        this.intel = res;
        this.intelLoading = false;
      },
      error: () => {
        this.intelLoading = false;
      }
    });
  }

  getPositionSize(stock: StockAnalysis): {
    qty: number;
    capital: number;
    profitT1: number;
    profitT2: number;
    riskPerShare: number;
  } {
    const price = stock.indicators.price || 0;
    const sl = stock.trade_levels.stop_loss || 0;
    const riskPerShare = Math.max(price - sl, price * 0.005, 1);
    const budget = Math.max(100, Number(this.riskBudget) || 1000);
    const qty = Math.max(1, Math.floor(budget / riskPerShare));
    const capital = Math.round(qty * price);
    const profitT1 = Math.round(qty * Math.max(0, stock.trade_levels.target_1 - price));
    const profitT2 = Math.round(qty * Math.max(0, stock.trade_levels.target_2 - price));
    return {
      qty,
      capital,
      profitT1,
      profitT2,
      riskPerShare: Number(riskPerShare.toFixed(2))
    };
  }

  get52WPositionPct(price: number, low: number | null, high: number | null): number {
    if (low === null || high === null || high <= low) return 50;
    const pct = ((price - low) / (high - low)) * 100;
    return Math.max(0, Math.min(100, Math.round(pct)));
  }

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

