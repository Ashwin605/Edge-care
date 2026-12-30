const compact = (value: string) => value.toLocaleLowerCase().replace(/[^a-z0-9]/g, '');

export function normalizeResourceName(value: string): string {
  const normalized = compact(value);
  if (normalized.includes('icu')) return 'icu';
  if (normalized.includes('ventilator')) return 'ventilator';
  if (normalized.includes('emergency')) return 'emergency';
  if (normalized.includes('generalbed')) return 'generalbeds';
  if (normalized.includes('cathlab')) return 'cathlab';
  if (normalized.includes('operatingtheatre') || normalized.includes('operationtheatre')) return 'operatingtheatre';
  if (normalized.includes('bloodbank')) return 'bloodbank';
  if (normalized.includes('imaging')) return 'imaging';
  if (normalized.includes('dialysis')) return 'dialysis';
  if (normalized.includes('isolation')) return 'isolation';
  return normalized;
}

export function normalizeSpecialtyName(value: string): string {
  const normalized = compact(value);
  const aliases: Record<string, string> = {
    cardiologist: 'cardiology',
    neurologist: 'neurology',
    orthopedic: 'orthopedics',
    orthopedicspecialist: 'orthopedics',
    orthopedist: 'orthopedics',
    pediatrician: 'pediatrics',
    emergencymed: 'emergencymedicine',
    emergencydoctor: 'emergencymedicine',
  };
  return aliases[normalized] || normalized;
}
