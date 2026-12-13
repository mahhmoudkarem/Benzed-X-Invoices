import { Directive, ElementRef, HostListener, inject } from '@angular/core';
import { NgControl } from '@angular/forms';
import { sanitizeDecimalInput } from '../utilities/number.utils';

/**
 * Lets users type decimals with Arabic or Latin digits ("١٢٫٥" → "12.5")
 * and strips anything that is not a valid non-negative number.
 */
@Directive({
  selector: 'input[appDecimalInput]',
  host: { inputmode: 'decimal', autocomplete: 'off', dir: 'ltr' },
})
export class DecimalInputDirective {
  private readonly el = inject<ElementRef<HTMLInputElement>>(ElementRef);
  private readonly control = inject(NgControl, { optional: true, self: true });

  @HostListener('input')
  onInput(): void {
    const input = this.el.nativeElement;
    const clean = sanitizeDecimalInput(input.value);
    if (clean !== input.value) {
      input.value = clean;
      this.control?.control?.setValue(clean);
    }
  }

  @HostListener('focus')
  onFocus(): void {
    // Select "0" so the user can overwrite it directly.
    const input = this.el.nativeElement;
    if (input.value === '0') input.select();
  }
}
