import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, tap } from 'rxjs';

export interface JewelleryItem {
  name: string;
  category: string;
  plainLabelEn?: string;
  metalType?: string | null;
  purity?: string | null;
  huidCode?: string | null;
  grossWeight: number;
  stoneWeight: number;
  netWeight: number;
  ratePerGram: number;
  wastagePct: number;
  wastageAmount: number;
  makingCharge: number;
  stoneCharge: number;
  amount?: number | null;
  confidence?: number;
  needsReview?: boolean;
}

export interface JewelleryFlag {
  type: string;
  itemIndex: number | null;
  description?: string;
  expected?: number;
  reported?: number;
  difference?: number;
  wastagePct?: number;
  message: string;
}

export interface QuestionToAskItem {
  id: string;
  type: string;
  description: string;
  question: string;
}

export interface SavingsAnalysis {
  benchmarkWastagePct: number;
  benchmarkMakingTotal: number;
  actualMakingTotal: number;
  benchmarkTotal: number;
  amountSavedOrOverpaid: number;
  status: 'saved' | 'fair' | 'overpaid';
}

export interface JewelleryReportItem {
  id: string;
  name: string;
  metalType: 'gold' | 'silver' | 'platinum' | 'diamond' | 'coin' | 'other';
  purity: string;
  huidCode: string | null;
  grossGrams: number;
  stoneGrams: number;
  netGrams: number;
  ratePerGram: number;
  wastagePct: number;
  wastageAmount: number;
  makingType: 'per_gram' | 'pct' | 'flat';
  makingRate: number;
  makingCharge: number;
  stoneCharge: number;
  metalValue: number;
  itemTaxable: number;
}

export interface JewelleryReport {
  billMode: 'gold' | 'silver';
  billType?: 'gold_only' | 'silver_only' | 'combined_gold_silver' | 'multi_metal';
  detectedMetals?: string[];
  subtotalsByMetal?: Record<string, number>;
  items?: JewelleryReportItem[];
  jewellerName: string;
  billDate: string;
  huidCode: string;
  purity: string;
  weights: {
    grossGrams: number;
    stoneGrams: number;
    netGrams: number;
  };
  rates: {
    ratePerGram: number;
    wastagePct: number;
    makingType: 'per_gram' | 'pct' | 'flat';
    makingRate: number;
  };
  charges: {
    metalValue: number;
    wastageAmount: number;
    makingCharge: number;
    stoneCharge: number;
    oldExchangeDeduction: number;
    taxableValue: number;
    cgst: number;
    sgst: number;
    igst: number;
    computedTotal: number;
    printedTotal: number;
    difference: number;
  };
  auditStatus: 'verified' | 'mismatch' | 'needs_review';
  flags: JewelleryFlag[];
  questionsToAsk: {
    en: QuestionToAskItem[];
    ta: QuestionToAskItem[];
    hi: QuestionToAskItem[];
  };
  savingsAnalysis?: SavingsAnalysis;
  customerSuggestions?: {
    en: string[];
    ta: string[];
    hi: string[];
  };
  source: 'ocr+ml' | 'fallback' | 'sample' | 'manual';
  rawText: string;
}

export interface BillAuditReport {
  reportId?: string;
  mode: string;
  source?: 'ocr+ml' | 'fallback' | 'sample' | 'manual';
  warnings?: string[];
  rawText?: string | null;
  ocrEngine?: string | null;
  demoMode?: boolean;
  mlStatus?: 'active' | 'fallback';
  modelVersion?: string;
  providerName: string;
  billDate?: string | null;
  currency: string;
  visitSummary?: string;
  items: JewelleryItem[];
  questionsToAsk?: {
    en: QuestionToAskItem[];
    ta: QuestionToAskItem[];
    hi: QuestionToAskItem[];
  };
  jewelleryReport?: JewelleryReport;
  audit: {
    status: string;
    discrepancyCount: number;
    visitSummary?: string;
    recommendedNextStep?: string;
    flags: JewelleryFlag[];
    breakdown: Record<string, unknown>;
    totals: {
      computedGrandTotal: number;
      printedTotal: number;
      totalDelta: number;
    };
    disclaimer: string;
  };
  disclaimer: string;
}

export interface ManualBillInput {
  billMode: 'gold' | 'silver';
  jewellerName: string;
  purity: string;
  huidCode: string;
  grossGrams: number;
  stoneGrams: number;
  ratePerGram: number;
  wastagePct: number;
  makingCharge: number;
  stoneCharge: number;
  oldExchangeDeduction: number;
  printedTotal: number;
}

