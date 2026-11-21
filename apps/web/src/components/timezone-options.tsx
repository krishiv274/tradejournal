/**
 * Curated IANA zones covering the major trading venues. A fixed list (rather than
 * Intl.supportedValuesOf) renders identically on server and client. A saved zone
 * outside the list is still shown via `current`.
 */
const GROUPS: { label: string; zones: string[] }[] = [
  {
    label: 'Asia',
    zones: [
      'Asia/Kolkata',
      'Asia/Dubai',
      'Asia/Singapore',
      'Asia/Hong_Kong',
      'Asia/Shanghai',
      'Asia/Tokyo',
      'Asia/Seoul',
      'Asia/Jakarta',
      'Asia/Karachi',
      'Asia/Dhaka',
      'Asia/Kathmandu',
      'Asia/Colombo',
    ],
  },
  {
    label: 'Americas',
    zones: [
      'America/New_York',
      'America/Chicago',
      'America/Denver',
      'America/Los_Angeles',
      'America/Toronto',
      'America/Sao_Paulo',
      'America/Mexico_City',
    ],
  },
  {
    label: 'Europe & Africa',
    zones: [
      'Europe/London',
      'Europe/Dublin',
      'Europe/Paris',
      'Europe/Berlin',
      'Europe/Zurich',
      'Europe/Amsterdam',
      'Europe/Moscow',
      'Africa/Johannesburg',
      'Africa/Lagos',
    ],
  },
  { label: 'Oceania', zones: ['Australia/Sydney', 'Australia/Perth', 'Pacific/Auckland'] },
  { label: 'Other', zones: ['UTC'] },
];

const label = (tz: string) => tz.replace(/_/g, ' ');

export function TimezoneOptions({ current }: { current?: string | undefined }) {
  const known = GROUPS.some((g) => g.zones.includes(current ?? ''));
  return (
    <>
      {current && !known && <option value={current}>{label(current)}</option>}
      {GROUPS.map((g) => (
        <optgroup key={g.label} label={g.label}>
          {g.zones.map((tz) => (
            <option key={tz} value={tz}>
              {label(tz)}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  );
}
