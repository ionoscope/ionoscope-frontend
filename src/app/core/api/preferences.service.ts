import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';
import { TaskProfile } from '../../state/task-context.store';
import { Role } from './api.models';

export interface SavedPlace {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  note: string | null;
}

export interface Preset {
  id: string;
  name: string;
  role: Role;
  profile: Partial<TaskProfile>;
}

export interface PreferencesDefaults {
  role: Role | null;
  stations: string[];
}

export type LlmProvider = 'deepseek' | 'polza';

export interface LlmKeyStatus {
  available: boolean;
  configured: boolean;
  provider: LlmProvider | null;
  last4: string | null;
  readable: boolean;
}

export const EMPTY_LLM_KEY_STATUS: LlmKeyStatus = {
  available: true,
  configured: false,
  provider: null,
  last4: null,
  readable: true,
};
export const LLM_KEY_PATTERN = /^[!-~]{20,512}$/;

@Injectable({ providedIn: 'root' })
export class PreferencesService {
  private readonly http = inject(HttpClient);
  private readonly url = environment.apiUrl + '/me';

  llmKey(): Promise<LlmKeyStatus> {
    return firstValueFrom(this.http.get<LlmKeyStatus>(this.url + '/llm-key'));
  }

  saveLlmKey(provider: LlmProvider, apiKey: string): Promise<LlmKeyStatus> {
    return firstValueFrom(
      this.http.put<LlmKeyStatus>(this.url + '/llm-key', { provider, api_key: apiKey }),
    );
  }

  deleteLlmKey(): Promise<void> {
    return firstValueFrom(this.http.delete<void>(this.url + '/llm-key'));
  }

  places(): Promise<SavedPlace[]> {
    return firstValueFrom(this.http.get<SavedPlace[]>(this.url + '/places'));
  }

  createPlace(place: Omit<SavedPlace, 'id'>): Promise<SavedPlace> {
    return firstValueFrom(this.http.post<SavedPlace>(this.url + '/places', place));
  }

  presets(): Promise<Preset[]> {
    return firstValueFrom(this.http.get<Preset[]>(this.url + '/presets'));
  }

  createPreset(preset: Omit<Preset, 'id'>): Promise<Preset> {
    return firstValueFrom(this.http.post<Preset>(this.url + '/presets', preset));
  }

  renamePreset({ id, role, profile }: Preset, name: string): Promise<Preset> {
    return firstValueFrom(
      this.http.put<Preset>(this.url + '/presets/' + encodeURIComponent(id), {
        name,
        role,
        profile,
      }),
    );
  }

  deletePreset(id: string): Promise<void> {
    return firstValueFrom(this.http.delete<void>(this.url + '/presets/' + encodeURIComponent(id)));
  }

  defaults(context: HttpContext): Promise<PreferencesDefaults> {
    return firstValueFrom(
      this.http.get<PreferencesDefaults>(this.url + '/defaults', { context }).pipe(timeout(12_000)),
    );
  }

  saveDefaults(defaults: PreferencesDefaults): Promise<PreferencesDefaults> {
    return firstValueFrom(this.http.put<PreferencesDefaults>(this.url + '/defaults', defaults));
  }
}
