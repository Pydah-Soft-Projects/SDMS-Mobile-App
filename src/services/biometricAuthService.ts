import { Platform } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import logger from '../utils/logger';

const LEGACY_ENABLED_KEY = 'campo_biometric_enabled_v1';
const LEGACY_CREDS_KEY = 'campo_biometric_credentials_v1';
const BIOMETRIC_ACCOUNTS_KEY = 'campo_biometric_accounts_v2';

export interface BiometricStatus {
  isSupported: boolean;
  isEnrolled: boolean;
  isAvailable: boolean;
  biometricLabel: string;
}

export interface BiometricCredentials {
  username: string;
  password: string;
}

export interface BiometricAccount {
  username: string;
  displayName?: string;
  identifiers: string[];
  password: string;
  updatedAt: string;
}

export interface BiometricAccountSummary {
  username: string;
  displayName?: string;
}

const normalizeIds = (ids: Array<string | undefined | null>): string[] => {
  const seen = new Set<string>();
  for (const raw of ids) {
    const clean = String(raw || '').trim().toLowerCase();
    if (clean) seen.add(clean);
  }
  return Array.from(seen);
};

const accountMatchesAny = (account: BiometricAccount, targetIds: string[]): boolean => {
  if (targetIds.length === 0) return false;
  const accountIds = new Set(
    normalizeIds([account.username, ...(account.identifiers || [])])
  );
  return targetIds.some((id) => accountIds.has(id));
};

async function readAccounts(): Promise<BiometricAccount[]> {
  if (Platform.OS === 'web') return [];

  try {
    const raw = await SecureStore.getItemAsync(BIOMETRIC_ACCOUNTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((a) => a && typeof a.username === 'string' && typeof a.password === 'string');
      }
    }

    // One-time migration from v1 single-account storage
    const legacyEnabled = await SecureStore.getItemAsync(LEGACY_ENABLED_KEY);
    const legacyRaw = await SecureStore.getItemAsync(LEGACY_CREDS_KEY);
    if (legacyEnabled === 'true' && legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as Partial<BiometricCredentials>;
      if (legacy?.username && legacy?.password) {
        const migrated: BiometricAccount[] = [
          {
            username: legacy.username.trim(),
            identifiers: normalizeIds([legacy.username]),
            password: legacy.password,
            updatedAt: new Date().toISOString(),
          },
        ];
        await SecureStore.setItemAsync(BIOMETRIC_ACCOUNTS_KEY, JSON.stringify(migrated));
        await SecureStore.deleteItemAsync(LEGACY_ENABLED_KEY).catch(() => {});
        await SecureStore.deleteItemAsync(LEGACY_CREDS_KEY).catch(() => {});
        return migrated;
      }
    }
  } catch (e: any) {
    logger.warn('BIOMETRIC', 'Failed to read biometric accounts', e?.message);
  }
  return [];
}

async function writeAccounts(accounts: BiometricAccount[]): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    if (accounts.length === 0) {
      await SecureStore.deleteItemAsync(BIOMETRIC_ACCOUNTS_KEY);
    } else {
      await SecureStore.setItemAsync(BIOMETRIC_ACCOUNTS_KEY, JSON.stringify(accounts));
    }
    return true;
  } catch (e: any) {
    logger.error('BIOMETRIC', 'Failed to persist biometric accounts', e?.message);
    return false;
  }
}

/**
 * Service for multi-account student fingerprint / biometric authentication backed by expo-secure-store.
 */
