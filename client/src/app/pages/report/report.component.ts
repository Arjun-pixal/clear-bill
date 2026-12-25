import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  BillAuditReport,
  BillsService,
  JewelleryReport,
  JewelleryReportItem,
  QuestionToAskItem,
} from '../../services/bills.service';

type LangCode = 'en' | 'ta' | 'hi';

interface Translations {
  backHome: string;
  shareFamily: string;
  printedTotal: string;
  computedTotal: string;
  verified: string;
  mismatch: string;
  breakdownTitle: string;
  detailedStepsTitle: string;
  editNumbers: string;
  doneEditing: string;
  attentionFlagsTitle: string;
  questionsTitle: string;
  copyQuestion: string;
  copyAllQuestions: string;
  copied: string;
  technicalDetails: string;
  disclaimerLabel: string;
  disclaimerText: string;
}

const I18N: Record<LangCode, Translations> = {
  en: {
    backHome: 'New Bill',
    shareFamily: 'Share Family Summary',
    printedTotal: 'Printed Total',
    computedTotal: 'Computed Total',
    verified: 'Math Verified',
    mismatch: 'Difference',
    breakdownTitle: 'Cost Share Breakdown',
    detailedStepsTitle: 'Detailed Jewellery Bill Breakdown',
    editNumbers: 'Edit Numbers',
    doneEditing: 'Done Editing',
    attentionFlagsTitle: 'Attention Flags',
    questionsTitle: 'Polite Questions to Ask the Jeweller',
    copyQuestion: 'Copy Question',
    copyAllQuestions: 'Copy All Questions',
    copied: 'Copied!',
    technicalDetails: 'Technical Details',
    disclaimerLabel: 'Informational Aid Only:',
    disclaimerText:
      'Informational aid only — confirm weights, purity (BIS HUID), making charges, and GST with your jeweller.',
  },
  ta: {
    backHome: 'புதிய பில்',
    shareFamily: 'குடும்பத்துடன் பகிரவும்',
    printedTotal: 'பில் தொகை',
    computedTotal: 'கணக்கிடப்பட்ட தொகை',
    verified: 'சரிபார்க்கப்பட்டது',
    mismatch: 'வித்தியாசம்',
    breakdownTitle: 'செலவுப் பங்கீடு',
    detailedStepsTitle: 'நகை பில் முழு விவரம்',
    editNumbers: 'எண்களைத் திருத்து',
    doneEditing: 'முடிந்தது',
    attentionFlagsTitle: 'கவனிக்க வேண்டியவை',
    questionsTitle: 'நகைக்கடையில் கேட்க எளிய கேள்விகள்',
    copyQuestion: 'நகலெடு',
    copyAllQuestions: 'அனைத்தையும் நகலெடு',
    copied: 'நகலெடுக்கப்பட்டது!',
    technicalDetails: 'தொழில்நுட்ப விவரங்கள்',
    disclaimerLabel: 'தகவல் உதவி மட்டுமே:',
    disclaimerText:
      'தகவல் உதவி மட்டுமே — எடை, தரம் (BIS HUID), செய்கூலி மற்றும் GST விவரங்களை நகைக்கடையில் உறுதிப்படுத்தவும்.',
  },
  hi: {
    backHome: 'नया बिल',
    shareFamily: 'परिवार के साथ साझा करें',
    printedTotal: 'बिल राशि',
    computedTotal: 'गणित कुल राशि',
    verified: 'सत्यापित',
    mismatch: 'अंतर',
    breakdownTitle: 'लागत विभाजन',
    detailedStepsTitle: 'ज्वेलरी बिल का पूरा विवरण',
    editNumbers: 'संख्या बदलें',
    doneEditing: 'पूर्ण',
    attentionFlagsTitle: 'ध्यान देने योग्य बिंदु',
    questionsTitle: 'ज्वेलर से पूछने के लिए विनम्र सवाल',
    copyQuestion: 'कॉपी करें',
    copyAllQuestions: 'सभी सवाल कॉपी करें',
    copied: 'कॉपी हो गया!',
    technicalDetails: 'तकनीकी विवरण',
    disclaimerLabel: 'केवल जानकारी के लिए:',
    disclaimerText:
      'केवल जानकारी के लिए — वजन, शुद्धता (BIS HUID), मेकिंग चार्ज और GST की पुष्टि ज्वेलर से करें।',
  },
};

