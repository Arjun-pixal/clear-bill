import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { BillsService } from '../../services/bills.service';

@Component({
  selector: 'app-samples',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './samples.component.html',
})
export class SamplesComponent {
  private readonly billsService = inject(BillsService);
  private readonly router = inject(Router);
  loading = false;

  loadSample(mode: 'gold' | 'silver' | 'combined'): void {
    this.loading = true;
    this.billsService.getSampleBill(mode).subscribe({
      next: () => {
        this.loading = false;
        this.router.navigate(['/report', `sample-${mode}`]);
      },
      error: () => {
        this.loading = false;
      },
    });
  }
}
