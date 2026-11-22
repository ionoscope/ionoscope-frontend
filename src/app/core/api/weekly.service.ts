import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { WeeklyForecast } from './api.models';

@Injectable({ providedIn: 'root' })
export class WeeklyService {
  private readonly http = inject(HttpClient);
  async load(station: string): Promise<WeeklyForecast> {
    const result = await firstValueFrom(
      this.http.get<WeeklyForecast>(
        `${environment.apiUrl}/forecast/weekly/${encodeURIComponent(station)}`,
      ),
    );
    if (
      result.station !== station ||
      !Array.isArray(result.points) ||
      !Array.isArray(result.metrics)
    )
      throw new Error('Invalid weekly forecast');
    return result;
  }
}
