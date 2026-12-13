import { Injectable } from '@angular/core';
import { jsPDF } from 'jspdf';
import { autoTable, CellHookData, RowInput } from 'jspdf-autotable';
import { AppDocument, CompanySnapshot } from '../models/document.models';
import { DOCUMENT_TYPES } from '../models/document-types';
import { prepareParagraphs, toVisual } from '../../shared/utilities/arabic-text';
import { dayMonth, dayNameEn, formatDateEn, todayIso } from '../../shared/utilities/date.utils';
import { formatMoney, formatQuantity } from '../../shared/utilities/number.utils';
import { arrayBufferToBase64 } from '../../shared/utilities/file.utils';

type RGB = [number, number, number];
type Align = 'left' | 'right' | 'center' | 'auto';

const FONT = 'IBMPlexSansArabic';
const FONT_FILES = {
  normal: '/fonts/IBMPlexSansArabic-Regular.ttf',
  bold: '/fonts/IBMPlexSansArabic-Bold.ttf',
} as const;

// Benzed X palette, sampled from the company's own invoice.
const NAVY: RGB = [3, 44, 67]; // #032C43
const BLUE: RGB = [61, 143, 196]; // #3D8FC4
const INK: RGB = [29, 42, 53]; // #1D2A35
const MUTED: RGB = [74, 88, 102]; // #4A5866
const FAINT: RGB = [93, 107, 120]; // #5D6B78
const LIGHT: RGB = [245, 248, 250]; // #F5F8FA
const LINE: RGB = [227, 232, 238];
const HEADER_SUB: RGB = [201, 215, 227];

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const M = 45; // side margin
const W = PAGE_W - M * 2; // content width
const CONT_TOP = 78; // content start on continuation pages
const BOTTOM = 66; // reserved for footer band
const FOOTER_H = 45; // navy footer band

let builtInArabicDisabled = false;

/**
 * jsPDF ships a naive Arabic shaper + bidi pass that runs on every text() call.
 * It breaks joined letters and mixed Arabic/English, so we remove those hooks
 * and feed jsPDF text that is already shaped and in visual order.
 */
function disableBuiltInArabicProcessing(): void {
  if (builtInArabicDisabled) return;
  const api = (jsPDF as unknown as { API: { events: [string, unknown][]; processArabic?: unknown } }).API;
  const events = api.events;
  for (let i = events.length - 1; i >= 0; i--) {
    const [name, fn] = events[i];
    const isArabicShaper = name === 'preProcessText' && fn === api.processArabic;
    const isBidi = name === 'postProcessText' && String(fn).includes('doBidiReorder');
    if (isArabicShaper || isBidi) events.splice(i, 1);
  }
  builtInArabicDisabled = true;
}

interface TextOpts {
  size: number;
  bold?: boolean;
  color?: RGB;
  align?: Align;
  lineHeight?: number;
}

@Injectable({ providedIn: 'root' })
export class PdfGeneratorService {
  private fontsPromise: Promise<Record<'normal' | 'bold', string>> | null = null;

  /** Loads the embedded Arabic/Latin font once (served from the SW cache when offline). */
  private loadFonts(): Promise<Record<'normal' | 'bold', string>> {
    if (!this.fontsPromise) {
      this.fontsPromise = Promise.all(
        (['normal', 'bold'] as const).map(async (style) => {
          const res = await fetch(FONT_FILES[style]);
          if (!res.ok) throw new Error(`Font ${style} failed: ${res.status}`);
          return [style, arrayBufferToBase64(await res.arrayBuffer())] as const;
        }),
      )
        .then((entries) => Object.fromEntries(entries) as Record<'normal' | 'bold', string>)
        .catch((err) => {
          this.fontsPromise = null;
          throw err;
        });
    }
    return this.fontsPromise;
  }

