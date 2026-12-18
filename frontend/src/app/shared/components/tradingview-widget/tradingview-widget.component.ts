import {
  AfterViewInit,
  Component,
  ElementRef,
  Input,
  OnChanges,
  OnDestroy,
  SimpleChanges,
  ViewChild
} from '@angular/core';

declare global {
  interface Window {
    TradingView?: {
      widget: new (config: Record<string, any>) => any;
    };
  }
}

let tvScriptPromise: Promise<void> | null = null;

function loadTradingViewScript(): Promise<void> {
  if (window.TradingView?.widget) {
    return Promise.resolve();
  }
  if (tvScriptPromise) {
    return tvScriptPromise;
  }
  tvScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://s3.tradingview.com/tv.js';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load TradingView tv.js'));
    document.head.appendChild(script);
  });
  return tvScriptPromise;
}

@Component({
  selector: 'app-tradingview-widget',
  templateUrl: './tradingview-widget.component.html',
  styleUrls: ['./tradingview-widget.component.scss']
})
export class TradingViewWidgetComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() symbol = '^NSEI';
  @Input() interval = '5';
  @Input() height = 520;
  @Input() fillContainer = false;

  @ViewChild('tvContainer', { static: true }) tvContainer!: ElementRef<HTMLDivElement>;

  containerId = `tv_widget_${Math.random().toString(36).slice(2, 10)}`;
  loadError = '';
  private destroyed = false;

  ngAfterViewInit(): void {
    this.mountWidget();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['symbol'] || changes['interval'] || changes['fillContainer']) {
      if (this.tvContainer) {
        this.mountWidget();
      }
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
  }

  private mapToTradingViewSymbol(sym: string): string {
    const indexMap: Record<string, string> = {
      '^NSEI': 'NSE:NIFTY',
      '^NSEBANK': 'NSE:BANKNIFTY',
      '^BSESN': 'BSE:SENSEX',
      'NIFTY_FIN_SERVICE.NS': 'NSE:CNXFINANCE',
      '^NSEMDCP50': 'NSE:MIDCPNIFTY',
      '^CNXIT': 'NSE:CNXIT',
      '^CNXAUTO': 'NSE:CNXAUTO',
      '^CNXPHARMA': 'NSE:CNXPHARMA',
      '^CNXFMCG': 'NSE:CNXFMCG',
      '^CNXMETAL': 'NSE:CNXMETAL',
      '^CNXENERGY': 'NSE:CNXENERGY',
      '^CNXINFRA': 'NSE:CNXINFRA'
    };
    if (indexMap[sym]) {
      return indexMap[sym];
    }
    if (sym.endsWith('.NS')) {
      return `NSE:${sym.replace('.NS', '')}`;
    }
    if (sym.endsWith('.BO')) {
      return `BSE:${sym.replace('.BO', '')}`;
    }
    return sym.includes(':') ? sym : `NSE:${sym}`;
  }

  private async mountWidget(): Promise<void> {
    this.loadError = '';
    try {
      await loadTradingViewScript();
      if (this.destroyed || !window.TradingView?.widget) return;

      const el = this.tvContainer.nativeElement;
      el.innerHTML = '';

      const inner = document.createElement('div');
      inner.id = this.containerId;
      inner.style.width = '100%';
      inner.style.height = '100%';
      el.appendChild(inner);

      new window.TradingView.widget({
        autosize: true,
        symbol: this.mapToTradingViewSymbol(this.symbol),
        interval: this.interval,
        timezone: 'Asia/Kolkata',
        theme: 'light',
        style: '1',
        locale: 'en',
        enable_publishing: false,
        allow_symbol_change: true,
        hide_top_toolbar: false,
        hide_side_toolbar: false,
        withdateranges: true,
        details: false,
        hotlist: false,
        calendar: false,
        container_id: this.containerId
      });
    } catch {
      this.loadError = 'Unable to load TradingView widget. Check your internet connection.';
    }
  }
}

