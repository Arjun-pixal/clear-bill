import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { BillsService, ManualBillInput } from '../../services/bills.service';

@Component({
  selector: 'app-calculator',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './calculator.component.html',
})
export class CalculatorComponent {
  private readonly billsService = inject(BillsService);
  private readonly router = inject(Router);

  form: ManualBillInput = {
    billMode: 'gold',
    jewellerName: 'Local Jeweller Check',
    purity: '22K (916)',
    huidCode: '',
    grossGrams: 10,
    stoneGrams: 0,
    ratePerGram: 6850,
    wastagePct: 12,
    makingCharge: 3000,
    stoneCharge: 0,
    oldExchangeDeduction: 0,
    printedTotal: 82114.6,
  };

  get preview() {
    return this.billsService.buildManualReport(this.form).jewelleryReport!;
  }

  onModeChange(mode: 'gold' | 'silver'): void {
    this.form.billMode = mode;
    if (mode === 'silver') {
      this.form.purity = '925 Sterling';
      this.form.ratePerGram = 92;
      this.form.wastagePct = 0;
      this.form.makingCharge = 1100;
      this.form.grossGrams = 35;
      this.form.printedTotal = 4449.6;
    } else {
      this.form.purity = '22K (916)';
      this.form.ratePerGram = 6850;
      this.form.wastagePct = 12;
      this.form.makingCharge = 3000;
      this.form.grossGrams = 10;
      this.form.printedTotal = 82114.6;
    }
  }

  openFullReport(): void {
    this.billsService.buildManualReport(this.form);
    this.router.navigate(['/report', 'manual']);
  }
}