  /** New A4 document with the embedded Arabic/Latin font registered. */
  private async createPdf(): Promise<jsPDF> {
    disableBuiltInArabicProcessing();
    const fonts = await this.loadFonts();
    const pdf = new jsPDF({ unit: 'pt', format: 'a4', compress: true });
    pdf.addFileToVFS('IBMPlexSansArabic-Regular.ttf', fonts.normal);
    pdf.addFileToVFS('IBMPlexSansArabic-Bold.ttf', fonts.bold);
    pdf.addFont('IBMPlexSansArabic-Regular.ttf', FONT, 'normal');
    pdf.addFont('IBMPlexSansArabic-Bold.ttf', FONT, 'bold');
    pdf.setFont(FONT, 'normal');
    return pdf;
  }

  async generate(document: AppDocument): Promise<Blob> {
    const pdf = await this.createPdf();

    const meta = DOCUMENT_TYPES[document.type];
    const company = document.companySnapshot;
    pdf.setProperties({
      title: `${meta.titleEn} ${document.number}`,
      subject: meta.titleEn,
      author: company.nameEn,
      creator: 'Benzed X Invoices',
    });

    const ctx = new InvoiceLayout(pdf, document);
    let y = ctx.firstHeader();
    y = ctx.parties(y);
    y = ctx.itemsTable(y + 24);
    y = ctx.totals(y + 19);
    if (document.extras) y = ctx.extras(y + 20);
    if (document.notes) y = ctx.note('NOTES', document.notes, y + 24);
    if (document.type === 'quotation' && document.terms) y = ctx.note('TERMS & CONDITIONS', document.terms, y + 20);
    if (document.companySnapshot.signature?.enabled) ctx.signatures(y + 30, document.type === 'quotation');
    ctx.footerBands();

    return pdf.output('blob');
  }
}

export interface PdfHeader {
  /** Big English title, e.g. "INVOICE". */
  titleEn: string;
  /** Short reference repeated on continuation pages and in the footer. */
  reference: string;
  /** Label / value pairs shown beside the title. */
  metaRows: [string, string][];
}

/** Shared drawing helpers: company header, Arabic-aware text, sections, signatures, footers. */
export class PdfLayout {
  constructor(
    protected readonly pdf: jsPDF,
    protected readonly company: CompanySnapshot,
    protected readonly header: PdfHeader,
  ) {}

  // ---------- text primitives ----------

  protected setText(o: TextOpts): void {
    this.pdf.setFont(FONT, o.bold ? 'bold' : 'normal');
    this.pdf.setFontSize(o.size);
    this.pdf.setTextColor(...(o.color ?? INK));
  }

  /** Lines prepared for drawing (wrapped in logical order, then shaped + reordered). */
  protected lines(text: string, width: number, o: TextOpts) {
    this.setText(o);
    return prepareParagraphs(text, width, (s) => this.pdf.getTextWidth(s));
  }

  protected lineH(o: TextOpts): number {
    return o.size * (o.lineHeight ?? 1.4);
  }

  measure(text: string, width: number, o: TextOpts): number {
    return this.lines(text, width, o).length * this.lineH(o);
  }

  /** Draws wrapped text inside [x, x+width]; `auto` aligns RTL paragraphs to the right. */
  text(text: string, x: number, y: number, width: number, o: TextOpts): number {
    const lines = this.lines(text, width, o);
    const lh = this.lineH(o);
    for (const line of lines) {
      const align = o.align && o.align !== 'auto' ? o.align : line.direction === 'rtl' ? 'right' : 'left';
      const tx = align === 'right' ? x + width : align === 'center' ? x + width / 2 : x;
      this.pdf.text(line.text, tx, y, { align, baseline: 'top' });
      y += lh;
    }
    return y;
  }

  /** Single line, no wrapping. */
  protected label(text: string, x: number, y: number, o: TextOpts & { align?: 'left' | 'right' | 'center' }): void {
    this.setText(o);
    this.pdf.text(toVisual(text), x, y, { align: o.align ?? 'left', baseline: 'top' });
  }

