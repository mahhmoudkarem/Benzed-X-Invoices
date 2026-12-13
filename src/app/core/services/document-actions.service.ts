import { Injectable, Injector, inject, signal } from '@angular/core';
import { AppDocument, DocumentType } from '../models/document.models';
import { DocumentService } from './document.service';
import type { PdfGeneratorService } from './pdf-generator.service';
import { UiService, errorMessage } from './ui.service';
import { safeFileName, saveBlob } from '../../shared/utilities/file.utils';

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

  async downloadDocument(doc: AppDocument): Promise<boolean> {
    const blob = await this.build(doc);
    if (!blob) return false;
    saveBlob(blob, pdfFileName(doc));
    this.ui.success(`تم تحميل ملف PDF للمستند ${doc.number}`);
    return true;
  }

  async downloadById(type: DocumentType, id: string): Promise<void> {
    const doc = await this.documents.get(type, id);
    if (!doc) {
      this.ui.error('المستند غير موجود. ربما تم حذفه.');
      return;
    }
    await this.downloadDocument(doc);
  }

  downloadPreview(): void {
    const p = this.preview();
    if (!p) return;
    saveBlob(p.blob, p.fileName);
    this.ui.success('تم تحميل ملف PDF');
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
        errorMessage(err, 'تعذر إنشاء ملف PDF. تأكد أن التطبيق فُتح مرة واحدة على الأقل وهو متصل بالإنترنت ليتم حفظ الخطوط.'),
      );
      return null;
    } finally {
      this.busy.set(false);
    }
  }
}

export function pdfFileName(doc: AppDocument): string {
  const customer = doc.customer.name ? ` - ${doc.customer.name}` : '';
  return `${safeFileName(`${doc.number}${customer}`)}.pdf`;
}