@Injectable({ providedIn: 'root' })
export class BillsService {
  private readonly http = inject(HttpClient);
  private currentReport: BillAuditReport | null = null;

  getHealth(): Observable<{ ok: boolean; demoMode: boolean; disclaimer: string }> {
    return this.http.get<{ ok: boolean; demoMode: boolean; disclaimer: string }>('/api/health');
  }

  getSampleBill(mode: 'gold' | 'silver' | 'combined' = 'gold'): Observable<BillAuditReport> {
    return this.http.get<BillAuditReport>(`/api/bills/sample?mode=${mode}`).pipe(
      tap((report) => {
        this.currentReport = { ...report, reportId: report.reportId || `sample-${mode}` };
      })
    );
  }

  auditBill(file?: File | null, billMode: 'gold' | 'silver' = 'gold'): Observable<BillAuditReport> {
    const formData = new FormData();
    if (file) {
      formData.append('file', file);
      formData.append('billMode', billMode);
    }
    return this.http.post<BillAuditReport>('/api/bills/analyze', formData).pipe(
      tap((report) => {
        this.currentReport = report;
      })
    );
  }

  getReport(reportId: string): Observable<BillAuditReport> {
    if (reportId === 'sample' || reportId === 'sample-gold') {
      return this.getSampleBill('gold');
    }
    if (reportId === 'sample-silver') {
      return this.getSampleBill('silver');
    }
    if (reportId === 'sample-combined') {
      return this.getSampleBill('combined');
    }
    return this.http.get<BillAuditReport>(`/api/bills/${encodeURIComponent(reportId)}`).pipe(
      tap((report) => {
        this.currentReport = report;
      })
    );
  }

  createShareLink(
    reportId: string
  ): Observable<{ reportId: string; shareToken: string; shareExpiresAt: string }> {
    return this.http.post<{ reportId: string; shareToken: string; shareExpiresAt: string }>(
      `/api/share/${encodeURIComponent(reportId)}`,
      {}
    );
  }

  getSharedReport(token: string): Observable<BillAuditReport> {
    if (token === 'sample' || token === 'sample-gold') {
      return this.getSampleBill('gold');
    }
    if (token === 'sample-silver') {
      return this.getSampleBill('silver');
    }
    return this.http.get<BillAuditReport>(`/api/share/${encodeURIComponent(token)}`);
  }