  // ---------- page furniture ----------

  protected logoSize(maxW: number, maxH: number): { w: number; h: number } | null {
    if (!this.company.logo) return null;
    try {
      const props = this.pdf.getImageProperties(this.company.logo);
      const scale = Math.min(maxW / props.width, maxH / props.height);
      return { w: props.width * scale, h: props.height * scale };
    } catch {
      return null;
    }
  }

  protected drawLogo(x: number, y: number, maxW: number, maxH: number): number {
    const size = this.logoSize(maxW, maxH);
    if (!size) return 0;
    try {
      this.pdf.addImage(this.company.logo, 'PNG', x, y, size.w, size.h, undefined, 'FAST');
      return size.h;
    } catch {
      return 0;
    }
  }

  protected brandBar(): void {
    this.pdf.setFillColor(...NAVY);
    this.pdf.rect(0, 0, PAGE_W * 0.78, 6, 'F');
    this.pdf.setFillColor(...BLUE);
    this.pdf.rect(PAGE_W * 0.78, 0, PAGE_W * 0.22, 6, 'F');
  }

  firstPageHeader(): number {
    this.brandBar();
    const top = 30;
    const logoH = this.drawLogo(M, top, 100, 82);

    // Company block, right aligned.
    const bx = PAGE_W - M - 290;
    let y = top + 2;
    y = this.text(this.company.nameEn || ' ', bx, y, 290, { size: 13.5, bold: true, color: NAVY, align: 'right' });
    if (this.company.nameAr) {
      y = this.text(this.company.nameAr, bx, y + 1, 290, { size: 11, bold: true, color: NAVY, align: 'right' });
    }
    y += 4;
    const info: string[] = [];
    if (this.company.address) info.push(this.company.address);
    const contact = [this.company.phone && `Tel: ${this.company.phone}`, this.company.email && `Email: ${this.company.email}`]
      .filter(Boolean)
      .join('   |   ');
    if (contact) info.push(contact);
    const reg = [
      this.company.taxNumber && `Tax Reg. No.: ${this.company.taxNumber}`,
      this.company.commercialRegNumber && `C.R. No.: ${this.company.commercialRegNumber}`,
    ]
      .filter(Boolean)
      .join('   |   ');
    if (reg) info.push(reg);
    if (this.company.additionalInfo) info.push(this.company.additionalInfo);
    for (const line of info) {
      y = this.text(line, bx, y, 290, { size: 8.5, color: MUTED, align: 'right', lineHeight: 1.45 });
    }

    y = Math.max(top + logoH, y) + 16;
    this.pdf.setDrawColor(...LINE);
    this.pdf.setLineWidth(0.8);
    this.pdf.line(M, y, PAGE_W - M, y);

    // Title + meta
    y += 18;
    const titleSize = this.header.titleEn.length > 12 ? 19 : 24;
    this.label(this.header.titleEn, M, y, { size: titleSize, bold: true, color: NAVY });
    this.pdf.setFillColor(...BLUE);
    this.pdf.rect(M, y + titleSize * 1.25 + 4, 42, 3, 'F');

    const rows = this.header.metaRows;
    const lx = PAGE_W - M - 230;
    let my = y + 1;
    for (const [k, v] of rows) {
      this.label(k, lx, my, { size: 8.5, color: MUTED });
      my = this.text(v, lx + 80, my - 1, 150, { size: 10, bold: true, color: NAVY, align: 'right' }) + 3;
    }
    return Math.max(y + titleSize * 1.25 + 7, my);
  }

  protected compactHeader(): void {
    this.brandBar();
    const h = this.drawLogo(M, 20, 60, 36);
    this.label(`${this.header.titleEn}  ·  ${this.header.reference}`, PAGE_W - M, 30, {
      size: 10,
      bold: true,
      color: NAVY,
      align: 'right',
    });
    const lineY = Math.max(20 + h, 48) + 8;
    this.pdf.setDrawColor(...LINE);
    this.pdf.setLineWidth(0.8);
    this.pdf.line(M, lineY, PAGE_W - M, lineY);
  }

