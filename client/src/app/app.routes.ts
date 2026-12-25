import { Routes } from '@angular/router';
import { CalculatorComponent } from './pages/calculator/calculator.component';
import { HomeComponent } from './pages/home/home.component';
import { ReportComponent } from './pages/report/report.component';
import { SamplesComponent } from './pages/samples/samples.component';
import { ShareComponent } from './pages/share/share.component';

export const routes: Routes = [
  { path: '', redirectTo: 'gold', pathMatch: 'full' },
  { path: 'gold', component: HomeComponent, data: { mode: 'gold' } },
  { path: 'silver', component: HomeComponent, data: { mode: 'silver' } },
  { path: 'calculator', component: CalculatorComponent },
  { path: 'samples', component: SamplesComponent },
  { path: 'report/:id', component: ReportComponent },
  { path: 'share/:token', component: ShareComponent },
  { path: '**', redirectTo: 'gold' },
];
