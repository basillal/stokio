import { Component, OnDestroy, OnInit } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { filter } from 'rxjs/operators';
import { ScanStateService, TradingMode } from './core/services/scan-state.service';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.scss']
})
export class AppComponent implements OnInit, OnDestroy {
  regime$ = this.scanState.regime$;
  activeMode$ = this.scanState.activeMode$;
  watchlist$ = this.scanState.watchlist$;
  mobileMenuOpen = false;
  showShell = false;
  stockSearchLoading = false;
  stockSearchError = '';
  private routerSub?: Subscription;

  constructor(
    private scanState: ScanStateService,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.scanState.init();
    this.updateRouteState(this.router.url);
    this.routerSub = this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => this.updateRouteState(e.urlAfterRedirects));
  }

  ngOnDestroy(): void {
    this.routerSub?.unsubscribe();
  }

  private updateRouteState(url: string): void {
    this.showShell =
      url.startsWith('/swing') ||
      url.startsWith('/intraday') ||
      url.startsWith('/options') ||
      url.startsWith('/watchlist') ||
      url.startsWith('/regime');
  }

  getModeTitle(mode: TradingMode): string {
    if (mode === 'intraday') return 'INTRADAY DESK';
    if (mode === 'options') return 'OPTIONS DESK';
    return 'SWING DESK';
  }

  getModeNavLabels(mode: TradingMode): {
    dashboard: string;
    scanner: string;
    graphs: string;
    reports: string;
    algorithm: string;
  } {
    if (mode === 'intraday') {
      return {
        dashboard: 'Intraday Dashboard',
        scanner: 'Momentum Scanner',
        graphs: 'Intraday Charts',
        reports: 'Intraday Report',
        algorithm: 'Intraday Algorithm'
      };
    }
    if (mode === 'options') {
      return {
        dashboard: 'Options Dashboard',
        scanner: 'Index & Strike Scan',
        graphs: 'Index Payoff Charts',
        reports: 'Options Report',
        algorithm: 'Options Algorithm'
      };
    }
    return {
      dashboard: 'Swing Dashboard',
      scanner: 'Positional Screener',
      graphs: 'Swing Charts',
      reports: 'Swing Report',
      algorithm: 'Swing Algorithm'
    };
  }

  closeMobileMenu(): void {
    this.mobileMenuOpen = false;
  }

  searchStock(rawSymbol: string): void {
    const sym = (rawSymbol || '').trim().toUpperCase();
    if (!sym || this.stockSearchLoading) {
      return;
    }
    this.stockSearchLoading = true;
    this.stockSearchError = '';
    this.scanState.analyzeSingleStock(sym).subscribe({
      next: (stock) => {
        this.stockSearchLoading = false;
        this.scanState.openStockDetail(stock);
      },
      error: (err) => {
        this.stockSearchLoading = false;
        this.stockSearchError = err?.error?.detail || `Could not find "${sym}"`;
      }
    });
  }
}