  protected newPage(): number {
    this.pdf.addPage();
    this.compactHeader();
    return CONT_TOP;
  }

  protected ensure(y: number, needed: number): number {
    return y + needed > PAGE_H - BOTTOM ? this.newPage() : y;
  }

  // ---------- blocks ----------

  /** Heading + flowing paragraph that may continue across pages. */
  section(title: string, body: string, y: number): number {
    const o: TextOpts = { size: 9.5, color: INK, lineHeight: 1.5 };
    const lines = this.lines(body, W, o);
    const lh = this.lineH(o);
    y = this.ensure(y, 22 + lh * Math.min(lines.length, 3));
    this.pdf.setFillColor(...BLUE);
    this.pdf.rect(M, y + 1, 3, 12, 'F');
    this.label(title, M + 9, y, { size: 10.5, bold: true, color: NAVY });
    y += 20;
    for (const line of lines) {
      if (y + lh > PAGE_H - BOTTOM) y = this.newPage();
      this.setText(o);
      const rtl = line.direction === 'rtl';
      this.pdf.text(line.text, rtl ? PAGE_W - M : M, y, { align: rtl ? 'right' : 'left', baseline: 'top' });
      y += lh;
    }
    return y;
  }

  /** `withCustomer` adds the "Customer Acceptance" block (quotations). */
  signatures(y: number, withCustomer = false): void {
    const sig = this.company.signature;
    const blocks: ('auth' | 'stamp' | 'customer')[] = ['auth'];
    if (sig?.showCompanyStamp) blocks.push('stamp');
    if (withCustomer && sig?.showCustomerSignature) blocks.push('customer');
    const showName = !!sig?.showSignatoryName && !!(sig.signatoryName || sig.signatoryTitle);
    const height = 100 + (showName ? 24 : 0);
    y = this.ensure(y, height);

    const gap = 24;
    const bw = (W - gap * (blocks.length - 1)) / blocks.length;
    blocks.forEach((kind, i) => {
      const x = M + i * (bw + gap);
      if (kind === 'stamp') {
        this.label('Company Stamp', x, y, { size: 9.5, bold: true, color: NAVY });
        this.pdf.setDrawColor(...LINE);
        this.pdf.setLineWidth(1);
        this.pdf.setLineDashPattern([3, 3], 0);
        this.pdf.roundedRect(x, y + 20, Math.min(bw, 150), 66, 6, 6, 'S');
        this.pdf.setLineDashPattern([], 0);
        return;
      }
      const title = kind === 'auth' ? 'Authorized Signature' : 'Customer Acceptance';
      this.label(title, x, y, { size: 9.5, bold: true, color: NAVY });
      this.pdf.setDrawColor(150, 162, 178);
      this.pdf.setLineWidth(0.8);
      this.pdf.line(x, y + 66, x + bw, y + 66);
      if (kind === 'auth') {
        this.label('Signature & Date', x, y + 71, { size: 8, color: MUTED });
        if (showName) {
          let ny = y + 86;
          if (sig.signatoryName) ny = this.text(sig.signatoryName, x, ny, bw, { size: 9.5, bold: true, color: NAVY, align: 'left' });
          if (sig.signatoryTitle) this.text(sig.signatoryTitle, x, ny, bw, { size: 8.5, color: MUTED, align: 'left' });
        }
      } else {
        this.label('Name, Signature & Date', x, y + 71, { size: 8, color: MUTED });
      }
    });
  }

