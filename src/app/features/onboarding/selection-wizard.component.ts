import { CdkScrollable } from '@angular/cdk/scrolling';
import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Role, Selection, StationInfo } from '../../core/api/api.models';
import { ROLES } from '../../core/config/roles';
import { CatalogStore } from '../../state/catalog.store';
import { IconComponent } from '../../shared/ui/icon.component';
import { RoleProfileComponent } from './role-profile.component';
import { TaskContextStore, TaskProfile } from '../../state/task-context.store';
import { SessionService } from '../../core/auth/session.service';
import { appError } from '../../core/api/errors';

@Component({
  selector: 'app-selection-wizard',
  imports: [IconComponent, CdkScrollable, DatePipe, RoleProfileComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './selection-wizard.component.html',
})
export class SelectionWizardComponent {
  readonly initial = input<Selection | null>(null);
  readonly startStep = input(0);
  readonly editing = input(false);
  readonly singleField = input(false);
  readonly complete = output<Selection>();
  readonly cancelled = output<void>();
  readonly catalog = inject(CatalogStore);
  readonly roles = ROLES;
  readonly step = signal(0);
  readonly role = signal<Role | null>(null);
  readonly stations = signal<string[]>([]);
  readonly parameter = signal('foF2');
  readonly search = signal('');
  readonly tasks = inject(TaskContextStore);
  private readonly session = inject(SessionService);
  readonly savingDefaults = signal(false);
  readonly defaultsError = signal('');
  readonly defaultsSaved = signal(false);
  readonly drafts: Partial<Record<Role, TaskProfile>> = {};
  private readonly editor = viewChild(RoleProfileComponent);
  private readonly initialization = effect(() => {
    const initial = this.initial();
    const defaults = untracked(this.session.defaults);
    this.step.set(this.startStep());
    this.role.set(initial?.role ?? defaults?.role ?? null);
    this.stations.set([...new Set(initial?.stations ?? defaults?.stations ?? [])].slice(0, 5));
    this.parameter.set(initial?.parameter ?? 'foF2');
  });
  private readonly loading = this.catalog.load();
  private readonly removeInactiveStations = effect(() => {
    if (this.catalog.loading() || this.catalog.error()) return;
    const available = this.catalog.stations();
    const current = this.stations();
    const active = current.filter((code) => available.some((station) => station.code === code));
    if (active.length !== current.length) this.stations.set(active);
  });
  constructor() {
    const refresh = setInterval(() => void this.catalog.load(), 30_000);
    inject(DestroyRef).onDestroy(() => clearInterval(refresh));
  }
  readonly filteredStations = computed(() => {
    const query = this.search().trim().toLocaleLowerCase('ru');
    return this.catalog
      .stations()
      .filter((s) => `${s.code} ${s.name}`.toLocaleLowerCase('ru').includes(query));
  });
  readonly validStations = computed(
    () =>
      this.stations().length >= 1 &&
      this.stations().length <= 5 &&
      this.stations().every((code) => this.catalog.stations().some((s) => s.code === code)),
  );
  readonly validParameter = computed(() =>
    this.catalog.parameters().some((p) => p.id === this.parameter() && p.available),
  );
  readonly canContinue = computed(() =>
    this.step() === 0
      ? this.role() !== null
      : this.step() === 1
        ? this.validStations()
        : this.singleField()
          ? this.validParameter()
          : this.role() !== null && this.validStations() && this.validParameter(),
  );
  toggle(station: StationInfo): void {
    this.defaultsSaved.set(false);
    this.stations.update((list) =>
      list.includes(station.code)
        ? list.filter((code) => code !== station.code)
        : list.length < 5
          ? [...list, station.code]
          : list,
    );
  }
  async saveDefaults(): Promise<void> {
    const role = this.role();
    if (this.savingDefaults() || !role || !this.validStations()) return;
    this.savingDefaults.set(true);
    this.defaultsError.set('');
    this.defaultsSaved.set(false);
    try {
      await this.session.saveDefaults({ role, stations: this.stations() });
      this.defaultsSaved.set(true);
    } catch (error: unknown) {
      this.defaultsError.set(appError(error).message);
    } finally {
      this.savingDefaults.set(false);
    }
  }
  next(): void {
    if (!this.canContinue()) return;
    const role = this.role();
    if (this.step() === 0 && role) {
      const profile = this.editor()?.readProfile();
      if (!profile) return this.editor()?.reveal();
      this.drafts[role] = profile;
    }
    if (this.singleField()) {
      const initial = this.initial();
      if (!initial) return;
      if (this.step() === 0) {
        if (role) this.finish({ ...initial, role });
      } else if (this.step() === 1)
        this.complete.emit({ ...initial, stations: [...this.stations()] });
      else this.complete.emit({ ...initial, parameter: this.parameter() });
      return;
    }
    if (this.step() < 2) this.step.update((step) => step + 1);
    else {
      if (role) this.finish({ role, stations: this.stations(), parameter: this.parameter() });
    }
  }
  private finish(selection: Selection): void {
    const profile = this.drafts[selection.role];
    if (profile) this.tasks.save(selection.role, profile);
    this.complete.emit(selection);
  }
  chooseRole(role: Role): void {
    this.role.set(role);
    requestAnimationFrame(() =>
      document.getElementById('profile-heading')?.scrollIntoView({
        block: 'start',
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      }),
    );
  }
  roleKey(event: KeyboardEvent): void {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const focused = event.currentTarget instanceof HTMLElement ? event.currentTarget.id : '';
    const current = this.roles.findIndex((r) => `role-${r.id}` === focused);
    const delta = ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 1;
    const role = this.roles[(current + delta + this.roles.length) % this.roles.length];
    if (role) {
      this.chooseRole(role.id);
      document.getElementById(`role-${role.id}`)?.focus();
    }
  }
}
