import { NgModule } from '@angular/core';
import { SharedModule } from '../../shared/shared.module';
import { IntradayRoutingModule } from './intraday-routing.module';
import { IntradayComponent } from './intraday.component';

@NgModule({
  declarations: [IntradayComponent],
  imports: [SharedModule, IntradayRoutingModule]
})
export class IntradayModule {}
