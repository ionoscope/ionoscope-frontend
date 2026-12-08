import { Dialog } from '@angular/cdk/dialog';
import { DestroyRef, Injector, runInInjectionContext, signal } from '@angular/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Role } from '../../core/api/api.models';
import { PreferencesService } from '../../core/api/preferences.service';
import { MOCK_STATIONS } from '../../mocks/fixtures';
import { CatalogStore } from '../../state/catalog.store';
import { emptyTaskProfile, TaskProfile } from '../../state/task-context.store';
import { RoleProfileComponent } from './role-profile.component';
import { PointPickerComponent } from './point-picker.component';

const place = { id: 'home', name: 'Моё место', latitude: 0, longitude: 37.6, note: null };
const station = MOCK_STATIONS[0];
if (!station) throw Error('Expected a station fixture');

describe('role profile editor', () => {
  const createPlace = vi.fn(async () => place);

  beforeEach(() => createPlace.mockClear());

  function editor(
    initial: TaskProfile = emptyTaskProfile(),
    role: Role = 'hf_operator',
  ): RoleProfileComponent {
    const injector = Injector.create({
      providers: [
        {
          provide: PreferencesService,
          useValue: { createPlace, places: async () => [], presets: async () => [] },
        },
        { provide: CatalogStore, useValue: {} },
        { provide: Dialog, useValue: {} },
      ],
    });
    const component = runInInjectionContext(injector, () => new RoleProfileComponent());
    Object.assign(component, { role: signal(role), initial: signal(initial) });
    component.ngOnChanges();
    return component;
  }

  function pick(component: RoleProfileComponent, target: 'main' | 'receiver', id: string): void {
    const injector = Injector.create({
      providers: [{ provide: DestroyRef, useValue: { onDestroy: () => () => undefined } }],
    });
    const picker = runInInjectionContext(injector, () => new PointPickerComponent());
    Object.assign(picker, { places: signal([place]), stations: signal(MOCK_STATIONS) });
    picker.pick.subscribe((point) => component.pickPoint(target, point));
    const select = document.createElement('select');
    select.add(new Option('', ''));
    select.add(new Option(id, id));
    select.value = id;
    picker.choose(select);
  }

  it('fills the main coordinates and name from a saved place', () => {
    const component = editor();
    pick(component, 'main', 'place:' + place.id);
    expect(component.readProfile()).toMatchObject({
      location: place.name,
      latitude: place.latitude,
      longitude: place.longitude,
    });
  });

  it('fills the main coordinates and name from a station', () => {
    const component = editor();
    pick(component, 'main', 'station:' + station.code);
    expect(component.readProfile()).toMatchObject({
      location: station.name,
      latitude: station.lat,
      longitude: station.lon,
    });
  });

  it('fills the HF receiver coordinates without modifying the main point', () => {
    const initial = { ...emptyTaskProfile(), location: place.name, latitude: 0, longitude: 37.6 };
    const component = editor(initial);
    pick(component, 'receiver', 'station:' + station.code);
    expect(component.readProfile()).toEqual({
      ...initial,
      rx_latitude: station.lat,
      rx_longitude: station.lon,
    });
  });

  it('does not fill the form from an inactive station', () => {
    const inactive = MOCK_STATIONS.find((item) => !item.active);
    if (!inactive) throw Error('Expected an inactive station fixture');
    const component = editor();
    pick(component, 'main', 'station:' + inactive.code);
    expect(component.readProfile()).toEqual(emptyTaskProfile());
  });

  it('marks the channels field when a range is typed instead of channels', () => {
    const component = editor();
    component.channels = `${Math.ceil(Math.random() * 5) + 1}-${Math.ceil(Math.random() * 9) + 10}`;
    component.readProfile();
    expect(component.channelsError(), 'a channel range was not flagged on the channels field').toBe(
      true,
    );
  });

  it('does not blame the channels field when only coordinates are incomplete', () => {
    const component = editor({ ...emptyTaskProfile(), latitude: Math.random() * 80 });
    component.channels = '3.5; 7.1';
    component.readProfile();
    expect(component.channelsError(), 'valid channels were flagged as invalid').toBe(false);
  });

  it('explains the allowed range under an out-of-range receiver bandwidth', () => {
    const component = editor({
      ...emptyTaskProfile(),
      bandwidth_hz: 1_000_001 + Math.floor(Math.random() * 9_000_000),
    });
    component.readProfile();
    expect(
      component.fieldErrors()['bandwidth_hz'],
      'an out-of-range bandwidth did not explain its allowed range',
    ).toMatch(/^Допустимо от 1 до 1\s000\s000$/);
  });

  it('asks for the missing receiver longitude when only the latitude is set', () => {
    const component = editor({ ...emptyTaskProfile(), rx_latitude: Math.random() * 80 });
    component.readProfile();
    expect(
      component.fieldErrors()['rx_longitude'],
      'a lone receiver latitude did not flag the missing longitude',
    ).toBe('Укажите обе координаты точки');
  });

  it('does not flag any field in a valid profile', () => {
    const component = editor({
      ...emptyTaskProfile(),
      bandwidth_hz: 1 + Math.floor(Math.random() * 999_999),
      latitude: Math.random() * 80,
      longitude: Math.random() * 170,
    });
    component.readProfile();
    expect(component.fieldErrors(), 'a valid profile was flagged as invalid').toEqual({});
  });

  it('names the wrong fields in the error summary', () => {
    const component = editor({ ...emptyTaskProfile(), power_w: -1 - Math.random() * 100 });
    component.readProfile();
    expect(component.invalidLabels(), 'the summary did not name the wrong field').toEqual([
      'Мощность передатчика, Вт',
    ]);
  });

  it('replaces every profile field when applying a preset', () => {
    const component = editor({ ...emptyTaskProfile(), power_w: 500, route: 'Старый маршрут' });
    const profile: TaskProfile = {
      ...emptyTaskProfile(),
      location: 'Передатчик',
      latitude: 51,
      longitude: -4,
      rx_latitude: 0,
      rx_longitude: 20,
      communication_mode: 'long_distance',
      allowed_channels_mhz: [3.5, 7.1],
      session_time: '2026-12-07T11:05:43.250Z',
      tx_gain_dbi: 0,
      rx_gain_dbi: 2,
      tx_antenna: 'isotropic',
      rx_antenna: 'isotropic',
      modulation: 'DIGITAL',
      noise_environment: 'RURAL',
      bandwidth_hz: 2400,
      required_snr_db: 2,
      smoothed_ssn: 80,
      required_reliability_percent: 90,
      required_sir_db: 12,
      digital_amplitude_ratio_db: 5,
      digital_time_window_ms: 10,
      digital_frequency_window_hz: 100,
      digital_required_time_spread_ms: 20,
      digital_required_frequency_spread_hz: 150,
    };
    component.applyPreset({ id: 'preset', name: 'Сеанс', role: 'hf_operator', profile });
    expect(component.readProfile()).toEqual(profile);
  });

  it.each([
    [
      'geodesist',
      {
        gnss_mode: 'RTK',
        solution: 'FIX',
        base_length_km: 6,
        required_accuracy_m: 0.05,
        receiver_frequencies: 2,
        satellites: 12,
      },
    ],
    [
      'drone_pilot',
      {
        gnss_mode: 'standalone',
        solution: 'unknown',
        base_length_km: 0,
        required_accuracy_m: 2.5,
        receiver_frequencies: 1,
        satellites: 18,
      },
    ],
    ['aviation_emergency', { route: 'Пулково — Хельсинки' }],
  ] satisfies [Role, Partial<TaskProfile>][])(
    'restores the full %s preset and clears absent values',
    (role, fields) => {
      const component = editor(
        { ...emptyTaskProfile(), location: 'Старое место', tx_gain_dbi: 5 },
        role,
      );
      const profile = { ...fields, location: 'Новое место', latitude: 0, longitude: 10 };
      component.applyPreset({ id: 'preset', name: 'Задача', role, profile });
      expect(component.readProfile()).toEqual({ ...emptyTaskProfile(), ...profile });
    },
  );

  it('saves manually filled coordinates as a new named place', async () => {
    const component = editor();
    component.draft.latitude = place.latitude;
    component.draft.longitude = place.longitude;
    await component.savePlace('main', place.name);
    expect(createPlace).toHaveBeenCalledExactlyOnceWith({
      name: place.name,
      latitude: place.latitude,
      longitude: place.longitude,
      note: null,
    });
    expect(component.places()).toEqual([place]);
  });
});