  footers(): void {
    const total = this.pdf.getNumberOfPages();
    const left = [this.company.nameEn, this.company.phone, this.company.email].filter(Boolean).join('   ·   ');
    for (let p = 1; p <= total; p++) {
      this.pdf.setPage(p);
      const fy = PAGE_H - 40;
      this.pdf.setDrawColor(...LINE);
      this.pdf.setLineWidth(0.6);
      this.pdf.line(M, fy, PAGE_W - M, fy);
      this.label(left, M, fy + 9, { size: 7.5, color: MUTED });
      this.label(`${this.header.reference}   ·   Page ${p} of ${total}`, PAGE_W - M, fy + 9, {
        size: 7.5,
        bold: true,
        color: NAVY,
        align: 'right',
      });
    }
  }
}


/** "10,000" for whole amounts, "1,250.50" otherwise (matches the company's invoice style). */
function amountText(value: number): string {
  return Number.isInteger(Math.round(value * 100) / 100) ? Math.round(value).toLocaleString('en-US') : formatMoney(value);
}

function currencyAmount(value: number, currency: 'USD' | 'EGP'): string {
  return currency === 'USD' ? `$${amountText(value)}` : `${amountText(value)} EGP`;
}

/**
 * Benzed X invoice / quotation, laid out like the company's own invoice:
 * navy header band with the white logo, FROM / BILL TO, service table with
 * bold titles and bullet points, TOTAL band, an optional separately-billed
 * section (e.g. hosting in USD) and a navy footer band on every page.
 */
export class InvoiceLayout extends PdfLayout {
  private readonly meta;
  private readonly tableLeft = M;
  private readonly tableRight = PAGE_W - M;
  private readonly descX = M + 38;
  private readonly amountRight = PAGE_W - M - 7;

  constructor(
    pdf: jsPDF,
    private readonly doc: AppDocument,
  ) {
    const meta = DOCUMENT_TYPES[doc.type];
    super(pdf, doc.companySnapshot, { titleEn: meta.titleEn, reference: doc.number, metaRows: [] });
    this.meta = meta;
  }

  // ---------- helpers ----------

  /** Letter-spaced single line; jsPDF's own right alignment ignores charSpace, so we measure it ourselves. */
  private spaced(text: string, x: number, y: number, o: TextOpts & { spacing: number; align?: 'left' | 'right' }): void {
    this.setText(o);
    const width = this.pdf.getTextWidth(text) + o.spacing * Math.max(0, text.length - 1);
    const left = o.align === 'right' ? x - width : x;
    this.pdf.text(text, left, y, { baseline: 'top', charSpace: o.spacing });
  }

  private gradientStrip(y: number, h: number): void {
    const steps = 60;
    for (let i = 0; i < steps; i++) {
      const t = i / (steps - 1);
      const c = BLUE.map((b, k) => Math.round(b + (NAVY[k] - b) * t)) as RGB;
      this.pdf.setFillColor(...c);
      this.pdf.rect((PAGE_W / steps) * i, y, PAGE_W / steps + 0.5, h, 'F');
    }
  }

  private headerLogo(x: number, y: number, maxW: number, maxH: number): number {
    const src = this.company.logoOnDark || this.company.logo;
    if (!src) return 0;
    try {
      const props = this.pdf.getImageProperties(src);
      const scale = Math.min(maxW / props.width, maxH / props.height);
      const w = props.width * scale;
      const h = props.height * scale;
      if (!this.company.logoOnDark) {
        // Only a light-background logo: give it a white tile so it stays visible on navy.
        this.pdf.setFillColor(255, 255, 255);
        this.pdf.roundedRect(x - 5, y - 5, w + 10, h + 10, 4, 4, 'F');
      }
      this.pdf.addImage(src, 'PNG', x, y, w, h, undefined, 'FAST');
      return w;
    } catch {
      return 0;
    }
  }

  // ---------- page furniture ----------

