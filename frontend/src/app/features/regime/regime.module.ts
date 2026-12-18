import { NgModule } from '@angular/core';
import { SharedModule } from '../../shared/shared.module';
import { RegimeRoutingModule } from './regime-routing.module';
import { RegimeComponent } from './regime.component';

@NgModule({
  declarations: [RegimeComponent],
  imports: [SharedModule, RegimeRoutingModule]
})
export class RegimeModule {}