  buildManualReport(input: ManualBillInput): BillAuditReport {
    const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
    const round3 = (v: number) => Math.round((v + Number.EPSILON) * 1000) / 1000;

    const grossGrams = round3(Math.max(0, Number(input.grossGrams) || 0));
    const stoneGrams = round3(Math.max(0, Number(input.stoneGrams) || 0));
    const netGrams = round3(Math.max(0, grossGrams - stoneGrams));
    const ratePerGram = round2(Math.max(0, Number(input.ratePerGram) || 0));
    const wastagePct = round2(Math.max(0, Number(input.wastagePct) || 0));
    const metalValue = round2(netGrams * ratePerGram);
    const wastageAmount = round2(metalValue * (wastagePct / 100));
    const makingCharge = round2(Math.max(0, Number(input.makingCharge) || 0));
    const stoneCharge = round2(Math.max(0, Number(input.stoneCharge) || 0));
    const oldExchangeDeduction = round2(Math.max(0, Number(input.oldExchangeDeduction) || 0));

    const taxableValue = round2(metalValue + wastageAmount + makingCharge + stoneCharge);
    const cgst = round2(taxableValue * 0.015);
    const sgst = round2(taxableValue * 0.015);
    const computedTotal = round2(Math.max(0, taxableValue + cgst + sgst - oldExchangeDeduction));
    const printedTotal =
      Number(input.printedTotal) > 0 ? round2(Number(input.printedTotal)) : computedTotal;
    const difference = round2(printedTotal - computedTotal);

    const flags: JewelleryFlag[] = [];
    if (wastagePct > 18) {
      flags.push({
        type: 'high_wastage',
        itemIndex: 0,
        wastagePct,
        message: `Wastage/VA is ${wastagePct}% (above typical 8%–16% range).`,
      });
    }
    if (input.billMode === 'gold' && netGrams > 2 && !input.huidCode.trim()) {
      flags.push({
        type: 'missing_huid',
        itemIndex: 0,
        message: `Gold item (${netGrams}g) is missing a 6-character BIS HUID hallmark code.`,
      });
    }
    if (Math.abs(difference) > 2) {
      flags.push({
        type: 'total_mismatch',
        itemIndex: null,
        expected: computedTotal,
        reported: printedTotal,
        difference,
        message: `Printed total (Rs. ${printedTotal.toFixed(2)}) differs from computed total (Rs. ${computedTotal.toFixed(2)}) by Rs. ${Math.abs(difference).toFixed(2)}.`,
      });
    }

    const benchmarkWastagePct = input.billMode === 'silver' ? 5 : 10;
    const benchmarkMakingTotal = round2(metalValue * (benchmarkWastagePct / 100));
    const actualMakingTotal = round2(wastageAmount + makingCharge);
    const benchmarkTaxable = round2(Math.max(0, metalValue + benchmarkMakingTotal + stoneCharge));
    const benchmarkTotal = round2(Math.max(0, benchmarkTaxable * 1.03 - oldExchangeDeduction));
    const amountSavedOrOverpaid = round2(benchmarkTotal - printedTotal);
    const savingsStatus: 'saved' | 'fair' | 'overpaid' =
      amountSavedOrOverpaid > 100 ? 'saved' : amountSavedOrOverpaid < -100 ? 'overpaid' : 'fair';

    const disclaimer =
      'Informational aid only — confirm weights, purity (BIS HUID), making charges, and GST with your jeweller.';
    const jewelleryReport: JewelleryReport = {
      billMode: input.billMode,
      jewellerName: input.jewellerName.trim() || 'Manual Bill Check',
      billDate: new Date().toISOString().slice(0, 10),
      huidCode: input.huidCode.trim().toUpperCase(),
      purity: input.purity,
      weights: { grossGrams, stoneGrams, netGrams },
      rates: { ratePerGram, wastagePct, makingType: 'flat', makingRate: makingCharge },
      charges: {
        metalValue,
        wastageAmount,
        makingCharge,
        stoneCharge,
        oldExchangeDeduction,
        taxableValue,
        cgst,
        sgst,
        igst: 0,
        computedTotal,
        printedTotal,
        difference,
      },
      auditStatus: flags.length > 0 ? 'mismatch' : 'verified',
      flags,
      questionsToAsk: { en: [], ta: [], hi: [] },
      savingsAnalysis: {
        benchmarkWastagePct,
        benchmarkMakingTotal,
        actualMakingTotal,
        benchmarkTotal,
        amountSavedOrOverpaid,
        status: savingsStatus,
      },
      customerSuggestions: {
        en: [
          'For pure investment rather than wearing, consider 24K Gold Coins/Bars or Gold ETFs to avoid making/VA loss.',
          'For small gifts or budget diversification, 999 Fine Silver or 925 Sterling Silver offers a lower-ticket option.',
        ],
        ta: [
          'முதலீட்டிற்காக வாங்கினால் 24K தங்க நாணயங்கள் அல்லது Gold ETF-களைப் பரிசீலிக்கவும்.',
          'குறைந்த பட்ஜெட் சேமிப்பிற்கு 999 சுத்த வெள்ளி அல்லது 925 வெள்ளி சிறந்த மாற்றாகும்.',
        ],
        hi: [
          'निवेश के लिए 24K गोल्ड कॉइन/बार या Gold ETF पर विचार करें।',
          'कम बजट उपहार के लिए 999 फाइन सिल्वर या 925 सिल्वर एक अच्छा विकल्प है।',
        ],
      },
      source: 'manual',
      rawText: '',
    };

    const report: BillAuditReport = {
      reportId: 'manual',
      mode: 'manual',
      source: 'manual',
      providerName: jewelleryReport.jewellerName,
      billDate: jewelleryReport.billDate,
      currency: 'INR',
      visitSummary: `${input.purity} ${input.billMode} manual calculation (${netGrams}g net)`,
      items: [],
      jewelleryReport,
      questionsToAsk: { en: [], ta: [], hi: [] },
      audit: {
        status: flags.length > 0 ? 'discrepancies_found' : 'verified',
        discrepancyCount: flags.length,
        visitSummary: `${input.purity} ${input.billMode} manual calculation (${netGrams}g net)`,
        recommendedNextStep:
          flags.length > 0
            ? 'Check the flagged difference with your jeweller before paying.'
            : 'Numbers match 3% GST and standard weight math.',
        flags,
        breakdown: {},
        totals: { computedGrandTotal: computedTotal, printedTotal, totalDelta: difference },
        disclaimer,
      },
      disclaimer,
    };

    this.currentReport = report;
    return report;
  }

  setCurrentReport(report: BillAuditReport): void {
    this.currentReport = report;
  }

  getCurrentReport(): BillAuditReport | null {
    return this.currentReport;
  }
}
