import { Injectable, signal } from '@angular/core';
import { Selection } from '../core/api/api.models';
import { isSelection } from '../core/api/guards';
import { readJson, SESSION_STORAGE } from './storage';
import { environment } from '../../environments/environment';

@Injectable({ providedIn: 'root' })
export class SelectionStore {
  private key: string | null = null;
  readonly value = signal<Selection | null>(null);
  readonly storageWarning = signal(false);

  useAccount(email: string): void {
    const key = 'ionoscope.selection.v1:' + email;
    if (this.key === key) return;
    this.key = key;
    const saved = readJson(SESSION_STORAGE, key);
    const selection = isSelection(saved) ? saved : null;
    const stations = selection?.stations.filter(
      (code) => environment.useMocks || !/^MOCK\d+$/i.test(code),
    );
    this.value.set(selection && stations?.length ? { ...selection, stations } : null);
    this.storageWarning.set(false);
  }

  save(value: Selection): void {
    if (!isSelection(value)) return;
    this.value.set(structuredClone(value));
    try {
      if (this.key) SESSION_STORAGE.setItem(this.key, JSON.stringify(value));
      this.storageWarning.set(false);
    } catch {
      this.storageWarning.set(true);
    }
  }

  clear(): void {
    this.value.set(null);
    const key = this.key;
    this.key = null;
    try {
      if (key) SESSION_STORAGE.removeItem(key);
    } catch {
      this.storageWarning.set(true);
    }
  }
}