export const biometricAuthService = {
  /**
   * Check whether device hardware supports biometrics and has at least one enrolled biometric.
   */
  async getBiometricStatus(): Promise<BiometricStatus> {
    if (Platform.OS === 'web') {
      return {
        isSupported: false,
        isEnrolled: false,
        isAvailable: false,
        biometricLabel: 'Fingerprint',
      };
    }

    try {
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      const isEnrolled = hasHardware ? await LocalAuthentication.isEnrolledAsync() : false;
      const types = hasHardware
        ? await LocalAuthentication.supportedAuthenticationTypesAsync()
        : [];

      let biometricLabel = 'Fingerprint';
      if (
        Platform.OS === 'ios' &&
        types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION) &&
        !types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)
      ) {
        biometricLabel = 'Face ID';
      } else if (
        types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION) &&
        types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)
      ) {
        biometricLabel = Platform.OS === 'ios' ? 'Face ID / Touch ID' : 'Fingerprint / Biometrics';
      }

      return {
        isSupported: hasHardware,
        isEnrolled,
        isAvailable: hasHardware && isEnrolled,
        biometricLabel,
      };
    } catch (e: any) {
      logger.warn('BIOMETRIC', 'Failed to query biometric hardware status', e?.message);
      return {
        isSupported: false,
        isEnrolled: false,
        isAvailable: false,
        biometricLabel: 'Fingerprint',
      };
    }
  },

  /**
   * Prompt the user for fingerprint / biometric verification.
   */
  async authenticate(promptMessage = 'Verify your fingerprint to sign in'): Promise<{
    success: boolean;
    error?: string;
  }> {
    if (Platform.OS === 'web') {
      return { success: false, error: 'Biometric authentication is not supported on web.' };
    }

    try {
      const safePrompt = String(promptMessage || '').trim() || 'Verify your fingerprint to sign in';
      const authOptions: LocalAuthentication.LocalAuthenticationOptions = {
        promptMessage: safePrompt,
        cancelLabel: 'Use Password',
        disableDeviceFallback: false,
        ...(Platform.OS === 'ios' ? { fallbackLabel: 'Use Device Passcode' } : {}),
      };
      const result = await LocalAuthentication.authenticateAsync(authOptions);

      if (result.success) {
        return { success: true };
      }

      if (result.error === 'user_cancel' || result.error === 'system_cancel') {
        return { success: false, error: 'cancelled' };
      }

      return {
        success: false,
        error: result.error || 'Biometric authentication failed. Please try again.',
      };
    } catch (e: any) {
      logger.error('BIOMETRIC', 'Biometric authentication error', e?.message);
      return {
        success: false,
        error: e?.message || 'Biometric authentication failed.',
      };
    }
  },

  /**
   * Save or update a student's biometric credentials in SecureStore.
   */
  async enableBiometricLogin(
    username: string,
    password: string,
    displayName?: string,
    extraIdentifiers: string[] = []
  ): Promise<boolean> {
    if (Platform.OS === 'web') return false;

    const cleanUser = username.trim();
    if (!cleanUser || !password) return false;

    const targetIds = normalizeIds([cleanUser, ...extraIdentifiers]);
    const accounts = await readAccounts();
    const existingIdx = accounts.findIndex((a) => accountMatchesAny(a, targetIds));

    const entry: BiometricAccount = {
      username: cleanUser,
      displayName: displayName?.trim() || accounts[existingIdx]?.displayName,
      identifiers: normalizeIds([
        cleanUser,
        ...extraIdentifiers,
        ...(existingIdx >= 0 ? accounts[existingIdx].identifiers : []),
      ]),
      password,
      updatedAt: new Date().toISOString(),
    };

    let updated: BiometricAccount[];
    if (existingIdx >= 0) {
      updated = [...accounts];
      updated[existingIdx] = entry;
    } else {
      updated = [entry, ...accounts];
    }

    const ok = await writeAccounts(updated);
    if (ok) {
      logger.info('BIOMETRIC', `Enabled biometric login for "${cleanUser}"`);
    }
    return ok;
  },

  /**
   * Remove biometric credentials for specific identifiers, or clear all if none provided.
   */
  async disableBiometricLogin(identifiers?: string[]): Promise<void> {
    if (Platform.OS === 'web') return;

    if (!identifiers || identifiers.length === 0) {
      await writeAccounts([]);
      await SecureStore.deleteItemAsync(LEGACY_ENABLED_KEY).catch(() => {});
      await SecureStore.deleteItemAsync(LEGACY_CREDS_KEY).catch(() => {});
      logger.info('BIOMETRIC', 'Cleared all biometric accounts');
      return;
    }

    const targetIds = normalizeIds(identifiers);
    const accounts = await readAccounts();
    const remaining = accounts.filter((a) => !accountMatchesAny(a, targetIds));
    await writeAccounts(remaining);
    logger.info('BIOMETRIC', `Disabled biometric login for [${targetIds.join(', ')}]`);
  },

  /**
   * Check if biometric login is enabled for the given student identifiers.
   */
  async isBiometricEnabledForUser(identifiers: Array<string | undefined | null>): Promise<boolean> {
    if (Platform.OS === 'web') return false;
    const targetIds = normalizeIds(identifiers);
    if (targetIds.length === 0) return false;

    const accounts = await readAccounts();
    return accounts.some((a) => accountMatchesAny(a, targetIds));
  },

  /**
   * Return summaries of all saved biometric accounts (without exposing passwords).
   */
  async getSavedBiometricAccounts(): Promise<BiometricAccountSummary[]> {
    const accounts = await readAccounts();
    return accounts.map((a) => ({
      username: a.username,
      displayName: a.displayName,
    }));
  },

  /**
   * Retrieve stored credentials for a specific username (or the first saved account) after biometric verification.
   */
  async getBiometricCredentials(username?: string): Promise<BiometricCredentials | null> {
    const accounts = await readAccounts();
    if (accounts.length === 0) return null;

    if (username) {
      const targetIds = normalizeIds([username]);
      const match = accounts.find((a) => accountMatchesAny(a, targetIds));
      return match ? { username: match.username, password: match.password } : null;
    }

    return { username: accounts[0].username, password: accounts[0].password };
  },

  /**
   * Keep stored biometric password in sync if the student changes their password in-app.
   */
  async updateStoredPasswordIfEnabled(
    identifiers: string | Array<string | undefined | null>,
    newPassword: string
  ): Promise<void> {
    if (Platform.OS === 'web' || !newPassword) return;

    const targetIds = normalizeIds(Array.isArray(identifiers) ? identifiers : [identifiers]);
    if (targetIds.length === 0) return;

    const accounts = await readAccounts();
    let changed = false;
    const updated = accounts.map((a) => {
      if (accountMatchesAny(a, targetIds)) {
        changed = true;
        return { ...a, password: newPassword, updatedAt: new Date().toISOString() };
      }
      return a;
    });

    if (changed) {
      await writeAccounts(updated);
      logger.info('BIOMETRIC', 'Updated stored biometric password after password change');
    }
  },
};

export default biometricAuthService;
