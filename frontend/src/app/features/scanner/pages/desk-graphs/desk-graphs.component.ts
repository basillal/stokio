import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { StockAnalysis } from '../../../../core/models/stock.models';
import { ScanStateService, TradingMode } from '../../../../core/services/scan-state.service';
import { ChartSymbolOption } from '../../../../shared/components/multi-chart-workspace/multi-chart-workspace.component';
import { ChartInterval } from '../../components/tv-chart-pane/tv-chart-pane.component';

@Component({
  selector: 'app-desk-graphs',
  templateUrl: './desk-graphs.component.html',
  styleUrls: ['./desk-graphs.component.scss']
})
export class DeskGraphsComponent implements OnInit, OnDestroy {
  activeMode$ = this.scanState.activeMode$;
  results$ = this.scanState.results$;
  isScanning$ = this.scanState.isScanning$;

  selectedSymbol = 'RELIANCE.NS';
  defaultInterval: ChartInterval = '5m';

  defaultOptionOptions: ChartSymbolOption[] = [
    { label: 'NIFTY 50', symbol: '^NSEI' },
    { label: 'BANK NIFTY', symbol: '^NSEBANK' },
    { label: 'FINNIFTY', symbol: 'NIFTY_FIN_SERVICE.NS' },
    { label: 'SENSEX', symbol: '^BSESN' }
  ];

  defaultEquityOptions: ChartSymbolOption[] = [
    { label: 'RELIANCE', symbol: 'RELIANCE.NS' },
    { label: 'TCS', symbol: 'TCS.NS' },
    { label: 'HDFCBANK', symbol: 'HDFCBANK.NS' },
    { label: 'INFY', symbol: 'INFY.NS' },
    { label: 'ICICIBANK', symbol: 'ICICIBANK.NS' }
  ];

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
        this.defaultInterval = mode === 'swing' ? '1d' : '5m';
        this.selectedSymbol = mode === 'options' ? '^NSEI' : 'RELIANCE.NS';
      }
    });
  }

  ngOnDestroy(): void {
    this.routeSub?.unsubscribe();
  }

  startScan(): void {
    this.scanState.startScan(this.scanState.currentMode);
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

  getSymbolOptions(list: StockAnalysis[], mode: TradingMode): ChartSymbolOption[] {
    if (list.length > 0) {
      return list.slice(0, 12).map((s) => ({
        label: s.symbol.replace('.NS', ''),
        symbol: s.symbol
      }));
    }
    return mode === 'options' ? this.defaultOptionOptions : this.defaultEquityOptions;
  }

  getActiveSymbol(list: StockAnalysis[], mode: TradingMode): string {
    const opts = this.getSymbolOptions(list, mode);
    if (opts.some((o) => o.symbol === this.selectedSymbol)) {
      return this.selectedSymbol;
    }
    return opts[0].symbol;
  }

  getModeLabel(mode: TradingMode): string {
    if (mode === 'intraday') return 'Intraday';
    if (mode === 'options') return 'Option Trade';
    return 'Swing';
  }
}
