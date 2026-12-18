import { Injectable, Injector, inject, signal } from '@angular/core';
import { AppDocument, DocumentType } from '../models/document.models';
import { DocumentService } from './document.service';
import type { PdfGeneratorService } from './pdf-generator.service';
import { UiService, errorMessage } from './ui.service';
import { safeFileName, saveBlob } from '../../shared/utilities/file.utils';
import { I18nService } from '../i18n/i18n.service';

export type ExportFormat = 'pdf' | 'png';

export interface PdfPreviewState {
  url: string;
  blob: Blob;
  fileName: string;
  title: string;
}

/** PDF preview / download used by the editors, dashboard and history. */
@Injectable({ providedIn: 'root' })
export class DocumentActionsService {
  private readonly injector = inject(Injector);
  private pdfService: PdfGeneratorService | null = null;
  private readonly documents = inject(DocumentService);
  private readonly ui = inject(UiService);
  private readonly i18n = inject(I18nService);

  readonly preview = signal<PdfPreviewState | null>(null);
  readonly busy = signal(false);

  async previewDocument(doc: AppDocument): Promise<void> {
    const blob = await this.build(doc);
    if (!blob) return;
    this.closePreview();
    this.preview.set({
      url: URL.createObjectURL(blob),
      blob,
      fileName: pdfFileName(doc),
      title: doc.number,
    });
  }

  async downloadDocument(doc: AppDocument, format: ExportFormat = 'pdf'): Promise<boolean> {
    const pdf = await this.build(doc);
    if (!pdf) return false;
    const blob = format === 'png' ? await this.toPng(pdf) : pdf;
    if (!blob) return false;
    saveBlob(blob, fileName(doc, format));
    this.ui.success(this.i18n.t('تم تحميل ملف {f} للمستند {n}', { f: format.toUpperCase(), n: doc.number }));
    return true;
  }

  async downloadById(type: DocumentType, id: string, format: ExportFormat = 'pdf'): Promise<void> {
    const doc = await this.documents.get(type, id);
    if (!doc) {
      this.ui.error(this.i18n.t('المستند غير موجود. ربما تم حذفه.'));
      return;
    }
    await this.downloadDocument(doc, format);
  }

  async downloadPreview(format: ExportFormat = 'pdf'): Promise<void> {
    const p = this.preview();
    if (!p) return;
    const blob = format === 'png' ? await this.toPng(p.blob) : p.blob;
    if (!blob) return;
    saveBlob(blob, p.fileName.replace(/\.pdf$/, '.' + format));
    this.ui.success(this.i18n.t('تم تحميل ملف {f}', { f: format.toUpperCase() }));
  }

  /** Renders the PDF pages to one PNG image (pdf.js, loaded on demand). */
  private async toPng(pdf: Blob): Promise<Blob | null> {
    this.busy.set(true);
    try {
      const { pdfToPng } = await import('../../shared/utilities/pdf-to-png');
      return await pdfToPng(pdf);
    } catch (err) {
      console.error(err);
      this.ui.error(this.i18n.t('تعذر تحويل الفاتورة لصورة PNG. جرّب تحميلها PDF.'));
      return null;
    } finally {
      this.busy.set(false);
    }
  }

  closePreview(): void {
    const p = this.preview();
    if (p) URL.revokeObjectURL(p.url);
    this.preview.set(null);
  }

  /** jsPDF is loaded on demand to keep the first load small (it is still cached for offline use). */
  private async generator(): Promise<PdfGeneratorService> {
    if (!this.pdfService) {
      const { PdfGeneratorService } = await import('./pdf-generator.service');
      this.pdfService = this.injector.get(PdfGeneratorService);
    }
    return this.pdfService;
  }

  private async build(doc: AppDocument): Promise<Blob | null> {
    this.busy.set(true);
    try {
      return await (await this.generator()).generate(doc);
    } catch (err) {
      console.error(err);
      this.ui.error(
        errorMessage(err, this.i18n.t('تعذر إنشاء ملف PDF. تأكد أن التطبيق فُتح مرة واحدة على الأقل وهو متصل بالإنترنت ليتم حفظ الخطوط.')),
      );
      return null;
    } finally {
      this.busy.set(false);
    }
  }
}

export function fileName(doc: AppDocument, format: ExportFormat): string {
  const customer = doc.customer.name ? ` - ${doc.customer.name}` : '';
  return `${safeFileName(`${doc.number}${customer}`)}.${format}`;
}

export function pdfFileName(doc: AppDocument): string {
  return fileName(doc, 'pdf');
}
