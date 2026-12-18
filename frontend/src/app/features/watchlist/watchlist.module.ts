import { NgModule } from '@angular/core';
import { SharedModule } from '../../shared/shared.module';
import { WatchlistRoutingModule } from './watchlist-routing.module';
import { WatchlistComponent } from './watchlist.component';

@NgModule({
  declarations: [WatchlistComponent],
  imports: [SharedModule, WatchlistRoutingModule]
})
export class WatchlistModule {}