  firstHeader(): number {
    const bandH = 122;
    this.pdf.setFillColor(...NAVY);
    this.pdf.rect(0, 0, PAGE_W, bandH, 'F');
    this.gradientStrip(bandH, 3.5);

    const logoW = this.headerLogo(M + 11, 47, 60, 34);
    const nameX = logoW ? Math.max(101, M + 11 + logoW + 14) : M + 11;
    this.label(this.company.nameEn || ' ', nameX, 49, { size: 17, bold: true, color: [255, 255, 255] });
    // The narrow tatweel of the embedded font is repeated to give the stretched look of the original.
    if (this.company.nameAr) this.label(this.company.nameAr.replace(/\u0640/g, '\u0640\u0640\u0640'), nameX, 72, { size: 8, color: HEADER_SUB });

    const right = PAGE_W - M - 3;
    const title = this.meta.titleEn;
    this.spaced(title, right, 37, { size: title.length > 8 ? 22 : 26, color: [255, 255, 255], spacing: 3.6, align: 'right' });
    const lines = [`No. ${this.doc.number}`, `Date: ${formatDateEn(this.doc.date)}`];
    if (this.doc.type === 'quotation' && this.doc.validity) lines.push(`Valid: ${this.doc.validity}`);
    let y = 69.5;
    for (const line of lines) {
      this.label(line, right, y, { size: 9.2, color: HEADER_SUB, align: 'right' });
      y += 12.7;
    }
    return bandH + 31;
  }

  protected override compactHeader(): void {
    this.pdf.setFillColor(...NAVY);
    this.pdf.rect(0, 0, PAGE_W, 46, 'F');
    this.gradientStrip(46, 2.5);
    const w = this.headerLogo(M + 11, 12, 34, 22);
    this.label(this.company.nameEn, M + 11 + (w ? w + 9 : 0), 16, { size: 10, bold: true, color: [255, 255, 255] });
    this.label(`${this.meta.titleEn}  ·  No. ${this.doc.number}`, PAGE_W - M - 3, 17, { size: 9, color: HEADER_SUB, align: 'right' });
  }

  /** Navy footer band with the thank-you line, contact details and page numbers. */
  footerBands(): void {
    const total = this.pdf.getNumberOfPages();
    const contact = [this.company.email, this.company.phone].filter(Boolean).join('  |  ');
    for (let p = 1; p <= total; p++) {
      this.pdf.setPage(p);
      const top = PAGE_H - FOOTER_H;
      this.pdf.setFillColor(...NAVY);
      this.pdf.rect(0, top, PAGE_W, FOOTER_H, 'F');
      const ty = top + FOOTER_H / 2 - 5;
      if (this.company.footerNote) this.label(this.company.footerNote, M, ty, { size: 8.8, color: [255, 255, 255] });
      if (contact) this.label(contact, PAGE_W - M, ty, { size: 8.8, color: [255, 255, 255], align: 'right' });
      if (total > 1) this.label(`Page ${p} of ${total}`, PAGE_W / 2, ty + 1, { size: 7.5, color: HEADER_SUB, align: 'center' });
    }
  }

  // ---------- blocks ----------

  parties(y: number): number {
    const half = (PAGE_W - M * 2) / 2 - 10;
    const left = M;
    const rightEdge = PAGE_W - M;
    this.spaced('FROM', left, y, { size: 8, bold: true, color: BLUE, spacing: 2.3 });
    this.spaced('BILL TO', rightEdge, y, { size: 8, bold: true, color: BLUE, spacing: 2.3, align: 'right' });

    const c = this.company;
    const from: string[] = [];
    if (c.phone) from.push(`Phone: ${c.phone}`);
    if (c.email) from.push(`Email: ${c.email}`);
    if (c.taxNumber) from.push(`Tax Reg. No.: ${c.taxNumber}`);
    if (c.commercialRegNumber) from.push(`C.R. No.: ${c.commercialRegNumber}`);
    if (c.address) from.push(c.address);
    if (c.additionalInfo) from.push(c.additionalInfo);

    const cu = this.doc.customer;
    const to: string[] = [];
    if (cu.attn) to.push(`Attn: ${cu.attn}`);
    if (cu.phone) to.push(`Phone: ${cu.phone}`);
    if (this.doc.project.name) to.push(`Project: ${this.doc.project.name}`);

    const nameO: TextOpts = { size: 11.3, bold: true, color: INK, lineHeight: 1.5 };
    const lineO: TextOpts = { size: 9.6, color: INK, lineHeight: 1.56 };
    let ly = this.text(c.nameEn, left, y + 16.5, half, { ...nameO, align: 'left' });
    for (const line of from) ly = this.text(line, left, ly, half, { ...lineO, align: 'left' });

    let ry = this.text(cu.name, rightEdge - half, y + 16.5, half, { ...nameO, align: 'right' });
    for (const line of to) ry = this.text(line, rightEdge - half, ry, half, { ...lineO, align: 'right' });
    return Math.max(ly, ry);
  }

