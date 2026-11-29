import { Role } from '../api/api.models';
export const ROLES: { id: Role; label: string; description: string; symbol: string }[] = [
  {
    id: 'hf_operator',
    label: 'Оператор КВ / экстренная связь',
    description: 'Проверки каналов NVIS и дальней связи с учётом данных трассы.',
    symbol: '',
  },
  {
    id: 'drone_pilot',
    label: 'Пилот БПЛА',
    description: 'Условия радиосвязи и навигации для планирования полётов.',
    symbol: '',
  },
  {
    id: 'geodesist',
    label: 'Геодезист',
    description: 'Состояние ионосферы для спутниковых измерений.',
    symbol: '',
  },
  {
    id: 'aviation_emergency',
    label: 'Авиация / экстренные службы',
    description: 'Контекст для дальней радиосвязи и оперативной работы.',
    symbol: '',
  },
];
export function roleLabel(role: Role): string {
  return ROLES.find((r) => r.id === role)?.label ?? role;
}
