import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ObservedPoint } from './api.models';
import { record, timestamp } from './guards';

export interface ObservationHistory {
  station: string;
  observed: (ObservedPoint & { observation_timestamp?: string | null })[];
}

@Injectable({ providedIn: 'root' })
export class ObservationsService {
  private readonly http = inject(HttpClient);
  async load(station: string): Promise<ObservationHistory> {
    const data = await firstValueFrom(
      this.http.get<unknown>(`${environment.apiUrl}/observations/${encodeURIComponent(station)}`),
    );
    if (
      !record(data) ||
      data['station'] !== station ||
      !Array.isArray(data['observed']) ||
      !data['observed'].every(
        (p: unknown) =>
          record(p) &&
          timestamp(p['t']) &&
          (p['value'] === null || (typeof p['value'] === 'number' && Number.isFinite(p['value']))),
      )
    ) {
      throw new Error('Invalid observation history');
    }
    return data as unknown as ObservationHistory;
  }
}
