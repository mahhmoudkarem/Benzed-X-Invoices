import { Injectable } from '@angular/core';
import { jsPDF } from 'jspdf';
import { autoTable, CellHookData, RowInput } from 'jspdf-autotable';
import { AppDocument, CompanySnapshot } from '../models/document.models';
import { DOCUMENT_TYPES } from '../models/document-types';
import { prepareParagraphs, toVisual } from '../../shared/utilities/arabic-text';
import { formatDateAr, formatDateEn } from '../../shared/utilities/date.utils';
import { formatMoney, formatQuantity } from '../../shared/utilities/number.utils';
import { arrayBufferToBase64, loadImage } from '../../shared/utilities/file.utils';
import { PDF_ICONS, guessServiceIcon } from '../../shared/utilities/pdf-icons';

type RGB = [number, number, number];
type Align = 'left' | 'right' | 'center' | 'auto';

const FONT = 'Cairo';
const FONT_FILES = {
  normal: '/fonts/Cairo-Regular.ttf',
  bold: '/fonts/Cairo-Bold.ttf',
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
    pdf.addFileToVFS('Cairo-Regular.ttf', fonts.normal);
    pdf.addFileToVFS('Cairo-Bold.ttf', fonts.bold);
    pdf.addFont('Cairo-Regular.ttf', FONT, 'normal');
    pdf.addFont('Cairo-Bold.ttf', FONT, 'bold');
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
    const icons = await renderIcons(iconRequests(document));
    const ctx = new ModernInvoiceLayout(pdf, document, icons);
    let y = ctx.pageHeader();
    y = ctx.titleBlock(y);
    y = ctx.parties(y + 14);
    y = ctx.itemsTable(y + 14);
    y = ctx.notesAndTotals(y + 16);
    if (document.extras) y = ctx.extras(y + 16);
    if (document.type === 'quotation' && document.terms) y = ctx.terms(y + 14);
    ctx.paymentMethods(y + 12);
    ctx.footers();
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



// ======================================================================
// Benzed X invoice design (owner's mock-up, without signature/stamp).
// One layout for both languages: English left-to-right, Arabic mirrored right-to-left.
// ======================================================================

const ORANGE: RGB = [242, 101, 34]; // #F26522
const ORANGE_2: RGB = [247, 148, 30]; // #F7941E (gradient start)
const BG: RGB = [247, 249, 252];
const CARD_LINE: RGB = [230, 235, 242];
const SHADOW: RGB = [232, 237, 244];
const GREY: RGB = [96, 109, 125];
const PILL: RGB = [236, 240, 246];
const MX = 28; // page margin for this design
const CW = PAGE_W - MX * 2; // content width
const FOOT_Y = PAGE_H - 34; // footer text line
const SAFE_BOTTOM = PAGE_H - 54; // content must end above this
const GREY_HEX = '#606D7D';

/** Icon tile colours for service rows: [icon colour, tile background]. */
const TILE_COLORS: [string, RGB][] = [
  ['#F26522', [255, 240, 230]],
  ['#7C5CFC', [241, 237, 255]],
  ['#1E88E5', [232, 242, 253]],
  ['#16A34A', [230, 246, 237]],
  ['#DB2777', [252, 235, 243]],
  ['#0D9488', [228, 245, 243]],
];

const hex = (c: RGB) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');

/** "5,000" for whole amounts, "1,250.50" otherwise. */
function amountText(value: number): string {
  return Number.isInteger(Math.round(value * 100) / 100) ? Math.round(value).toLocaleString('en-US') : formatMoney(value);
}

/** Printed labels in both languages. */
const PDF_TEXT = {
  en: {
    invoice: 'Invoice',
    quotation: 'Quotation',
    invoicePill: 'Service Invoice',
    quotationPill: 'Price Quotation',
    invoiceNo: 'Invoice No.',
    quotationNo: 'Quotation No.',
    issueDate: 'Issue Date',
    dueDate: 'Due Date',
    validUntil: 'Valid Until',
    billedTo: 'Billed To',
    from: 'From',
    attn: 'Attn: ',
    project: 'Project: ',
    taxNo: 'Tax Reg. No.: ',
    crNo: 'C.R. No.: ',
    service: 'Service / Description',
    qty: 'Qty',
    unitPrice: 'Unit Price',
    total: 'Total',
    notes: 'Notes',
    subtotal: 'Subtotal',
    discount: 'Discount',
    tax: 'Tax',
    totalAmount: 'Total Amount',
    egp: 'EGP',
    usd: 'USD',
    separately: 'Billed separately — not included in the total',
    additional: 'Additional Items',
    terms: 'Terms & Conditions',
    payment: 'Payment Methods',
    instapay: 'InstaPay Transfer',
    bank: 'Bank Transfer',
    wallet: '{name} Transfer',
    cash: 'Cash at Office',
    accName: 'Name: ',
    accNo: 'A/C: ',
    iban: 'IBAN: ',
    page: 'Page {p} of {n}',
  },
  ar: {
    invoice: 'فاتورة',
    quotation: 'عرض سعر',
    invoicePill: 'فاتورة خدمات',
    quotationPill: 'عرض أسعار',
    invoiceNo: 'رقم الفاتورة',
    quotationNo: 'رقم عرض السعر',
    issueDate: 'تاريخ الإصدار',
    dueDate: 'تاريخ الاستحقاق',
    validUntil: 'ساري حتى',
    billedTo: 'فاتورة إلى',
    from: 'من',
    attn: 'عناية: ',
    project: 'المشروع: ',
    taxNo: 'الرقم الضريبي: ',
    crNo: 'السجل التجاري: ',
    service: 'الخدمة / الوصف',
    qty: 'الكمية',
    unitPrice: 'سعر الوحدة',
    total: 'الإجمالي',
    notes: 'ملاحظات',
    subtotal: 'المجموع الفرعي',
    discount: 'الخصم',
    tax: 'الضريبة',
    totalAmount: 'الإجمالي المستحق',
    egp: 'ج.م',
    usd: 'دولار',
    separately: 'تُحاسب منفصلة — غير مضافة على الإجمالي',
    additional: 'بنود إضافية',
    terms: 'الشروط والأحكام',
    payment: 'طرق الدفع',
    instapay: 'تحويل إنستاباي',
    bank: 'تحويل بنكي',
    wallet: 'تحويل {name}',
    cash: 'كاش في المكتب',
    accName: 'الاسم: ',
    accNo: 'رقم الحساب: ',
    iban: 'IBAN: ',
    page: 'صفحة {p} من {n}',
  },
} as const;
type PdfTextKey = keyof (typeof PDF_TEXT)['en'];

type IconKey = `${string}|${string}`;

/** Every icon (name + colour) the document needs, so they can be rasterised before drawing. */
function iconRequests(doc: AppDocument): [string, string][] {
  const navy = hex(NAVY);
  const orange = hex(ORANGE);
  const req: [string, string][] = [
    ['file', orange],
    ['calendar', navy],
    ['user', navy],
    ['building', navy],
    ['phone', GREY_HEX],
    ['mail', GREY_HEX],
    ['pin', GREY_HEX],
    ['file', GREY_HEX],
    ['user', GREY_HEX],
    ['wallet', orange],
    ['smartphone', '#7C3AED'],
    ['smartphone', '#E60000'],
    ['bank', orange],
    ['cash', '#16A34A'],
    ['globe', navy],
    ['mail', navy],
    ['phone', navy],
    ['pin', navy],
  ];
  const all = [...doc.items, ...(doc.extras?.items ?? [])];
  all.forEach((it, i) => req.push([it.icon || guessServiceIcon(it.title), TILE_COLORS[i % TILE_COLORS.length][0]]));
  return req;
}

const iconCache = new Map<string, string>();

/** Rasterises Lucide line icons to PNG data URLs (works offline, uses the browser's SVG renderer). */
async function renderIcons(requests: [string, string][]): Promise<Map<IconKey, string>> {
  const out = new Map<IconKey, string>();
  await Promise.all(
    requests.map(async ([name, color]) => {
      const key = `${name}|${color}` as IconKey;
      if (out.has(key)) return;
      const cached = iconCache.get(key);
      if (cached) {
        out.set(key, cached);
        return;
      }
      const markup = PDF_ICONS[name] ?? PDF_ICONS['sparkles'];
      const px = 96;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${markup}</svg>`;
      try {
        const img = await loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
        const canvas = document.createElement('canvas');
        canvas.width = px;
        canvas.height = px;
        canvas.getContext('2d')!.drawImage(img, 0, 0, px, px);
        const url = canvas.toDataURL('image/png');
        iconCache.set(key, url);
        out.set(key, url);
      } catch {
        /* icon is decorative: skip it */
      }
    }),
  );
  return out;
}

type DirAlign = 'left' | 'right' | 'center';

/**
 * The Benzed X invoice/quotation design: wordmark header, big title with pill,
 * number/dates card, Billed To / From cards, service table with icon tiles,
 * notes + totals with an orange "Total Amount" band, payment methods and a contact footer.
 *
 * All coordinates are written for the English (left-to-right) layout; the drawing helpers
 * below mirror them horizontally when the document is Arabic.
 */
export class ModernInvoiceLayout extends PdfLayout {
  private readonly rtl: boolean;
  private readonly L: (typeof PDF_TEXT)['en'] | (typeof PDF_TEXT)['ar'];

  constructor(
    pdf: jsPDF,
    private readonly doc: AppDocument,
    private readonly icons: Map<IconKey, string>,
  ) {
    const meta = DOCUMENT_TYPES[doc.type];
    super(pdf, doc.companySnapshot, { titleEn: meta.titleEn, reference: doc.number, metaRows: [] });
    this.rtl = doc.lang === 'ar';
    this.L = PDF_TEXT[this.rtl ? 'ar' : 'en'];
    this.background();
  }

  // ---------- mirroring helpers (x is always given in left-to-right terms) ----------

  private tr(key: PdfTextKey, params?: Record<string, string | number>): string {
    let t: string = this.L[key];
    if (params) for (const [k, v] of Object.entries(params)) t = t.replace(`{${k}}`, String(v));
    return t;
  }

  /** Left edge of a box of width w placed at x in the LTR layout. */
  private X(x: number, w = 0): number {
    return this.rtl ? PAGE_W - x - w : x;
  }

  private A(align: DirAlign): DirAlign {
    if (!this.rtl || align === 'center') return align;
    return align === 'left' ? 'right' : 'left';
  }

  private rect(x: number, y: number, w: number, h: number, style: 'F' | 'S' | 'FD'): void {
    this.pdf.rect(this.X(x, w), y, w, h, style);
  }

  private rrect(x: number, y: number, w: number, h: number, r: number, style: 'F' | 'S' | 'FD' | null): void {
    this.pdf.roundedRect(this.X(x, w), y, w, h, r, r, style);
  }

  private hline(x1: number, x2: number, y: number): void {
    this.pdf.line(this.X(x1), y, this.X(x2), y);
  }

  private vline(x: number, y1: number, y2: number): void {
    this.pdf.line(this.X(x), y1, this.X(x), y2);
  }

  private dot(x: number, y: number, r: number): void {
    this.pdf.circle(this.X(x), y, r, 'F');
  }

  /** Single line of text at x (LTR terms) with the given LTR alignment. */
  private txt(text: string, x: number, y: number, o: TextOpts & { align?: DirAlign }): void {
    this.label(text, this.X(x), y, { ...o, align: this.A((o.align as DirAlign) ?? 'left') });
  }

  /** Wrapped text inside [x, x+w] (LTR terms): start-aligned in the document's direction. */
  private para(text: string, x: number, y: number, w: number, o: TextOpts): number {
    return this.text(text, this.X(x, w), y, w, { ...o, align: this.rtl ? 'right' : (o.align ?? 'left') });
  }

  private icon(name: string, color: string, x: number, y: number, size: number): void {
    const url = this.icons.get(`${name}|${color}` as IconKey);
    if (!url) return;
    try {
      this.pdf.addImage(url, 'PNG', this.X(x, size), y, size, size, `icon-${name}-${color}`, 'FAST');
    } catch {
      /* decorative */
    }
  }

  private background(): void {
    this.pdf.setFillColor(...BG);
    this.pdf.rect(0, 0, PAGE_W, PAGE_H, 'F');
  }

  /** White rounded card with a soft shadow. */
  private card(x: number, y: number, w: number, h: number, r = 9): void {
    this.pdf.setFillColor(...SHADOW);
    this.rrect(x, y + 2, w, h, r, 'F');
    this.pdf.setFillColor(255, 255, 255);
    this.pdf.setDrawColor(...CARD_LINE);
    this.pdf.setLineWidth(0.6);
    this.rrect(x, y, w, h, r, 'FD');
  }

  private width(text: string, size: number, bold = false): number {
    this.setText({ size, bold });
    return this.pdf.getTextWidth(toVisual(text));
  }

  /** Gradient inside a rounded rectangle; it runs towards the reading end in both languages. */
  private gradientBox(x: number, y: number, w: number, h: number, r: number, from: RGB, to: RGB): void {
    this.pdf.saveGraphicsState();
    this.rrect(x, y, w, h, r, null);
    this.pdf.clip();
    this.pdf.discardPath();
    const steps = 48;
    for (let i = 0; i < steps; i++) {
      const t = i / (steps - 1);
      this.pdf.setFillColor(...(from.map((f, k) => Math.round(f + (to[k] - f) * t)) as RGB));
      this.rect(x + (w / steps) * i, y, w / steps + 0.6, h, 'F');
    }
    this.pdf.restoreGraphicsState();
  }

  private logoAt(x: number, y: number, maxW: number, maxH: number): number {
    const src = this.company.logo;
    if (!src) return 0;
    try {
      const p = this.pdf.getImageProperties(src);
      const s = Math.min(maxW / p.width, maxH / p.height);
      const w = p.width * s;
      this.pdf.addImage(src, 'PNG', this.X(x, w), y, w, p.height * s, 'company-logo', 'FAST');
      return w;
    } catch {
      return 0;
    }
  }

  private money(v: number, currency: 'EGP' | 'USD' = 'EGP'): string {
    if (currency === 'USD') return this.rtl ? `${amountText(v)} ${this.L.usd}` : `$${amountText(v)}`;
    return `${amountText(v)} ${this.L.egp}`;
  }

  private date(iso: string): string {
    return iso ? (this.rtl ? formatDateAr(iso) : formatDateEn(iso)) : '—';
  }

  // ---------- page furniture ----------

  /** Brand wordmark ("BENZED X / Marketing") — always Latin, placed after the logo. */
  private wordmark(x: number, y: number): void {
    const c = this.company;
    const main = c.wordmarkMain || c.nameEn;
    const size = 23;
    const mainW = this.width(main, size, true);
    const accentW = c.wordmarkAccent ? 5 + this.width(c.wordmarkAccent, size, true) : 0;
    const blockW = Math.max(mainW + accentW, c.wordmarkSub ? this.width(c.wordmarkSub, 17) : 0);
    const left = this.X(x, blockW) + (this.rtl ? blockW - (mainW + accentW) : 0);
    this.label(main, left, y, { size, bold: true, color: NAVY });
    if (c.wordmarkAccent) this.label(c.wordmarkAccent, left + mainW + 5, y, { size, bold: true, color: ORANGE });
    if (c.wordmarkSub) {
      const subLeft = this.rtl ? this.X(x, blockW) + blockW - this.width(c.wordmarkSub, 17) : x + 1;
      this.label(c.wordmarkSub, subLeft, y + 26, { size: 17, color: NAVY });
    }
  }

  pageHeader(): number {
    const top = 22;
    const lw = this.logoAt(MX, top, 62, 50);
    const divX = MX + (lw ? lw + 12 : 0);
    if (lw) {
      this.pdf.setDrawColor(...CARD_LINE);
      this.pdf.setLineWidth(1);
      this.vline(divX, top + 3, top + 47);
    }
    this.wordmark(divX + (lw ? 12 : 0), top - 2);
    const tagline = this.rtl ? this.company.taglineAr || this.company.tagline : this.company.tagline;
    const servicesLine = this.rtl ? this.company.servicesLineAr || this.company.servicesLine : this.company.servicesLine;
    if (tagline) this.txt(tagline, 300, top + 6, { size: 11.5, bold: true, color: NAVY });
    if (servicesLine) this.txt(servicesLine, 300, top + 25, { size: 9.5, color: GREY });
    return top + 68;
  }

  /** Small header on continuation pages. */
  protected override compactHeader(): void {
    this.background();
    const lw = this.logoAt(MX, 20, 30, 24);
    const brand = `${this.company.wordmarkMain || this.company.nameEn} ${this.company.wordmarkAccent}`.trim();
    const bw = this.width(brand, 12, true);
    this.label(brand, this.X(MX + (lw ? lw + 9 : 0), bw), 22, { size: 12, bold: true, color: NAVY });
    const no = this.doc.type === 'invoice' ? this.L.invoiceNo : this.L.quotationNo;
    this.txt(`${no} ${this.doc.number}`, PAGE_W - MX, 24, { size: 9.5, bold: true, color: NAVY, align: 'right' });
    this.pdf.setDrawColor(...CARD_LINE);
    this.pdf.setLineWidth(0.8);
    this.hline(MX, PAGE_W - MX, 52);
  }

  protected override newPage(): number {
    this.pdf.addPage();
    this.compactHeader();
    return 70;
  }

  private fits(y: number, h: number): number {
    return y + h > SAFE_BOTTOM ? this.newPage() : y;
  }

  /** Contact footer on every page (website · email · phone · address), plus page numbers. */
  override footers(): void {
    const c = this.company;
    const parts: [string, string][] = [];
    if (c.website) parts.push(['globe', c.website]);
    if (c.email) parts.push(['mail', c.email]);
    if (c.phone) parts.push(['phone', c.phone]);
    if (c.address) parts.push(['pin', c.address]);
    const total = this.pdf.getNumberOfPages();
    const navy = hex(NAVY);
    for (let p = 1; p <= total; p++) {
      this.pdf.setPage(p);
      this.pdf.setDrawColor(...CARD_LINE);
      this.pdf.setLineWidth(0.8);
      this.hline(MX, PAGE_W - MX, FOOT_Y - 14);
      if (parts.length) {
        const gap = 26;
        const widths = parts.map(([, t]) => 15 + this.width(t, 9));
        let x = (PAGE_W - (widths.reduce((s, w) => s + w, 0) + gap * (parts.length - 1))) / 2;
        parts.forEach(([icon, t], i) => {
          this.icon(icon, navy, x, FOOT_Y - 1.5, 11);
          this.txt(t, x + 15, FOOT_Y - 1, { size: 9, color: INK });
          x += widths[i] + gap;
          if (i < parts.length - 1) {
            this.pdf.setDrawColor(...CARD_LINE);
            this.vline(x - gap / 2, FOOT_Y - 3, FOOT_Y + 11);
          }
        });
      }
      if (total > 1) this.txt(this.tr('page', { p, n: total }), PAGE_W - MX, FOOT_Y + 16, { size: 7.5, color: GREY, align: 'right' });
    }
  }

  // ---------- blocks ----------

  titleBlock(y: number): number {
    const isInvoice = this.doc.type === 'invoice';
    this.pdf.setFillColor(...ORANGE);
    this.rrect(MX, y + 6, 3.5, 50, 1.7, 'F');
    const title = isInvoice ? this.L.invoice : this.L.quotation;
    this.txt(title, MX + 16, y - 4, { size: this.rtl ? 40 : isInvoice ? 44 : 36, bold: true, color: NAVY });

    const pill = isInvoice ? this.L.invoicePill : this.L.quotationPill;
    const spacing = this.rtl ? 0 : 1.6; // letter-spacing would break Arabic joining
    this.setText({ size: 9.6 });
    const textW = this.pdf.getTextWidth(toVisual(pill)) + spacing * (pill.length - 1);
    const pw = textW + 26;
    this.pdf.setFillColor(...PILL);
    this.rrect(MX + 16, y + 57, pw, 19, 9.5, 'F');
    this.setText({ size: 9.6, color: [74, 88, 102] });
    this.pdf.text(toVisual(pill), this.X(MX + 29, textW), y + 61, { baseline: 'top', charSpace: spacing });

    // Number / dates card
    const cw = 252;
    const cx = PAGE_W - MX - cw;
    const ch = 88;
    this.card(cx, y - 4, cw, ch, 11);
    this.icon('file', hex(ORANGE), cx + 16, y + 9, 22);
    this.txt(isInvoice ? this.L.invoiceNo : this.L.quotationNo, cx + 50, y + 5, { size: 8.5, color: GREY });
    this.txt(this.doc.number, cx + 50, y + 18, { size: 13, bold: true, color: INK });
    this.pdf.setDrawColor(...CARD_LINE);
    this.pdf.setLineWidth(0.7);
    this.hline(cx + 16, cx + cw - 16, y + 40);
    const half = (cw - 32) / 2;
    const dates: [string, string][] = [
      [this.L.issueDate, this.date(this.doc.date)],
      [isInvoice ? this.L.dueDate : this.L.validUntil, this.date(this.doc.dueDate)],
    ];
    dates.forEach(([k, v], i) => {
      const x = cx + 16 + i * (half + 8);
      this.icon('calendar', hex(NAVY), x, y + 50, 19);
      this.txt(k, x + 27, y + 46, { size: 8, color: GREY });
      this.txt(v, x + 27, y + 58, { size: 10, bold: true, color: INK });
    });
    this.vline(cx + 16 + half + 2, y + 48, y + 74);
    return y + ch;
  }

  parties(y: number): number {
    const gap = 14;
    const w = (CW - gap) / 2;
    const c = this.company;
    const cu = this.doc.customer;
    const billed: [string, string][] = [];
    if (cu.attn) billed.push(['user', this.L.attn + cu.attn]);
    if (cu.phone) billed.push(['phone', cu.phone]);
    if (cu.email) billed.push(['mail', cu.email]);
    if (cu.address) billed.push(['pin', cu.address]);
    if (this.doc.project.name) billed.push(['file', this.L.project + this.doc.project.name]);
    const from: [string, string][] = [];
    if (c.taxNumber) from.push(['file', this.L.taxNo + c.taxNumber]);
    if (c.commercialRegNumber) from.push(['file', this.L.crNo + c.commercialRegNumber]);
    if (c.phone) from.push(['phone', c.phone]);
    if (c.email) from.push(['mail', c.email]);
    if (c.address) from.push(['pin', c.address]);
    const companyName = this.rtl ? c.nameAr || c.nameEn : c.nameEn;

    const inner = w - 64;
    const nameO: TextOpts = { size: 15, bold: true, color: NAVY, lineHeight: 1.3 };
    const lineO: TextOpts = { size: 9.8, color: INK, lineHeight: 1.5 };
    const blockH = (name: string, rows: [string, string][]) =>
      30 + this.measure(name, inner, nameO) + 4 + rows.reduce((s, [, t]) => s + this.measure(t, inner - 4, lineO), 0) + 10;
    const h = Math.max(blockH(cu.name, billed), blockH(companyName, from), 92);
    y = this.fits(y, h);

    const draw = (x: number, title: string, icon: string, accent: RGB, name: string, rows: [string, string][]) => {
      this.card(x, y, w, h, 11);
      this.pdf.setFillColor(...accent);
      this.rrect(x + 14, y + 36, 3, h - 50, 1.5, 'F');
      this.icon(icon, hex(NAVY), x + 14, y + 11, 21);
      this.txt(title, x + 48, y + 9, { size: 10.5, bold: true, color: INK });
      let ty = this.para(name, x + 48, y + 23, inner, nameO) + 3;
      for (const [ic, t] of rows) {
        this.icon(ic, GREY_HEX, x + 30, ty + 2.5, 11);
        ty = this.para(t, x + 48, ty, inner - 4, lineO);
      }
    };
    draw(MX, this.L.billedTo, 'user', ORANGE, cu.name, billed);
    draw(MX + w + gap, this.L.from, 'building', NAVY, companyName, from);
    return y + h;
  }

  // ---------- service table ----------

  private readonly cols = (() => {
    const num = 34;
    const qty = 48;
    const unit = 92;
    const total = 92;
    const service = CW - num - qty - unit - total;
    const x0 = MX;
    return {
      num: [x0, num],
      service: [x0 + num, service],
      qty: [x0 + num + service, qty],
      unit: [x0 + num + service + qty, unit],
      total: [x0 + num + service + qty + unit, total],
    } as const;
  })();

  private tableHeader(y: number, currency: 'EGP' | 'USD'): number {
    const h = 28;
    this.pdf.setFillColor(...NAVY);
    this.rrect(MX, y, CW, h, 9, 'F');
    this.rect(MX, y + h - 9, CW, 9, 'F');
    const o = { size: 9.8, bold: true, color: [255, 255, 255] as RGB };
    const c = this.cols;
    const ty = y + 7.5;
    const cur = currency === 'USD' ? this.L.usd : this.L.egp;
    this.txt('#', c.num[0] + c.num[1] / 2, ty, { ...o, align: 'center' });
    this.txt(this.L.service, c.service[0] + c.service[1] / 2, ty, { ...o, align: 'center' });
    this.txt(this.L.qty, c.qty[0] + c.qty[1] / 2, ty, { ...o, align: 'center' });
    this.txt(`${this.L.unitPrice} (${cur})`, c.unit[0] + c.unit[1] / 2, ty, { ...o, align: 'center' });
    this.txt(`${this.L.total} (${cur})`, c.total[0] + c.total[1] / 2, ty, { ...o, align: 'center' });
    return y + h;
  }

  /** Draws rows inside a white table card; continues on new pages with the header repeated. */
  private table(y: number, items: AppDocument['items'], currency: 'EGP' | 'USD', colorOffset = 0): number {
    const c = this.cols;
    const titleO: TextOpts = { size: 10.8, bold: true, color: INK, lineHeight: 1.3 };
    const descO: TextOpts = { size: 8.6, color: GREY, lineHeight: 1.45 };
    const textX = c.service[0] + 44;
    const textW = c.service[1] - 52;
    const money = (v: number) => (currency === 'USD' && !this.rtl ? `$${amountText(v)}` : amountText(v));

    const rows = items.map((it) => {
      const title = this.lines(it.title || '—', textW, titleO);
      const desc = it.details ? this.lines(it.details, textW, descO) : [];
      const h = Math.max(39, 10 + title.length * this.lineH(titleO) + desc.length * this.lineH(descO) + 8);
      return { it, title, desc, h };
    });

    let pageStartY = y;
    let bodyTop = 0;
    const closeCard = (bottom: number) => {
      this.pdf.setDrawColor(...CARD_LINE);
      this.pdf.setLineWidth(0.7);
      for (const key of ['service', 'qty', 'unit', 'total'] as const) this.vline(c[key][0], bodyTop, bottom);
      this.rrect(MX, pageStartY, CW, bottom - pageStartY, 9, 'S');
    };
    const startCard = (top: number, firstH: number) => {
      pageStartY = top;
      const remaining = rows.reduce((s, r) => s + r.h, 0);
      const h = Math.max(Math.min(remaining + 28, SAFE_BOTTOM - top), firstH + 28);
      this.pdf.setFillColor(...SHADOW);
      this.rrect(MX, top + 2, CW, h, 9, 'F');
      this.pdf.setFillColor(255, 255, 255);
      this.rrect(MX, top, CW, h, 9, 'F');
      bodyTop = this.tableHeader(top, currency);
      this.watermark(bodyTop, h - 28);
      return bodyTop;
    };

    y = this.fits(y, 28 + (rows[0]?.h ?? 44));
    y = startCard(y, rows[0]?.h ?? 44);
    rows.forEach((r, i) => {
      if (y + r.h > SAFE_BOTTOM) {
        closeCard(y);
        y = this.newPage();
        y = startCard(y, r.h);
      }
      const mid = y + r.h / 2;
      if (y > bodyTop) {
        this.pdf.setDrawColor(...CARD_LINE);
        this.pdf.setLineWidth(0.6);
        this.hline(MX, MX + CW, y);
      }
      this.txt(String(i + 1).padStart(2, '0'), c.num[0] + c.num[1] / 2, mid - 7, { size: 10.5, bold: true, color: INK, align: 'center' });
      const [color, tile] = TILE_COLORS[(i + colorOffset) % TILE_COLORS.length];
      this.pdf.setFillColor(...tile);
      this.rrect(c.service[0] + 9, mid - 13, 26, 26, 6, 'F');
      this.icon(r.it.icon || guessServiceIcon(r.it.title), color, c.service[0] + 14.5, mid - 7.5, 15);

      const contentH = r.title.length * this.lineH(titleO) + r.desc.length * this.lineH(descO);
      let ty = mid - contentH / 2;
      for (const [lines, o] of [
        [r.title, titleO],
        [r.desc, descO],
      ] as const) {
        this.setText(o);
        for (const l of lines) {
          // Start-aligned in the document direction; a line in the other script follows its own direction.
          const atRight = this.rtl || l.direction === 'rtl';
          this.pdf.text(l.text, atRight ? this.X(textX, textW) + textW : this.X(textX, textW), ty, {
            baseline: 'top',
            align: atRight ? 'right' : 'left',
          });
          ty += this.lineH(o);
        }
      }
      const numO = { size: 10.8, bold: true, color: INK };
      this.txt(formatQuantity(r.it.quantity), c.qty[0] + c.qty[1] / 2, mid - 7.5, { ...numO, align: 'center' });
      this.txt(money(r.it.unitPrice), c.unit[0] + c.unit[1] - 12, mid - 7.5, { ...numO, align: 'right' });
      this.txt(money(r.it.amount), c.total[0] + c.total[1] - 12, mid - 7.5, { ...numO, align: 'right' });
      y += r.h;
    });
    closeCard(y);
    return y;
  }

  /** Very faint logo behind the table rows, like the mock-up's watermark. */
  private watermark(top: number, h: number): void {
    if (!this.company.logo || h < 60) return;
    try {
      const p = this.pdf.getImageProperties(this.company.logo);
      const size = Math.min(h - 10, 150);
      const w = (p.width / p.height) * size;
      const GState = (this.pdf as unknown as { GState: new (o: { opacity: number }) => unknown }).GState;
      this.pdf.saveGraphicsState();
      (this.pdf as unknown as { setGState: (g: unknown) => void }).setGState(new GState({ opacity: 0.05 }));
      this.pdf.addImage(this.company.logo, 'PNG', PAGE_W / 2 + (this.rtl ? -40 : 40) - w / 2, top + (h - size) / 2, w, size, 'company-logo', 'FAST');
      this.pdf.restoreGraphicsState();
    } catch {
      /* decorative */
    }
  }

  itemsTable(y: number): number {
    return this.table(y, this.doc.items, 'EGP');
  }

  // ---------- notes + totals ----------

  notesAndTotals(y: number): number {
    const d = this.doc;
    const rows: [string, string, RGB][] = [[this.L.subtotal, this.money(d.subtotal), INK]];
    if (d.discount) rows.push([this.L.discount, `-${this.money(d.discount)}`, ORANGE]);
    if (d.taxEnabled && d.taxAmount) rows.push([`${this.L.tax} (${formatQuantity(d.taxRate)}%)`, this.money(d.taxAmount), INK]);
    const tw = 252;
    const tx = PAGE_W - MX - tw;
    const rowH = 21;
    const cardH = 12 + rows.length * rowH + 42;

    const noteLines = d.notes
      ? d.notes
          .split('\n')
          .map((l) => l.replace(/^\s*[-•*·]\s*/, '').trim())
          .filter(Boolean)
      : [];
    const nw = CW - tw - 30;
    const noteO: TextOpts = { size: 9.8, color: INK, lineHeight: 1.5 };
    const prepared = noteLines.map((l) => this.lines(l, nw - 16, noteO));
    const notesH = noteLines.length ? 30 + prepared.reduce((s, p) => s + p.length * this.lineH(noteO) + 3, 0) : 0;
    y = this.fits(y, Math.max(cardH, notesH));

    if (noteLines.length) {
      this.icon('file', hex(ORANGE), MX, y + 2, 20);
      this.txt(this.L.notes, MX + 28, y, { size: 14, bold: true, color: NAVY });
      let ny = y + 28;
      for (const lines of prepared) {
        this.pdf.setFillColor(...ORANGE);
        this.dot(MX + 4, ny + 7, 1.9);
        lines.forEach((l) => {
          this.setText(noteO);
          this.pdf.text(l.text, this.rtl ? this.X(MX + 16, nw - 16) + nw - 16 : MX + 16, ny, { baseline: 'top', align: this.rtl ? 'right' : 'left' });
          ny += this.lineH(noteO);
        });
        ny += 3;
      }
    }

    this.card(tx, y, tw, cardH, 11);
    let ry = y + 10;
    for (const [k, v, color] of rows) {
      this.txt(k, tx + 16, ry, { size: 10.5, color: INK });
      this.txt(v, tx + tw - 16, ry, { size: 10.5, bold: true, color, align: 'right' });
      ry += rowH;
    }
    const by = y + cardH - 38;
    this.gradientBox(tx, by, tw, 38, 10, ORANGE_2, ORANGE);
    this.txt(this.L.totalAmount, tx + 16, by + 10, { size: 12.5, bold: true, color: [255, 255, 255] });
    this.txt(this.money(d.grandTotal), tx + tw - 16, by + 7, { size: 17, bold: true, color: [255, 255, 255], align: 'right' });
    return y + Math.max(cardH, notesH);
  }

  /** Separately billed items (e.g. hosting in USD), not part of the total. */
  extras(y: number): number {
    const x = this.doc.extras;
    if (!x) return y;
    y = this.fits(y, 110);
    this.txt(x.title || this.L.additional, MX, y, { size: 12, bold: true, color: NAVY });
    this.txt(this.L.separately, PAGE_W - MX, y + 2, { size: 8.5, color: GREY, align: 'right' });
    y = this.table(y + 22, x.items, x.currency, this.doc.items.length);
    if (x.note) y = this.para(x.note, MX, y + 8, CW, { size: 8.6, color: GREY, lineHeight: 1.5 });
    return y;
  }

  terms(y: number): number {
    const o: TextOpts = { size: 9.4, color: INK, lineHeight: 1.55 };
    const lines = this.lines(this.doc.terms, CW, o);
    y = this.fits(y, 30 + Math.min(lines.length, 3) * this.lineH(o));
    this.txt(this.L.terms, MX, y, { size: 12, bold: true, color: NAVY });
    y += 20;
    for (const l of lines) {
      if (y + this.lineH(o) > SAFE_BOTTOM) y = this.newPage();
      this.setText(o);
      this.pdf.text(l.text, this.rtl ? PAGE_W - MX : MX, y, { baseline: 'top', align: this.rtl ? 'right' : 'left' });
      y += this.lineH(o);
    }
    return y;
  }

  // ---------- payment methods ----------

  paymentMethods(y: number): number {
    const p = this.company.payment;
    if (!p) return y;
    type Col = { icon: string; color: string; title: string; lines: string[] };
    const cols: Col[] = [];
    if (p.instapay?.enabled && (p.instapay.phone || p.instapay.handle)) {
      cols.push({
        icon: 'smartphone',
        color: '#7C3AED',
        title: this.L.instapay,
        lines: [p.instapay.phone, p.instapay.handle ? `@${p.instapay.handle.replace(/^@/, '')}` : ''].filter(Boolean),
      });
    }
    if (p.wallet?.enabled && p.wallet.number) {
      const name = this.rtl ? p.wallet.labelAr || p.wallet.label : p.wallet.label;
      cols.push({ icon: 'smartphone', color: '#E60000', title: this.tr('wallet', { name: name || 'Wallet' }), lines: [p.wallet.number] });
    }
    if (p.bank?.enabled && (p.bank.accountNumber || p.bank.iban)) {
      cols.push({
        icon: 'bank',
        color: hex(ORANGE),
        title: this.L.bank,
        lines: [
          p.bank.bankName,
          p.bank.holder ? this.L.accName + p.bank.holder : '',
          p.bank.accountNumber ? this.L.accNo + p.bank.accountNumber : '',
          p.bank.iban ? this.L.iban + p.bank.iban : '',
        ].filter(Boolean),
      });
    }
    if (p.cash?.enabled) {
      const note = this.rtl ? p.cash.noteAr || p.cash.note : p.cash.note;
      cols.push({ icon: 'cash', color: '#16A34A', title: this.L.cash, lines: [note].filter(Boolean) });
    }
    if (!cols.length) return y;
    const innerW = CW - 20;
    // Each column: small icon + title on one line, details below at full column width.
    // Preferred: all methods in one row (the bank column takes the remaining width); else two per row.
    const lineO: TextOpts = { size: 8, color: INK, lineHeight: 1.42 };
    const titleO: TextOpts = { size: 9.2, bold: true, color: INK, lineHeight: 1.2 };
    const ICON = 15;
    const GAP = 14;
    const natural = cols.map((c) => GAP + Math.max(ICON + 5 + this.width(c.title, 9.2, true), ...c.lines.map((l) => this.width(l, 8))));
    const flexible = cols.findIndex((c) => c.icon === 'bank');
    const fixedSum = natural.reduce((s, w, i) => (i === flexible ? s : s + w), 0);
    const total = natural.reduce((s, w) => s + w, 0);
    const oneRow = total <= innerW || (flexible >= 0 && innerW - fixedSum >= 150);
    const perRow = oneRow ? cols.length : 2;
    const rows: Col[][] = [];
    for (let i = 0; i < cols.length; i += perRow) rows.push(cols.slice(i, i + perRow));
    const widthsFor = (row: Col[]): number[] => {
      if (!oneRow) return row.map(() => innerW / 2);
      if (total <= innerW) return natural.map((w) => w + (innerW - total) / row.length);
      return natural.map((w, i) => (i === flexible ? innerW - fixedSum : w));
    };
    const titleW = (w: number) => w - GAP - ICON - 5;
    const colHeight = (c: Col, w: number) =>
      this.measure(c.title, titleW(w), titleO) + 4 + c.lines.reduce((s, l) => s + this.measure(l, w - GAP, lineO), 0);
    const rowHeights = rows.map((row) => {
      const ws = widthsFor(row);
      return Math.max(...row.map((c, i) => colHeight(c, ws[i]))) + 20;
    });
    const cardH = rowHeights.reduce((s, h) => s + h, 0);
    y = this.fits(y, 24 + cardH);

    this.icon('wallet', hex(ORANGE), MX, y, 18);
    this.txt(this.L.payment, MX + 26, y - 1, { size: 12.5, bold: true, color: NAVY });
    const hw = 26 + this.width(this.L.payment, 12.5, true) + 14;
    this.pdf.setDrawColor(...CARD_LINE);
    this.pdf.setLineWidth(0.8);
    this.hline(MX + hw, PAGE_W - MX, y + 9);
    y += 24;

    this.card(MX, y, CW, cardH, 11);
    let ry = y;
    rows.forEach((row, r) => {
      const ws = widthsFor(row);
      const rh = rowHeights[r];
      if (r > 0) {
        this.pdf.setDrawColor(...CARD_LINE);
        this.pdf.setLineWidth(0.7);
        this.hline(MX + 16, MX + CW - 16, ry);
      }
      let x = MX + 10;
      row.forEach((c, i) => {
        const w = ws[i];
        const cx = x + (i ? GAP / 2 : 4);
        this.icon(c.icon, c.color, cx, ry + 10, ICON);
        let ly = this.para(c.title, cx + ICON + 5, ry + 10, titleW(w), titleO) + 4;
        for (const l of c.lines) ly = this.para(l, cx, ly, w - GAP, lineO);
        x += w;
        if (i < row.length - 1) {
          this.pdf.setDrawColor(...CARD_LINE);
          this.pdf.setLineWidth(0.7);
          this.vline(x, ry + 10, ry + rh - 10);
        }
      });
      ry += rh;
    });
    return y + cardH;
  }
}
