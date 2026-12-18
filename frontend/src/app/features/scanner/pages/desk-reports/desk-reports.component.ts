import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { SetupCategory, StockAnalysis } from '../../../../core/models/stock.models';
import { ScanStateService, TradingMode } from '../../../../core/services/scan-state.service';

@Component({
  selector: 'app-desk-reports',
  templateUrl: './desk-reports.component.html',
  styleUrls: ['./desk-reports.component.scss']
})
export class DeskReportsComponent implements OnInit, OnDestroy {
  activeMode$ = this.scanState.activeMode$;
  results$ = this.scanState.results$;
  summary$ = this.scanState.summary$;
  isScanning$ = this.scanState.isScanning$;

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

  countPrime(list: StockAnalysis[]): number {
    return list.filter((s) => s.category === SetupCategory.PRIME_BUY).length;
  }

  avgScore(list: StockAnalysis[]): string {
    if (!list.length) return '0.0';
    const sum = list.reduce((acc, s) => acc + s.score, 0);
    return (sum / list.length).toFixed(1);
  }

  avgRiskPct(list: StockAnalysis[]): string {
    if (!list.length) return '0.0';
    const sum = list.reduce((acc, s) => acc + s.trade_levels.risk_pct, 0);
    return (sum / list.length).toFixed(2);
  }

  avgRR(list: StockAnalysis[]): string {
    if (!list.length) return '0.0';
    const sum = list.reduce((acc, s) => acc + s.trade_levels.risk_reward_ratio, 0);
    return (sum / list.length).toFixed(2);
  }

  countSetupType(list: StockAnalysis[], setup: string): number {
    return list.filter((s) => s.setup_type === setup).length;
  }

  getOptionBias(stock: StockAnalysis) {
    return this.scanState.getOptionBias(stock);
  }

  getAtmStrike(price: number): number {
    return this.scanState.getAtmStrike(price);
  }

  exportCsv(list: StockAnalysis[], mode: TradingMode): void {
    const headers = ['Symbol', 'Company', 'Category', 'Setup', 'Score', 'Price', 'StopLoss', 'Target1', 'Target2', 'RiskPct', 'RR', 'RSI'];
    const rows = list.map((s) => [
      s.symbol,
      `"${(s.company_name || '').replace(/"/g, '""')}"`,
      s.category,
      s.setup_type,
      s.score,
      s.indicators.price,
      s.trade_levels.stop_loss,
      s.trade_levels.target_1,
      s.trade_levels.target_2,
      s.trade_levels.risk_pct,
      s.trade_levels.risk_reward_ratio,
      s.indicators.rsi
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `stokio-${mode}-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }
}

