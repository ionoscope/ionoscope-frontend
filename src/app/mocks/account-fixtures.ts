import { PreferencesDefaults, Preset, SavedPlace } from '../core/api/preferences.service';
import { emptyTaskProfile } from '../state/task-context.store';

export const MOCK_ACCOUNT = { email: 'demo@example.test', password: 'ionoscope-demo' };
export const MOCK_INVITE = { token: 'demo', email: 'invite@example.test' };
const demoPlace: SavedPlace = {
  id: 'demo-place',
  name: 'Полевой лагерь',
  latitude: 59.94,
  longitude: 30.31,
  note: null,
};
export const MOCK_PLACES = [demoPlace];
export const MOCK_PRESETS: Preset[] = [
  {
    id: 'demo-preset',
    name: 'Полевая съёмка',
    role: 'geodesist',
    profile: {
      ...emptyTaskProfile(),
      location: demoPlace.name,
      latitude: demoPlace.latitude,
      longitude: demoPlace.longitude,
      gnss_mode: 'RTK',
      base_length_km: 5,
      required_accuracy_m: 0.05,
      receiver_frequencies: 2,
      satellites: 12,
      solution: 'FIX',
    },
  },
];
export const MOCK_DEFAULTS: PreferencesDefaults = { role: 'geodesist', stations: ['TR169'] };
