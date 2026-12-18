import { NgModule } from '@angular/core';
import { SharedModule } from '../../shared/shared.module';
import { SwingRoutingModule } from './swing-routing.module';
import { SwingComponent } from './swing.component';

@NgModule({
  declarations: [SwingComponent],
  imports: [SharedModule, SwingRoutingModule]
})
export class SwingModule {}
