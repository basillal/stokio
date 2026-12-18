import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { SwingComponent } from './swing.component';

const routes: Routes = [{ path: '', component: SwingComponent }];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule]
})
export class SwingRoutingModule {}
