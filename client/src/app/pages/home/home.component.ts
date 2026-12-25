import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { BillsService } from '../../services/bills.service';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './home.component.html',
  styleUrl: './home.component.css',
})
export class HomeComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly billsService = inject(BillsService);
  private readonly router = inject(Router);

  mode: 'gold' | 'silver' = 'gold';
  demoMode = true;
  selectedFile: File | null = null;
  isDragging = false;
  loading = false;
  errorMessage = '';

  readonly disclaimer =
    'Informational aid only — confirm weights, purity (BIS HUID), making charges, and GST with your jeweller.';

  ngOnInit(): void {
    const routeMode = this.route.snapshot.data['mode'];
    this.mode = routeMode === 'silver' ? 'silver' : 'gold';

    this.billsService.getHealth().subscribe({
      next: (res) => {
        this.demoMode = res.demoMode;
      },
      error: () => {
        this.demoMode = true;
      },
    });
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.isDragging = true;
  }

  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    this.isDragging = false;
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.isDragging = false;
    const files = event.dataTransfer?.files;
    if (files && files.length > 0) {
      this.selectedFile = files[0];
      this.errorMessage = '';
    }
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.selectedFile = input.files && input.files.length > 0 ? input.files[0] : null;
    this.errorMessage = '';
  }

  trySampleBill(): void {
    this.loading = true;
    this.errorMessage = '';
    this.billsService.getSampleBill(this.mode).subscribe({
      next: () => {
        this.loading = false;
        this.router.navigate(['/report', `sample-${this.mode}`]);
      },
      error: () => {
        this.errorMessage = 'Unable to load sample bill. Ensure the backend server is running.';
        this.loading = false;
      },
    });
  }

  auditUploadedBill(): void {
    if (!this.selectedFile) {
      this.trySampleBill();
      return;
    }

    this.loading = true;
    this.errorMessage = '';
    const fileName = this.selectedFile.name;
    this.billsService.auditBill(this.selectedFile, this.mode).subscribe({
      next: (report) => {
        this.loading = false;
        this.router.navigate(['/report', report.reportId || 'latest']);
      },
      error: (err) => {
        this.errorMessage =
          `Failed to analyze "${fileName}": ` +
          (err?.error?.error || 'Could not reach the OCR/ML backend. Ensure Express (:5000) and FastAPI (:8001) are running.');
        this.loading = false;
      },
    });
  }
}
