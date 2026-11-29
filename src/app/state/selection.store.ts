import { inject, Injectable, signal } from '@angular/core';
import { Selection } from '../core/api/api.models';
import { isSelection } from '../core/api/guards';
import { readJson, STORAGE } from './storage';
import { environment } from '../../environments/environment';
const KEY = 'ionoscope.selection.v1';
@Injectable({ providedIn: 'root' })
export class SelectionStore {
  private readonly storage = inject(STORAGE);
  private readonly initial = readJson(this.storage, KEY);
  private readonly restored = isSelection(this.initial)
    ? {
        ...this.initial,
        stations: this.initial.stations.filter(
          (code) => environment.useMocks || !/^MOCK\d+$/i.test(code),
        ),
      }
    : null;
  readonly value = signal<Selection | null>(this.restored?.stations.length ? this.restored : null);
  readonly storageWarning = signal(false);
  save(value: Selection): void {
    if (!isSelection(value)) return;
    this.value.set(structuredClone(value));
    try {
      this.storage.setItem(KEY, JSON.stringify(value));
      this.storageWarning.set(false);
    } catch {
      this.storageWarning.set(true);
    }
  }
}