  private tableHead(y: number, amountLabel: string, numbered = true): number {
    this.pdf.setFillColor(...NAVY);
    this.pdf.rect(this.tableLeft, y, this.tableRight - this.tableLeft, 23.5, 'F');
    const o = { size: 8, bold: true, color: [255, 255, 255] as RGB, spacing: 1.15 };
    if (numbered) this.spaced('#', M + 8, y + 7.3, o);
    this.spaced('DESCRIPTION', numbered ? this.descX : M + 8, y + 7.3, o);
    this.spaced(amountLabel, this.amountRight, y + 7.3, { ...o, align: 'right' });
    return y + 23.5;
  }

  /** Measures and draws service rows; continues on a new page (with the header row repeated) when needed. */
  private rows(
    y: number,
    items: { title: string; details: string; amount: string; num?: string }[],
    amountLabel: string,
  ): number {
    // Numbered tables (main items) indent the description; the separate section starts at the edge like the original.
    const numbered = items.some((i) => i.num);
    const descX = numbered ? this.descX : M + 8;
    const descW = this.amountRight - 80 - descX;
    const titleO: TextOpts = { size: 10.2, bold: true, color: INK, lineHeight: 1.3 };
    const bulletO: TextOpts = { size: 8.7, color: MUTED, lineHeight: 1.52 };
    y = this.tableHead(y, amountLabel, numbered);
    items.forEach((item, index) => {
      const titleLines = this.lines(item.title || '—', descW, titleO);
      const bullets = item.details
        .split('\n')
        .filter((l) => l.trim())
        .map((b) => this.lines(b, descW - 12, bulletO));
      const bulletCount = bullets.reduce((s, l) => s + l.length, 0);
      // Measured from the original invoice: 39pt for a one-bullet row, +13.2pt per extra bullet line.
      const h = 6 + titleLines.length * this.lineH(titleO) + (bulletCount ? 1.5 + bulletCount * this.lineH(bulletO) : 0) + 5.4;

      if (y + h > PAGE_H - FOOTER_H - 14) {
        this.pdf.addPage();
        this.compactHeader();
        y = this.tableHead(CONT_TOP - 8, amountLabel, numbered);
      }
      if (index % 2 === 0) {
        this.pdf.setFillColor(...LIGHT);
        this.pdf.rect(this.tableLeft, y, this.tableRight - this.tableLeft, h, 'F');
      }
      this.pdf.setDrawColor(...LINE);
      this.pdf.setLineWidth(0.6);
      this.pdf.line(this.tableLeft, y + h, this.tableRight, y + h);

      const top = y + 6;
      if (item.num) this.label(item.num, M + 8, top + 0.6, { size: 9.6, color: INK });
      this.label(item.amount, this.amountRight, top + 0.6, { size: 9.8, bold: !item.num, color: INK, align: 'right' });

      let ty = top;
      const lh = this.lineH(titleO);
      this.setText(titleO);
      for (const l of titleLines) {
        const rtl = l.direction === 'rtl';
        this.pdf.text(l.text, rtl ? descX + descW : descX, ty, { baseline: 'top', align: rtl ? 'right' : 'left' });
        ty += lh;
      }
      if (bulletCount) ty += 1.5;
      const blh = this.lineH(bulletO);
      for (const group of bullets) {
        group.forEach((l, i) => {
          this.setText(bulletO);
          const rtl = l.direction === 'rtl';
          const dotY = ty + bulletO.size * 0.62;
          this.pdf.setFillColor(...MUTED);
          if (rtl) {
            this.pdf.text(l.text, descX + descW - 12.5, ty, { baseline: 'top', align: 'right' });
            if (i === 0) this.pdf.circle(descX + descW - 5, dotY, 1.25, 'F');
          } else {
            if (i === 0) this.pdf.circle(descX + 5, dotY, 1.25, 'F');
            this.pdf.text(l.text, descX + 12.5, ty, { baseline: 'top' });
          }
          ty += blh;
        });
      }
      y += h;
    });
    return y;
  }

