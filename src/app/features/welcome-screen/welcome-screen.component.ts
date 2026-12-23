import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ProjectStore } from '../../core/state/project.store';
import { UiLayoutStore } from '../../core/state/ui-layout.store';
import { IconComponent } from '../../shared/icon.component';

@Component({
  selector: 'app-welcome-screen',
  standalone: true,
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="welcome-host studio-scroll">
      <div class="welcome-container">
        <header class="welcome-header">
          <img
            src="icon.svg"
            class="welcome-logo"
            width="48"
            height="48"
            alt=""
            aria-hidden="true"
          />
          <div class="welcome-heading">
            <h1 class="welcome-title">Lozet</h1>
            <p class="welcome-subtitle">
              Editor de tilesets, tilemaps y niveles pixel-perfect · KeoH Game Suite
            </p>
          </div>
        </header>

        <div class="welcome-grid">
          <section class="welcome-col">
            <h2 class="section-heading">Comenzar</h2>
            <ul class="action-list">
              <li>
                <button
                  type="button"
                  class="start-action primary"
                  (click)="layout.openModal('newProject')"
                >
                  <app-icon name="plus" [size]="17" class="action-icon amber" />
                  <span>Nuevo nivel…</span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  class="start-action"
                  (click)="project.openProject()"
                >
                  <app-icon name="tile" [size]="17" class="action-icon teal" />
                  <span>Abrir proyecto (.tmap)…</span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  class="start-action"
                  (click)="layout.openModal('import')"
                >
                  <app-icon name="import" [size]="17" class="action-icon" />
                  <span>Importar PNG / Deduplicar…</span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  class="start-action subtle"
                  (click)="project.loadDemoProject()"
                >
                  <app-icon name="layers" [size]="16" class="action-icon" />
                  <span>Abrir nivel de ejemplo</span>
                </button>
              </li>
            </ul>
          </section>

          <section class="welcome-col">
            <h2 class="section-heading">Recientes</h2>
            @if (project.recentProjects().length === 0) {
              <div class="empty-recents">
                <app-icon name="tile" [size]="24" class="empty-icon" />
                <p>Tus proyectos <code>.tmap</code> recientes aparecerán aquí.</p>
              </div>
            } @else {
              <ul class="recent-list">
                @for (item of project.recentProjects(); track item.path) {
                  <li class="recent-row">
                    <button
                      type="button"
                      class="recent-open"
                      (click)="project.openProjectByPath(item.path)"
                    >
                      <span class="recent-name">{{ item.name }}</span>
                      <span class="recent-path mono">{{ item.path }}</span>
                    </button>
                    <button
                      type="button"
                      class="recent-remove"
                      title="Quitar de recientes"
                      aria-label="Quitar de recientes"
                      (click)="project.removeRecent(item.path)"
                    >
                      <app-icon name="close" [size]="13" />
                    </button>
                  </li>
                }
              </ul>
            }
          </section>
        </div>
      </div>
    </main>
  `,
  styles: `
    :host {
      flex: 1;
      width: 100%;
      min-width: 0;
      min-height: 0;
      display: flex;
      flex-direction: column;
    }

    .welcome-host {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 40px 28px;
      background:
        radial-gradient(640px 360px at 22% 18%, rgba(245, 158, 11, 0.1), transparent 70%),
        radial-gradient(560px 320px at 80% 78%, rgba(45, 212, 191, 0.08), transparent 70%),
        var(--bg-app);
    }

    .welcome-container {
      width: 100%;
      max-width: 820px;
      display: flex;
      flex-direction: column;
      gap: 28px;
    }

    .welcome-header {
      display: flex;
      align-items: center;
      gap: 16px;
    }

    .welcome-logo {
      border-radius: 12px;
      box-shadow: 0 8px 28px rgba(245, 158, 11, 0.22);
    }

    .welcome-title {
      margin: 0;
      font-size: 28px;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--text-primary);
    }

    .welcome-subtitle {
      margin: 2px 0 0;
      color: var(--text-secondary);
      font-size: 13.5px;
    }

    .welcome-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 36px;
      align-items: start;
    }

    @media (max-width: 720px) {
      .welcome-grid {
        grid-template-columns: 1fr;
      }
    }

    .section-heading {
      margin: 0 0 12px;
      font-size: 11.5px;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    .action-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .start-action {
      width: 100%;
      padding: 11px 14px;
      border-radius: var(--radius-md);
      border: 1px solid var(--border-subtle);
      background: var(--bg-panel);
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 13.5px;
      font-weight: 500;
      text-align: left;
      transition:
        background 120ms ease,
        border-color 120ms ease;
    }

    .start-action:hover {
      background: var(--bg-surface);
      border-color: var(--accent-border);
    }

    .start-action.subtle {
      color: var(--text-secondary);
      background: transparent;
      border-style: dashed;
    }

    .start-action.subtle:hover {
      color: var(--text-primary);
      background: var(--bg-panel);
      border-style: solid;
    }

    .action-icon {
      color: var(--text-secondary);
    }

    .action-icon.amber {
      color: var(--accent-hover);
    }

    .action-icon.teal {
      color: var(--teal);
    }

    .empty-recents {
      padding: 32px 20px;
      border-radius: var(--radius-lg);
      border: 1px dashed var(--border-strong);
      background: rgba(19, 23, 34, 0.55);
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 10px;
      color: var(--text-muted);
      font-size: 12.5px;
    }

    .empty-recents p {
      margin: 0;
      max-width: 260px;
    }

    .empty-recents code {
      color: var(--teal);
      font-family: var(--font-mono);
      font-size: 11.5px;
    }

    .recent-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .recent-row {
      display: flex;
      align-items: stretch;
      border-radius: var(--radius-md);
      border: 1px solid var(--border-subtle);
      background: var(--bg-panel);
      overflow: hidden;
    }

    .recent-row:hover {
      border-color: var(--border-strong);
      background: var(--bg-surface);
    }

    .recent-open {
      flex: 1;
      min-width: 0;
      padding: 9px 12px;
      border: 0;
      background: transparent;
      display: flex;
      flex-direction: column;
      gap: 2px;
      text-align: left;
    }

    .recent-name {
      font-size: 13px;
      font-weight: 600;
      color: var(--text-primary);
    }

    .recent-path {
      font-size: 11px;
      color: var(--text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .recent-remove {
      width: 32px;
      border: 0;
      background: transparent;
      color: var(--text-muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .recent-remove:hover {
      background: var(--danger-dim);
      color: #fca5a5;
    }
  `,
})
export class WelcomeScreenComponent {
  readonly project = inject(ProjectStore);
  readonly layout = inject(UiLayoutStore);
}
