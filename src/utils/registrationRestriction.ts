/**
 * Shared registration restriction helpers for the mobile app,
 * aligned with web's StudentLayout.jsx and registrationStages.jsx.
 */

export const isRegistrationPortalUnlocked = (status?: string | null): boolean => {
  const normalized = String(status || '').trim().toLowerCase();
  return normalized === 'completed' || normalized === 'temporary' || normalized === 'regular';
};

export const isRegistrationPendingForUser = (
  user: any,
  userType?: string | null,
  studentData?: any
): boolean => {
  if (userType !== 'student') return false;

  const liveStatus = studentData?.registration_status;
  const authStatus = user?.registration_status;
  const effectiveStatus = liveStatus ?? authStatus;

  // If neither live student data nor auth user has a registration_status yet, avoid false locking
  if (effectiveStatus === undefined || effectiveStatus === null || String(effectiveStatus).trim() === '') {
    return false;
  }

  return !isRegistrationPortalUnlocked(String(effectiveStatus));
};

const EXACT_ALLOWED_PENDING_PATHS = [
  'index',
  'dashboard',
  'profile',
  'me',
  '/(tabs)',
  '/(tabs)/index',
  '/(tabs)/profile',
  '/student/profile',
];

const PREFIX_ALLOWED_PENDING_PATHS = [
  '/student/dashboard',
  'semester-registration',
  '/student-module/semester-registration',
  '/student/semester-registration',
  'feedback',
  '/student-module/feedback',
  '/student/feedback',
];

export const isAllowedWhenRegistrationPending = (target?: string | null): boolean => {
  if (!target) return false;
  const normalized = String(target).trim().toLowerCase().replace(/\/+$/, '');
  if (!normalized || normalized === '/') return true;
  if (EXACT_ALLOWED_PENDING_PATHS.includes(normalized)) return true;
  return PREFIX_ALLOWED_PENDING_PATHS.some(
    (allowed) => normalized === allowed || normalized.startsWith(`${allowed}/`)
  );
};