@Component({
  selector: 'app-report',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './report.component.html',
  styleUrl: './report.component.css',
})
export class ReportComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly billsService = inject(BillsService);

  lang: LangCode = 'en';
  report: BillAuditReport | null = null;
  jr: JewelleryReport | null = null;
  loading = true;
  errorMessage = '';
  ocrPartialWarning = false;
  editMode = false;
  showTechnicalDetails = false;
  copiedId: string | null = null;
  speaking = false;

  readonly speechSupported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined';

  displayPrintedTotal = 0;
  displayComputedTotal = 0;
  displaySavedOrOverpaid = 0;

  get t(): Translations {
    return I18N[this.lang];
  }

  get absSavedOrOverpaid(): number {
    return Math.abs(this.displaySavedOrOverpaid);
  }

  get billTypeLabel(): string {
    const bt = this.jr?.billType;
    if (bt === 'combined_gold_silver') return 'Combined: Gold + Silver';
    if (bt === 'multi_metal') return 'Multi-Metal Bill';
    if (bt === 'silver_only') return 'Silver Only';
    return 'Gold Only';
  }

  get goldItems(): JewelleryReportItem[] {
    return (this.jr?.items || []).filter((i) => i.metalType === 'gold');
  }

  get silverItems(): JewelleryReportItem[] {
    return (this.jr?.items || []).filter((i) => i.metalType === 'silver');
  }

  get otherItems(): JewelleryReportItem[] {
    return (this.jr?.items || []).filter(
      (i) => i.metalType !== 'gold' && i.metalType !== 'silver'
    );
  }

  get metalSplitPcts(): { gold: number; silver: number; other: number } {
    const sub = this.jr?.subtotalsByMetal || {};
    const gold = Number(sub['gold'] || 0);
    const silver = Number(sub['silver'] || 0);
    const other = Object.entries(sub)
      .filter(([k]) => k !== 'gold' && k !== 'silver')
      .reduce((s, [, v]) => s + Number(v || 0), 0);
    const total = Math.max(1, gold + silver + other);
    const goldPct = Math.round((gold / total) * 100);
    const silverPct = Math.round((silver / total) * 100);
    return { gold: goldPct, silver: silverPct, other: Math.max(0, 100 - goldPct - silverPct) };
  }

  addItem(metalType: 'gold' | 'silver' = 'silver'): void {
    if (!this.jr) return;
    if (!this.jr.items) this.jr.items = [];
    this.jr.items.push({
      id: `manual-${Date.now()}`,
      name: metalType === 'silver' ? 'New Silver Item' : 'New Gold Item',
      metalType,
      purity: metalType === 'silver' ? '925 Sterling' : '22K (916)',
      huidCode: null,
      grossGrams: 10,
      stoneGrams: 0,
      netGrams: 10,
      ratePerGram: metalType === 'silver' ? 92 : 6850,
      wastagePct: metalType === 'silver' ? 0 : 10,
      wastageAmount: 0,
      makingType: 'flat',
      makingRate: 0,
      makingCharge: 500,
      stoneCharge: 0,
      metalValue: 0,
      itemTaxable: 0,
    });
    this.editMode = true;
    this.recalculateFromItems();
  }

  removeItem(id: string): void {
    if (!this.jr?.items) return;
    this.jr.items = this.jr.items.filter((it) => it.id !== id);
    this.recalculateFromItems();
  }

  recalculateFromItems(): void {
    if (!this.jr?.items || this.jr.items.length === 0) {
      this.recalculateLive();
      return;
    }
    const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
    const round3 = (v: number) => Math.round((v + Number.EPSILON) * 1000) / 1000;

    let gross = 0;
    let stone = 0;
    let net = 0;
    let metalVal = 0;
    let vaAmt = 0;
    let making = 0;
    let stoneCharge = 0;
    const subtotals: Record<string, number> = {};

    for (const it of this.jr.items) {
      it.netGrams = round3(Math.max(0, Number(it.grossGrams || 0) - Number(it.stoneGrams || 0)));
      it.metalValue = round2(it.netGrams * Number(it.ratePerGram || 0));
      it.wastageAmount = round2(it.metalValue * (Number(it.wastagePct || 0) / 100));
      it.itemTaxable = round2(
        it.metalValue + it.wastageAmount + Number(it.makingCharge || 0) + Number(it.stoneCharge || 0)
      );
      gross = round3(gross + Number(it.grossGrams || 0));
      stone = round3(stone + Number(it.stoneGrams || 0));
      net = round3(net + it.netGrams);
      metalVal = round2(metalVal + it.metalValue);
      vaAmt = round2(vaAmt + it.wastageAmount);
      making = round2(making + Number(it.makingCharge || 0));
      stoneCharge = round2(stoneCharge + Number(it.stoneCharge || 0));
      subtotals[it.metalType] = round2((subtotals[it.metalType] || 0) + it.itemTaxable);
    }

    const metals = Array.from(new Set(this.jr.items.map((it) => it.metalType)));
    this.jr.detectedMetals = metals;
    this.jr.subtotalsByMetal = subtotals;
    if (metals.some((m) => ['platinum', 'diamond', 'coin', 'other'].includes(m))) {
      this.jr.billType = 'multi_metal';
    } else if (metals.includes('gold') && metals.includes('silver')) {
      this.jr.billType = 'combined_gold_silver';
    } else if (metals.length === 1 && metals[0] === 'silver') {
      this.jr.billType = 'silver_only';
    } else {
      this.jr.billType = 'gold_only';
    }

    this.jr.weights = { grossGrams: gross, stoneGrams: stone, netGrams: net };
    this.jr.charges.metalValue = metalVal;
    this.jr.charges.wastageAmount = vaAmt;
    this.jr.charges.makingCharge = making;
    this.jr.charges.stoneCharge = stoneCharge;
    this.jr.charges.taxableValue = round2(metalVal + vaAmt + making + stoneCharge);
    this.jr.charges.cgst = round2(this.jr.charges.taxableValue * 0.015);
    this.jr.charges.sgst = round2(this.jr.charges.taxableValue * 0.015);
    this.jr.charges.computedTotal = round2(
      Math.max(
        0,
        this.jr.charges.taxableValue +
          this.jr.charges.cgst +
          this.jr.charges.sgst +
          Number(this.jr.charges.igst || 0) -
          Number(this.jr.charges.oldExchangeDeduction || 0)
      )
    );
    this.jr.charges.difference = round2(
      Number(this.jr.charges.printedTotal || 0) - this.jr.charges.computedTotal
    );
    this.jr.auditStatus = Math.abs(this.jr.charges.difference) > 2 ? 'mismatch' : 'verified';
    this.displayPrintedTotal = this.jr.charges.printedTotal;
    this.displayComputedTotal = this.jr.charges.computedTotal;
  }

  get customerSuggestions(): string[] {
    if (!this.jr?.customerSuggestions) return [];
    return this.jr.customerSuggestions[this.lang] || this.jr.customerSuggestions.en || [];
  }

  get questions(): QuestionToAskItem[] {
    if (!this.jr?.questionsToAsk) return [];
    return this.jr.questionsToAsk[this.lang] || this.jr.questionsToAsk.en || [];
  }

  get shareBarPcts(): { metal: number; makingVa: number; gst: number } {
    if (!this.jr) return { metal: 100, makingVa: 0, gst: 0 };
    const c = this.jr.charges;
    const makingVa = c.wastageAmount + c.makingCharge + c.stoneCharge;
    const gst = c.cgst + c.sgst + c.igst;
    const total = Math.max(1, c.metalValue + makingVa + gst);
    const metal = Math.round((c.metalValue / total) * 100);
    const makingPct = Math.round((makingVa / total) * 100);
    return {
      metal,
      makingVa: makingPct,
      gst: Math.max(0, 100 - metal - makingPct),
    };
  }

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id') || 'sample-gold';
    const cached = this.billsService.getCurrentReport();

    if (cached && (id === 'latest' || id === 'manual' || cached.reportId === id)) {
      this.hydrateReport(cached);
      this.loading = false;
      return;
    }

    this.billsService.getReport(id).subscribe({
      next: (data) => {
        this.hydrateReport(data);
        this.loading = false;
      },
      error: () => {
        this.errorMessage = 'Could not load jewellery bill report.';
        this.loading = false;
      },
    });
  }

  private hydrateReport(data: BillAuditReport): void {
    this.report = data;
    if (data.jewelleryReport) {
      this.jr = structuredClone(data.jewelleryReport);
    } else {
      this.jr = {
        billMode: 'gold',
        jewellerName: data.providerName || 'Jeweller',
        billDate: data.billDate || '',
        huidCode: '',
        purity: '22K (916)',
        weights: { grossGrams: 0, stoneGrams: 0, netGrams: 0 },
        rates: { ratePerGram: 0, wastagePct: 0, makingType: 'flat', makingRate: 0 },
        charges: {
          metalValue: 0,
          wastageAmount: 0,
          makingCharge: 0,
          stoneCharge: 0,
          oldExchangeDeduction: 0,
          taxableValue: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          computedTotal: data.audit?.totals?.computedGrandTotal ?? 0,
          printedTotal: data.audit?.totals?.printedTotal ?? 0,
          difference: data.audit?.totals?.totalDelta ?? 0,
        },
        auditStatus: data.audit?.discrepancyCount ? 'mismatch' : 'verified',
        flags: data.audit?.flags || [],
        questionsToAsk: data.questionsToAsk || { en: [], ta: [], hi: [] },
        source: data.source || 'sample',
        rawText: data.rawText || '',
      };
    }

    if (
      this.jr.source === 'ocr+ml' &&
      this.jr.weights.grossGrams === 0 &&
      this.jr.charges.printedTotal === 0
    ) {
      this.ocrPartialWarning = true;
      this.editMode = true;
    }

    this.runCountUpAnimation();
  }

  private runCountUpAnimation(): void {
    if (!this.jr) return;
    const targetPrinted = this.jr.charges.printedTotal;
    const targetComputed = this.jr.charges.computedTotal;
    const targetSaved = this.jr.savingsAnalysis?.amountSavedOrOverpaid ?? 0;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || typeof requestAnimationFrame === 'undefined') {
      this.displayPrintedTotal = targetPrinted;
      this.displayComputedTotal = targetComputed;
      this.displaySavedOrOverpaid = targetSaved;
      return;
    }

    const durationMs = 450;
    const start = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      this.displayPrintedTotal = Math.round(targetPrinted * eased * 100) / 100;
      this.displayComputedTotal = Math.round(targetComputed * eased * 100) / 100;
      this.displaySavedOrOverpaid = Math.round(targetSaved * eased * 100) / 100;
      if (progress < 1) {
        requestAnimationFrame(step);
      }
    };
    requestAnimationFrame(step);
  }

  recalculateLive(): void {
    if (!this.jr) return;
    const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
    const round3 = (v: number) => Math.round((v + Number.EPSILON) * 1000) / 1000;

    const w = this.jr.weights;
    const r = this.jr.rates;
    const c = this.jr.charges;

    w.netGrams = round3(Math.max(0, Number(w.grossGrams || 0) - Number(w.stoneGrams || 0)));
    c.metalValue = round2(w.netGrams * Number(r.ratePerGram || 0));
    if (r.wastagePct > 0) {
      c.wastageAmount = round2(c.metalValue * (Number(r.wastagePct) / 100));
    }
    c.taxableValue = round2(
      Math.max(
        0,
        c.metalValue +
          Number(c.wastageAmount || 0) +
          Number(c.makingCharge || 0) +
          Number(c.stoneCharge || 0)
      )
    );
    c.cgst = round2(c.taxableValue * 0.015);
    c.sgst = round2(c.taxableValue * 0.015);
    c.computedTotal = round2(
      Math.max(0, c.taxableValue + c.cgst + c.sgst + Number(c.igst || 0) - Number(c.oldExchangeDeduction || 0))
    );
    c.difference = round2(Number(c.printedTotal || 0) - c.computedTotal);
    this.jr.auditStatus = Math.abs(c.difference) > 2 ? 'mismatch' : 'verified';
    this.displayPrintedTotal = c.printedTotal;
    this.displayComputedTotal = c.computedTotal;
    if (this.jr.savingsAnalysis) {
      const benchPct = this.jr.savingsAnalysis.benchmarkWastagePct || 10;
      const benchMaking = round2(c.metalValue * (benchPct / 100));
      const benchTaxable = round2(Math.max(0, c.metalValue + benchMaking + Number(c.stoneCharge || 0)));
      const benchTotal = round2(Math.max(0, benchTaxable * 1.03 - Number(c.oldExchangeDeduction || 0)));
      const diff = round2(benchTotal - Number(c.printedTotal || 0));
      this.jr.savingsAnalysis.benchmarkMakingTotal = benchMaking;
      this.jr.savingsAnalysis.actualMakingTotal = round2(Number(c.wastageAmount || 0) + Number(c.makingCharge || 0));
      this.jr.savingsAnalysis.benchmarkTotal = benchTotal;
      this.jr.savingsAnalysis.amountSavedOrOverpaid = diff;
      this.jr.savingsAnalysis.status = diff > 100 ? 'saved' : diff < -100 ? 'overpaid' : 'fair';
      this.displaySavedOrOverpaid = diff;
    }
  }

  setLang(code: LangCode): void {
    this.stopSpeech();
    this.lang = code;
  }

  ngOnDestroy(): void {
    this.stopSpeech();
  }

  copyQuestion(q: QuestionToAskItem): void {
    this.copyText(q.question, q.id);
  }

  copyAllQuestions(): void {
    const all = this.questions.map((q, i) => `${i + 1}. ${q.question}`).join('\n');
    this.copyText(all, 'all');
  }

  copyJson(): void {
    if (!this.jr) return;
    this.copyText(JSON.stringify(this.jr, null, 2), 'json');
  }

  copyWhatsAppSummary(): void {
    if (!this.jr || !this.report) return;
    const jr = this.jr;
    const lines = [
      `*ClearBill Jewellery Summary*`,
      `• Jeweller: ${jr.jewellerName}${jr.billDate ? ' (' + jr.billDate + ')' : ''}`,
      `• Metal/Purity: ${jr.purity} ${jr.billMode.toUpperCase()}${jr.huidCode ? ' · HUID ' + jr.huidCode : ''}`,
      `• Net Weight: ${jr.weights.netGrams.toFixed(3)}g (Gross ${jr.weights.grossGrams.toFixed(3)}g - Stone ${jr.weights.stoneGrams.toFixed(3)}g)`,
      `• Printed Total: ₹${jr.charges.printedTotal.toFixed(2)} (Computed: ₹${jr.charges.computedTotal.toFixed(2)})`,
      `• Flags: ${jr.flags.length}`,
      ``,
      `_${this.report.disclaimer}_`,
    ];
    this.copyText(lines.join('\n'), 'whatsapp');
  }

  toggleSpeech(): void {
    if (!this.speechSupported || !this.jr) return;
    if (this.speaking) {
      this.stopSpeech();
      return;
    }
    const jr = this.jr;
    const c = jr.charges;
    const gstTotal = (c.cgst + c.sgst + c.igst).toFixed(2);
    const total = c.printedTotal.toFixed(2);
    const comp = c.computedTotal.toFixed(2);
    const metalVal = c.metalValue.toFixed(2);
    const wastage = c.wastageAmount.toFixed(2);
    const making = c.makingCharge.toFixed(2);
    const sa = jr.savingsAnalysis;
    const savedAmt = sa ? Math.abs(sa.amountSavedOrOverpaid).toFixed(2) : '0.00';

    let spoken = '';
    if (this.lang === 'ta') {
      const savingsLine =
        sa?.status === 'saved'
          ? `வாழ்த்துக்கள், சந்தை விலையுடன் ஒப்பிடுகையில் நீங்கள் ரூபாய் ${savedAmt} சேமித்துள்ளீர்கள். இது உங்களுக்கு நல்ல அதிர்ஷ்டமான டீல்.`
          : sa?.status === 'overpaid'
            ? `சராசரி சேதாரத்தை விட ரூபாய் ${savedAmt} அதிகமாக வசூலிக்கப்பட்டுள்ளது. அடுத்த முறை குறைந்த சேதாரம் கேட்கலாம்.`
            : `இந்த பில் நியாயமான சந்தை விலையில் உள்ளது.`;
      spoken = `${jr.jewellerName}. ${jr.purity} ${jr.billMode}. நிகர எடை ${jr.weights.netGrams} கிராம். தங்க மதிப்பு ரூபாய் ${metalVal}. சேதாரம் ரூபாய் ${wastage}. செய்கூலி ரூபாய் ${making}. ஜி.எஸ்.டி ரூபாய் ${gstTotal}. பில் மொத்த தொகை ரூபாய் ${total}. கணக்கிடப்பட்ட தொகை ரூபாய் ${comp}. ${savingsLine}`;
    } else if (this.lang === 'hi') {
      const savingsLine =
        sa?.status === 'saved'
          ? `बधाई हो, सामान्य मार्केट दर के मुकाबले आपने रुपये ${savedAmt} की बचत की है। यह आपके लिए एक बढ़िया सौदा है।`
          : sa?.status === 'overpaid'
            ? `सामान्य मार्केट वेस्टेज से रुपये ${savedAmt} अधिक शुल्क लगा है। अगली बार कम वेस्टेज के बारे में पूछ सकते हैं।`
            : `यह बिल उचित मार्केट मूल्य के आसपास है।`;
      spoken = `${jr.jewellerName}. ${jr.purity} ${jr.billMode}. शुद्ध वजन ${jr.weights.netGrams} ग्राम। धातु मूल्य रुपये ${metalVal}। वेस्टेज रुपये ${wastage}। मेकिंग चार्ज रुपये ${making}। जीएसटी रुपये ${gstTotal}। बिल की कुल राशि रुपये ${total}। गणित कुल राशि रुपये ${comp}। ${savingsLine}`;
    } else {
      const savingsLine =
        sa?.status === 'saved'
          ? `Good news! You saved rupees ${savedAmt} compared to the typical market wastage rate. That is a lucky deal for you.`
          : sa?.status === 'overpaid'
            ? `Heads up, you paid rupees ${savedAmt} extra compared to the typical market wastage rate. You can politely ask about a lower wastage percentage.`
            : `This bill is right around the fair market wastage rate.`;
      spoken = `ClearBill summary for ${jr.jewellerName}. ${jr.purity} ${jr.billMode}, net weight ${jr.weights.netGrams} grams. Metal cost is rupees ${metalVal}. Wastage charge is rupees ${wastage}. Making charge is rupees ${making}. Total GST is rupees ${gstTotal}. Printed bill total is rupees ${total}, and computed total is rupees ${comp}. ${savingsLine} Remember, this is an informational aid only — always confirm BIS HUID hallmark details with your jeweller.`;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(spoken);
    utterance.lang = this.lang === 'ta' ? 'ta-IN' : this.lang === 'hi' ? 'hi-IN' : 'en-IN';
    utterance.onend = () => (this.speaking = false);
    utterance.onerror = () => (this.speaking = false);
    this.speaking = true;
    window.speechSynthesis.speak(utterance);
  }

  stopSpeech(): void {
    if (this.speechSupported) {
      window.speechSynthesis.cancel();
    }
    this.speaking = false;
  }

  printSummary(): void {
    window.print();
  }

  private copyText(text: string, id: string): void {
    if (!text || !navigator.clipboard) return;
    navigator.clipboard.writeText(text).then(() => {
      this.copiedId = id;
      setTimeout(() => {
        if (this.copiedId === id) this.copiedId = null;
      }, 2000);
    });
  }

  openShareView(): void {
    if (this.report && this.jr) {
      this.billsService.setCurrentReport({ ...this.report, jewelleryReport: this.jr });
    }
    const id = this.report?.reportId || 'sample';
    if (id.startsWith('sample') || id === 'latest' || id === 'manual') {
      this.router.navigate(['/share', id]);
      return;
    }
    this.billsService.createShareLink(id).subscribe({
      next: (res) => this.router.navigate(['/share', res.shareToken]),
      error: () => this.router.navigate(['/share', 'sample']),
    });
  }
}
