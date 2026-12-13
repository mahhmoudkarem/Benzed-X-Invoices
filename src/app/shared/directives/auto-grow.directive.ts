import { AfterViewInit, Directive, ElementRef, inject } from '@angular/core';

/** Grows a textarea with its content so long Arabic descriptions stay readable. */
@Directive({
  selector: 'textarea[appAutoGrow]',
  host: { '(input)': 'resize()', rows: '1' },
})
export class AutoGrowDirective implements AfterViewInit {
  private readonly el = inject<ElementRef<HTMLTextAreaElement>>(ElementRef);

  ngAfterViewInit(): void {
    queueMicrotask(() => this.resize());
  }

  resize(): void {
    const t = this.el.nativeElement;
    t.style.height = 'auto';
    t.style.height = `${t.scrollHeight + 2}px`;
  }
}
