import { Component } from '@angular/core';
import { ScanStateService } from '../../core/services/scan-state.service';
import { ChartSymbolOption } from '../../shared/components/multi-chart-workspace/multi-chart-workspace.component';

@Component({
  selector: 'app-regime',
  templateUrl: './regime.component.html',
  styleUrls: ['./regime.component.scss']
})
export class RegimeComponent {
  regime$ = this.scanState.regime$;

  popularIndices: ChartSymbolOption[] = [
    { label: 'NIFTY 50', symbol: '^NSEI' },
    { label: 'BANK NIFTY', symbol: '^NSEBANK' },
    { label: 'SENSEX', symbol: '^BSESN' },
    { label: 'FINNIFTY', symbol: 'NIFTY_FIN_SERVICE.NS' },
    { label: 'MIDCPNIFTY', symbol: '^NSEMDCP50' },
    { label: 'NIFTY IT', symbol: '^CNXIT' }
  ];

  selectedSymbol = '^NSEI';

  constructor(private scanState: ScanStateService) {}

  refreshRegime(): void {
    this.scanState.fetchMarketRegime();
  }
}
