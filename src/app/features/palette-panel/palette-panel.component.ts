import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ToolStore } from '../../core/state/tool.store';
import { IconComponent } from '../../shared/icon.component';

@Component({
  selector: 'app-palette-panel',
  standalone: true,
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="panel">
      <section class="section">
        <header class="sec-head">
          <span>Color Activo</span>
        </header>
        <div class="active-row">
          <input
            type="color"
            class="color-picker"
            [value]="tools.activeColor()"
            (input)="onColorInput($event)"
            aria-label="Selector de color"
          />
          <input
            type="text"
            class="hex-input mono"
            [value]="tools.activeColor()"
            (change)="onHexChange($event)"
            aria-label="Código hexadecimal"
          />
          <button
            type="button"
            class="btn-sm"
            title="Añadir color a la paleta"
            (click)="tools.addColorToPalette(tools.activeColor())"
          >
            <app-icon name="plus" [size]="14" />
          </button>
        </div>
      </section>

      <section class="section">
        <header class="sec-head">
          <span>Palette Shading</span>
          <span class="hint">hue-shift</span>
        </header>
        <div class="ramp-row">
          @for (c of tools.shadingRamp().shadows; track $index) {
            <button
              type="button"
              class="swatch ramp-swatch"
              [style.background]="c"
              [title]="'Sombra ' + c"
              (click)="tools.setColor(c)"
            ></button>
          }
          <button
            type="button"
            class="swatch ramp-swatch base"
            [style.background]="tools.shadingRamp().base"
            [title]="'Base ' + tools.shadingRamp().base"
          ></button>
          @for (c of tools.shadingRamp().highlights; track $index) {
            <button
              type="button"
              class="swatch ramp-swatch"
              [style.background]="c"
              [title]="'Luz ' + c"
              (click)="tools.setColor(c)"
            ></button>
          }
        </div>
      </section>

      <section class="section">
        <header class="sec-head">
          <span>Paleta ({{ tools.palette().length }})</span>
          <span class="hint">Clic der = quitar</span>
        </header>
        <div class="swatch-grid">
          @for (c of tools.palette(); track c) {
            <button
              type="button"
              class="swatch"
              [class.selected]="tools.activeColor() === c"
              [style.background]="c"
              [title]="c"
              (click)="tools.setColor(c)"
              (contextmenu)="onRemoveColor($event, c)"
            ></button>
          }
        </div>
      </section>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }

    .panel {
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding: 10px;
    }

    .section {
      background: var(--bg-surface);
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-md);
      padding: 9px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .sec-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--text-secondary);
    }

    .hint {
      font-size: 10px;
      text-transform: none;
      letter-spacing: 0;
      color: var(--text-muted);
      font-weight: 400;
    }

    .active-row {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .color-picker {
      width: 34px;
      height: 28px;
      padding: 0;
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-sm);
      background: transparent;
      cursor: pointer;
    }

    .hex-input {
      flex: 1;
      height: 28px;
      padding: 0 8px;
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-sm);
      background: var(--bg-input);
      font-size: 12px;
    }

    .btn-sm {
      width: 28px;
      height: 28px;
      padding: 0;
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-sm);
      background: var(--bg-panel);
      color: var(--text-primary);
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .btn-sm:hover {
      background: var(--accent-dim);
      border-color: var(--accent-border);
      color: var(--accent-hover);
    }

    .ramp-row {
      display: grid;
      grid-template-columns: repeat(7, 1fr);
      gap: 4px;
    }

    .swatch-grid {
      display: grid;
      grid-template-columns: repeat(6, 1fr);
      gap: 5px;
    }

    .swatch {
      aspect-ratio: 1;
      border: 1px solid rgba(255, 255, 255, 0.14);
      border-radius: var(--radius-sm);
      padding: 0;
    }

    .swatch.selected {
      outline: 2px solid var(--accent);
      outline-offset: 1px;
    }

    .ramp-swatch.base {
      outline: 2px solid #e6edf3;
      outline-offset: 1px;
    }
  `,
})
export class PalettePanelComponent {
  readonly tools = inject(ToolStore);

  onColorInput(ev: Event): void {
    const val = (ev.target as HTMLInputElement).value;
    if (/^#[0-9a-fA-F]{6}$/.test(val)) this.tools.setColor(val);
  }

  onHexChange(ev: Event): void {
    const val = (ev.target as HTMLInputElement).value.trim();
    if (/^#?[0-9a-fA-F]{3,6}$/.test(val)) {
      this.tools.setColor(val.startsWith('#') ? val : `#${val}`);
    }
  }

  onRemoveColor(ev: MouseEvent, hex: string): void {
    ev.preventDefault();
    this.tools.removeColorFromPalette(hex);
  }
}
