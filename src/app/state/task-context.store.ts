import { Injectable, signal } from '@angular/core';
import { Role } from '../core/api/api.models';
import { ROLES } from '../core/config/roles';
import { SESSION_STORAGE } from './storage';

export interface TaskProfile {
  latitude: number | null;
  longitude: number | null;
  rx_latitude: number | null;
  rx_longitude: number | null;
  power_w: number | null;
  tx_gain_dbi: number | null;
  rx_gain_dbi: number | null;
  bandwidth_hz: number | null;
  required_snr_db: number | null;
  smoothed_ssn: number | null;
  required_reliability_percent: number | null;
  required_sir_db: number | null;
  digital_amplitude_ratio_db: number | null;
  digital_time_window_ms: number | null;
  digital_frequency_window_hz: number | null;
  digital_required_time_spread_ms: number | null;
  digital_required_frequency_spread_hz: number | null;
  tx_antenna: 'isotropic' | null;
  rx_antenna: 'isotropic' | null;
  modulation: 'ANALOG' | 'DIGITAL' | null;
  noise_environment: 'CITY' | 'RESIDENTIAL' | 'RURAL' | 'QUIETRURAL' | 'QUIET' | 'NOISY' | null;
  location: string | null;
  route: string | null;
  session_time: string | null;
  communication_mode: 'nvis' | 'long_distance' | null;
  allowed_channels_mhz: number[];
  gnss_mode: 'RTK' | 'PPP' | 'static' | 'standalone' | null;
  base_length_km: number | null;
  required_accuracy_m: number | null;
  receiver_frequencies: number | null;
  satellites: number | null;
  solution: 'FIX' | 'FLOAT' | 'NO_FIX' | 'unknown' | null;
}
export function emptyTaskProfile(): TaskProfile {
  return {
    latitude: null,
    longitude: null,
    rx_latitude: null,
    rx_longitude: null,
    power_w: null,
    tx_gain_dbi: null,
    rx_gain_dbi: null,
    bandwidth_hz: null,
    required_snr_db: null,
    smoothed_ssn: null,
    required_reliability_percent: null,
    required_sir_db: null,
    digital_amplitude_ratio_db: null,
    digital_time_window_ms: null,
    digital_frequency_window_hz: null,
    digital_required_time_spread_ms: null,
    digital_required_frequency_spread_hz: null,
    tx_antenna: null,
    rx_antenna: null,
    modulation: null,
    noise_environment: null,
    location: null,
    route: null,
    session_time: null,
    communication_mode: null,
    allowed_channels_mhz: [],
    gnss_mode: null,
    base_length_km: null,
    required_accuracy_m: null,
    receiver_frequencies: null,
    satellites: null,
    solution: null,
  };
}
type Profiles = Partial<Record<Role, TaskProfile>>;
const sessionKey = 'ionoscope.task-profiles.v1';

function restoreProfiles(key: string): Profiles {
  const profiles: Profiles = {};
  try {
    const stored = JSON.parse(SESSION_STORAGE.getItem(key) ?? '{}');
    for (const { id } of ROLES) {
      const saved = stored?.[id];
      if (
        !saved ||
        !Array.isArray(saved.allowed_channels_mhz) ||
        !saved.allowed_channels_mhz.every(Number.isFinite)
      )
        continue;
      if (saved.session_time != null && !Number.isFinite(Date.parse(saved.session_time))) continue;
      const profile = emptyTaskProfile();
      // Only restore fields supported by this version of the profile.
      for (const key of Object.keys(profile) as (keyof TaskProfile)[]) {
        if (Object.hasOwn(saved, key)) Object.assign(profile, { [key]: saved[key] });
      }
      profiles[id] = profile;
    }
  } catch {
    // Storage can be unavailable in a restricted browser.
  }
  return profiles;
}

@Injectable({ providedIn: 'root' })
export class TaskContextStore {
  private key: string | null = null;
  readonly profiles = signal<Profiles>({});

  useAccount(email: string): void {
    const key = sessionKey + ':' + email;
    if (this.key === key) return;
    this.key = key;
    const legacy = restoreProfiles(sessionKey);
    this.profiles.set({ ...legacy, ...restoreProfiles(key) });
    if (Object.keys(legacy).length) {
      try {
        SESSION_STORAGE.setItem(key, JSON.stringify(this.profiles()));
        SESSION_STORAGE.removeItem(sessionKey);
      } catch {
        return;
      }
    }
  }

  save(role: Role, profile: TaskProfile): void {
    this.profiles.update((current) => ({ ...current, [role]: structuredClone(profile) }));
    try {
      if (this.key) SESSION_STORAGE.setItem(this.key, JSON.stringify(this.profiles()));
    } catch {
      // The in-memory profile remains available to all cards.
    }
  }

  clear(): void {
    this.profiles.set({});
    const key = this.key;
    this.key = null;
    try {
      if (key) SESSION_STORAGE.removeItem(key);
    } catch {
      return;
    }
  }
}
