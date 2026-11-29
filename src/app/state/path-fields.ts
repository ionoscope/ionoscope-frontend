export const coordinateFields = [
  {
    key: 'latitude',
    label: 'Широта места работ или передатчика, °',
    min: -90,
    max: 90,
    step: 'any',
  },
  {
    key: 'longitude',
    label: 'Долгота места работ или передатчика, °',
    min: -180,
    max: 180,
    step: 'any',
  },
] as const;

export const pathFields = [
  { key: 'rx_latitude', label: 'Широта приёмника, °', min: -90, max: 90, step: 'any' },
  { key: 'rx_longitude', label: 'Долгота приёмника, °', min: -180, max: 180, step: 'any' },
  { key: 'power_w', label: 'Мощность передатчика, Вт', min: 1, max: 1000000, step: 'any' },
  {
    key: 'tx_gain_dbi',
    label: 'Усиление антенны передатчика, дБи',
    min: -30,
    max: 60,
    step: 'any',
  },
  { key: 'rx_gain_dbi', label: 'Усиление антенны приёмника, дБи', min: -30, max: 60, step: 'any' },
  { key: 'bandwidth_hz', label: 'Полоса приёмника, Гц', min: 1, max: 1000000, step: 'any' },
  {
    key: 'required_snr_db',
    label: 'Требуемое отношение сигнал/шум, дБ',
    min: -30,
    max: 200,
    step: 'any',
  },
  {
    key: 'smoothed_ssn',
    label: 'Сглаженное число солнечных пятен за месяц сценария (R12)',
    min: 1,
    max: 311,
    step: '1',
  },
  {
    key: 'required_reliability_percent',
    label: 'Требуемая надёжность, %',
    min: 1,
    max: 99,
    step: '1',
  },
] as const;

export const digitalFields = [
  {
    key: 'required_sir_db',
    label: 'Требуемое отношение сигнал/помеха, дБ',
    min: -30,
    max: 200,
    step: 'any',
  },
  {
    key: 'digital_amplitude_ratio_db',
    label: 'Отношение амплитуд, дБ',
    min: 0,
    max: 50,
    step: 'any',
  },
  { key: 'digital_time_window_ms', label: 'Временное окно, мс', min: 0, max: 50, step: 'any' },
  {
    key: 'digital_frequency_window_hz',
    label: 'Частотное окно, Гц',
    min: 0,
    max: 1000,
    step: 'any',
  },
  {
    key: 'digital_required_time_spread_ms',
    label: 'Допустимое временное рассеяние, мс',
    min: 0,
    max: 1000,
    step: 'any',
  },
  {
    key: 'digital_required_frequency_spread_hz',
    label: 'Допустимое частотное рассеяние, Гц',
    min: 0,
    max: 1000,
    step: 'any',
  },
] as const;
