import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { BillAuditReport, BillsService, JewelleryReport } from '../../services/bills.service';

type LangCode = 'en' | 'ta' | 'hi';

@Component({
  selector: 'app-share',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './share.component.html',
  styleUrl: './share.component.css',
})
export class ShareComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly billsService = inject(BillsService);

  report: BillAuditReport | null = null;
  jr: JewelleryReport | null = null;
  loading = true;
  copied = false;
  speaking = false;
  lang: LangCode = 'en';
  errorMessage = '';

  readonly speechSupported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined';

  ngOnInit(): void {
    const token = this.route.snapshot.paramMap.get('token') || 'sample';
    const cached = this.billsService.getCurrentReport();

    if (cached && (token.startsWith('sample') || token === 'manual' || token === 'latest')) {
      this.report = cached;
      this.jr = cached.jewelleryReport || null;
      this.loading = false;
      return;
    }

    this.billsService.getSharedReport(token).subscribe({
      next: (data) => {
        this.report = data;
        this.jr = data.jewelleryReport || null;
        this.loading = false;
      },
      error: () => {
        this.errorMessage = 'Shared summary not found or expired.';
        this.loading = false;
      },
    });
  }

  ngOnDestroy(): void {
    this.stopSpeech();
  }

  setLang(code: LangCode): void {
    this.stopSpeech();
    this.lang = code;
  }

  private buildSpokenText(): string {
    if (!this.jr) return '';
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

    if (this.lang === 'ta') {
      const savingsLine =
        sa?.status === 'saved'
          ? `வாழ்த்துக்கள், நீங்கள் ரூபாய் ${savedAmt} சேமித்துள்ளீர்கள். இது உங்களுக்கு நல்ல அதிர்ஷ்டமான டீல்.`
          : sa?.status === 'overpaid'
            ? `சராசரி சேதாரத்தை விட ரூபாய் ${savedAmt} அதிகமாக உள்ளது.`
            : `இந்த பில் நியாயமான சந்தை விலையில் உள்ளது.`;
      return `${jr.jewellerName}. ${jr.purity} ${jr.billMode}. நிகர எடை ${jr.weights.netGrams} கிராம். தங்க மதிப்பு ரூபாய் ${metalVal}. சேதாரம் ரூபாய் ${wastage}. செய்கூலி ரூபாய் ${making}. ஜி.எஸ்.டி ரூபாய் ${gstTotal}. பில் மொத்த தொகை ரூபாய் ${total}. கணக்கிடப்பட்ட தொகை ரூபாய் ${comp}. ${savingsLine}`;
    }
    if (this.lang === 'hi') {
      const savingsLine =
        sa?.status === 'saved'
          ? `बधाई हो, आपने रुपये ${savedAmt} की बचत की है। यह आपके लिए एक बढ़िया सौदा है।`
          : sa?.status === 'overpaid'
            ? `सामान्य वेस्टेज से रुपये ${savedAmt} अधिक शुल्क लगा है।`
            : `यह बिल उचित मार्केट मूल्य के आसपास है।`;
      return `${jr.jewellerName}. ${jr.purity} ${jr.billMode}. शुद्ध वजन ${jr.weights.netGrams} ग्राम। धातु मूल्य रुपये ${metalVal}। वेस्टेज रुपये ${wastage}। मेकिंग चार्ज रुपये ${making}। जीएसटी रुपये ${gstTotal}। बिल कुल राशि रुपये ${total}। गणित कुल राशि रुपये ${comp}। ${savingsLine}`;
    }
    const savingsLine =
      sa?.status === 'saved'
        ? `Good news! You saved rupees ${savedAmt} compared to the typical market wastage rate. That is a lucky deal for you.`
        : sa?.status === 'overpaid'
          ? `Heads up, you paid rupees ${savedAmt} extra compared to the typical market wastage rate.`
          : `This bill is right around the fair market wastage rate.`;
    return `ClearBill summary for ${jr.jewellerName}. ${jr.purity} ${jr.billMode}, net weight ${jr.weights.netGrams} grams. Metal cost is rupees ${metalVal}. Wastage charge is rupees ${wastage}. Making charge is rupees ${making}. Total GST is rupees ${gstTotal}. Printed bill total is rupees ${total}, and computed total is rupees ${comp}. ${savingsLine} Always confirm BIS HUID hallmark details with your jeweller.`;
  }

  toggleSpeech(): void {
    if (!this.speechSupported || !this.jr) return;
    if (this.speaking) {
      this.stopSpeech();
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(this.buildSpokenText());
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

  copyWhatsAppSummary(): void {
    if (!this.jr || !this.report) return;
    const jr = this.jr;
    const lines = [
      `*ClearBill Jewellery Summary*`,
      `• Jeweller: ${jr.jewellerName}${jr.billDate ? ' (' + jr.billDate + ')' : ''}`,
      `• Metal/Purity: ${jr.purity} ${jr.billMode.toUpperCase()}${jr.huidCode ? ' · HUID ' + jr.huidCode : ''}`,
      `• Net Weight: ${jr.weights.netGrams.toFixed(3)}g (Gross ${jr.weights.grossGrams.toFixed(3)}g - Stone ${jr.weights.stoneGrams.toFixed(3)}g)`,
      `• Metal: ₹${jr.charges.metalValue.toFixed(2)} | VA+Making: ₹${(jr.charges.wastageAmount + jr.charges.makingCharge).toFixed(2)} | GST: ₹${(jr.charges.cgst + jr.charges.sgst + jr.charges.igst).toFixed(2)}`,
      `• Printed Total: ₹${jr.charges.printedTotal.toFixed(2)} (Computed: ₹${jr.charges.computedTotal.toFixed(2)})`,
      `• Flags: ${jr.flags.length}`,
      ``,
      `_${this.report.disclaimer}_`,
    ];

    if (navigator.clipboard) {
      navigator.clipboard.writeText(lines.join('\n')).then(() => {
        this.copied = true;
        setTimeout(() => (this.copied = false), 2500);
      });
    }
  }

  printSummary(): void {
    window.print();
  }
}
