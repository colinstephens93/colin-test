const ROLE_LABELS = {
  ADMIN: 'Help Desk Admin',
  AGENT: 'Service Desk Agent',
  USER: 'Ticket Help Desk User',
  READ_ONLY: 'Read-Only Access User',
};

const STATUS_LABELS = {
  ACTIVE: 'Active',
  DEACTIVATED: 'Deactivated',
};

const SSO_LABELS = {
  DISABLED: 'Disabled',
  ALONGSIDE_PASSWORD: 'Alongside password login',
  SOLE_METHOD: 'SSO only (password login disabled)',
};

export function roleLabel(role) {
  return ROLE_LABELS[role] ?? role;
}

export function statusLabel(status) {
  return STATUS_LABELS[status] ?? status;
}

export function ssoModeLabel(mode) {
  return SSO_LABELS[mode] ?? mode;
}

export const ROLE_OPTIONS = [
  { value: 'ADMIN', label: ROLE_LABELS.ADMIN },
  { value: 'AGENT', label: ROLE_LABELS.AGENT },
  { value: 'USER', label: ROLE_LABELS.USER },
  { value: 'READ_ONLY', label: ROLE_LABELS.READ_ONLY },
];

export const STATUS_FILTER_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'ACTIVE', label: STATUS_LABELS.ACTIVE },
  { value: 'DEACTIVATED', label: STATUS_LABELS.DEACTIVATED },
];

export const ROLE_FILTER_OPTIONS = [
  { value: '', label: 'All roles' },
  ...ROLE_OPTIONS,
];

export const SSO_MODE_OPTIONS = [
  { value: 'DISABLED', label: SSO_LABELS.DISABLED },
  { value: 'ALONGSIDE_PASSWORD', label: SSO_LABELS.ALONGSIDE_PASSWORD },
  { value: 'SOLE_METHOD', label: SSO_LABELS.SOLE_METHOD },
];

export function timezoneOptions() {
  if (typeof Intl !== 'undefined' && typeof Intl.supportedValuesOf === 'function') {
    return Intl.supportedValuesOf('timeZone');
  }
  return ['UTC', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'Europe/London'];
}