  itemsTable(y: number): number {
    const items = this.doc.items.map((it, i) => ({
      num: String(i + 1).padStart(2, '0'),
      title: it.title,
      details: it.details,
      amount: amountText(it.amount),
    }));
    return this.rows(y, items, 'AMOUNT (EGP)');
  }

  totals(y: number): number {
    const rows: [string, string][] = [['Subtotal', `${amountText(this.doc.subtotal)} EGP`]];
    if (this.doc.discount) rows.push(['Discount', `− ${amountText(this.doc.discount)} EGP`]);
    y = this.ensure(y, rows.length * 18 + 30);
    const bw = 232;
    const x = PAGE_W - M - bw;
    const right = PAGE_W - M - 7;
    for (const [k, v] of rows) {
      this.label(k, x + 7, y, { size: 9.6, color: INK });
      this.label(v, right, y, { size: 9.6, color: INK, align: 'right' });
      y += 16.5;
    }
    this.pdf.setFillColor(...NAVY);
    this.pdf.rect(x, y - 1, bw, 25, 'F');
    this.label('TOTAL', x + 7, y + 4.3, { size: 12.2, bold: true, color: [255, 255, 255] });
    this.label(`${amountText(this.doc.grandTotal)} EGP`, right, y + 3.8, { size: 13, bold: true, color: [255, 255, 255], align: 'right' });
    return y + 24;
  }

  /** Separately billed items (not part of the total), e.g. hosting & domain in USD. */
  extras(y: number): number {
    const x = this.doc.extras;
    if (!x) return y;
    y = this.ensure(y, 90);
    this.spaced(x.title || 'ADDITIONAL ITEMS', M, y, { size: 10, bold: true, color: NAVY, spacing: 1.25 });
    const items = x.items.map((it) => ({ title: it.title, details: it.details, amount: currencyAmount(it.amount, x.currency) }));
    y = this.rows(y + 19.5, items, `AMOUNT (${x.currency})`);
    if (x.note) y = this.text(x.note, M, y + 10.5, PAGE_W - M * 2, { size: 8.4, color: FAINT, align: 'auto', lineHeight: 1.5 });
    return y;
  }

  /** Small heading + paragraph (notes, terms). */
  note(title: string, body: string, y: number): number {
    const o: TextOpts = { size: 9.2, color: INK, lineHeight: 1.55 };
    const lines = this.lines(body, PAGE_W - M * 2, o);
    y = this.ensure(y, 20 + this.lineH(o) * Math.min(lines.length, 3));
    this.spaced(title, M, y, { size: 10, bold: true, color: NAVY, spacing: 1.25 });
    y += 18;
    const lh = this.lineH(o);
    for (const line of lines) {
      if (y + lh > PAGE_H - FOOTER_H - 14) y = this.newPage();
      this.setText(o);
      const rtl = line.direction === 'rtl';
      this.pdf.text(line.text, rtl ? PAGE_W - M : M, y, { baseline: 'top', align: rtl ? 'right' : 'left' });
      y += lh;
    }
    return y;
  }
}
