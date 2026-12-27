import type { HazardType } from '@core/hazard';

// Display labels — the Add picker, the register rows and the command brief share
// these. The full names live here (the schema stores the enum).
export const TYPE_OPTIONS: { value: HazardType; label: string }[] = [
  { value: 'structural', label: 'Structural instability' },
  { value: 'utility', label: 'Utility' },
  { value: 'atmospheric', label: 'Atmospheric' },
  { value: 'fall', label: 'Fall' },
  { value: 'other', label: 'Other' },
];
export const TYPE_LABEL = Object.fromEntries(TYPE_OPTIONS.map((o) => [o.value, o.label])) as Record<HazardType, string>;
