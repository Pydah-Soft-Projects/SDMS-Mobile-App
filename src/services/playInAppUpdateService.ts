import { Platform } from 'react-native';
import Constants from 'expo-constants';
import logger from '../utils/logger';

export const isExpoGo = Constants.appOwnership === 'expo';

export type PlayUpdateState = {
  isChecking: boolean;
  updateRequired: boolean;
  isUpdating: boolean;
  errorMessage: string | null;
};

type StateListener = (state: PlayUpdateState) => void;

// Lazy-load sp-react-native-in-app-updates so Expo Go / Web never crashes on native module access
let SpInAppUpdatesClass: any = null;
let IAUUpdateKindEnum: any = null;
let IAUInstallStatusEnum: any = null;
let IAUAvailabilityStatusEnum: any = null;

if (Platform.OS === 'android' && !isExpoGo) {
  try {
    const pkg = require('sp-react-native-in-app-updates');
    SpInAppUpdatesClass = pkg.default || pkg;
    IAUUpdateKindEnum = pkg.IAUUpdateKind;
    IAUInstallStatusEnum = pkg.IAUInstallStatus;
    IAUAvailabilityStatusEnum = pkg.IAUAvailabilityStatus;
  } catch (err: any) {
    logger.warn('PLAY_UPDATE', 'Native in-app-updates module unavailable', err?.message);
  }
}

class PlayInAppUpdateService {
  private client: any = null;
  private isChecking = false;
  private isUpdating = false;
  private updateRequired = false;
  private errorMessage: string | null = null;
  private lastCheckAt = 0;
  private listeners = new Set<StateListener>();
  private nativeListenersAttached = false;

  private getClient() {
    if (Platform.OS !== 'android' || isExpoGo || !SpInAppUpdatesClass) {
      return null;
    }
    if (!this.client) {
      this.client = new SpInAppUpdatesClass(false);
    }
    if (!this.nativeListenersAttached && this.client) {
      this.nativeListenersAttached = true;
      this.client.addIntentSelectionListener?.(this.handleIntentSelection);
      this.client.addStatusUpdateListener?.(this.handleStatusUpdate);
    }
    return this.client;
  }

  private emit() {
    const snapshot: PlayUpdateState = {
      isChecking: this.isChecking,
      updateRequired: this.updateRequired,
      isUpdating: this.isUpdating,
      errorMessage: this.errorMessage,
    };
    this.listeners.forEach((cb) => cb(snapshot));
  }

  public subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    listener({
      isChecking: this.isChecking,
      updateRequired: this.updateRequired,
      isUpdating: this.isUpdating,
      errorMessage: this.errorMessage,
    });
    return () => {
      this.listeners.delete(listener);
    };
  }

  private handleIntentSelection = (status: number) => {
    this.isUpdating = false;
    const CANCELED = IAUInstallStatusEnum?.CANCELED ?? 6;
    const FAILED = IAUInstallStatusEnum?.FAILED ?? 5;
    const INSTALLED = IAUInstallStatusEnum?.INSTALLED ?? 4;

    if (status === INSTALLED) {
      this.updateRequired = false;
      this.errorMessage = null;
    } else if (status === CANCELED) {
      this.errorMessage = 'An app update is required to continue using Campo Buddy.';
      logger.warn('PLAY_UPDATE', 'User canceled mandatory immediate update');
    } else if (status === FAILED) {
      this.errorMessage = 'The app update failed or was interrupted. Please retry.';
      logger.warn('PLAY_UPDATE', 'Mandatory immediate update failed');
    }
    this.emit();
  };

  private handleStatusUpdate = (event: { status?: number }) => {
    const INSTALLED = IAUInstallStatusEnum?.INSTALLED ?? 4;
    const FAILED = IAUInstallStatusEnum?.FAILED ?? 5;
    const CANCELED = IAUInstallStatusEnum?.CANCELED ?? 6;

    if (event?.status === INSTALLED) {
      this.isUpdating = false;
      this.updateRequired = false;
      this.errorMessage = null;
      this.emit();
    } else if (event?.status === FAILED || event?.status === CANCELED) {
      this.isUpdating = false;
      this.errorMessage = 'The app update was interrupted. Please retry to continue.';
      this.emit();
    }
  };

  /**
   * Checks Google Play for an available update and immediately triggers
   * Google's native full-screen Immediate Update flow when available.
   */
  public async checkAndTriggerImmediateUpdate(force = false): Promise<void> {
    const client = this.getClient();
    if (!client) return;

    const now = Date.now();
    // Prevent duplicate/simultaneous checks or rapid foreground re-check loops
    if (this.isChecking || this.isUpdating) return;
    if (!force && now - this.lastCheckAt < 4000) return;

    this.isChecking = true;
    this.lastCheckAt = now;
    this.emit();

    try {
      const currentVersion = Constants.expoConfig?.version || '1.0.0';
      const result = await client.checkNeedsUpdate({ curVersion: currentVersion });

      const availability = result?.other?.updateAvailability;
      const DEVELOPER_TRIGGERED = IAUAvailabilityStatusEnum?.DEVELOPER_TRIGGERED ?? 3;
      const AVAILABLE = IAUAvailabilityStatusEnum?.AVAILABLE ?? 2;

      const isUpdateAvailable =
        Boolean(result?.shouldUpdate) ||
        availability === AVAILABLE ||
        availability === DEVELOPER_TRIGGERED;

      const immediateAllowed = result?.other?.isImmediateUpdateAllowed !== false;

      if (isUpdateAvailable && immediateAllowed) {
        this.updateRequired = true;
        this.errorMessage = null;
        this.isChecking = false;
        this.emit();

        await this.launchImmediateFlow(client);
        return;
      }

      // No update required or already up to date
      this.updateRequired = false;
      this.errorMessage = null;
    } catch (err: any) {
      const msg = String(err?.message || err || '');
      logger.warn('PLAY_UPDATE', 'Play Store update check unavailable/failed', msg);
      if (this.updateRequired) {
        this.errorMessage = 'Unable to verify update. Check your internet connection and retry.';
      }
    } finally {
      this.isChecking = false;
      this.emit();
    }
  }

  private async launchImmediateFlow(client: any): Promise<void> {
    if (this.isUpdating) return;
    this.isUpdating = true;
    this.errorMessage = null;
    this.emit();

    try {
      const immediateType = IAUUpdateKindEnum?.IMMEDIATE ?? 1;
      await client.startUpdate({ updateType: immediateType });
    } catch (err: any) {
      this.isUpdating = false;
      logger.warn('PLAY_UPDATE', 'Failed to launch native immediate update flow', err?.message);
      this.errorMessage = 'Could not launch the Google Play update screen. Please try again.';
      this.emit();
    }
  }

  public async retryImmediateUpdate(): Promise<void> {
    await this.checkAndTriggerImmediateUpdate(true);
  }
}

export default new PlayInAppUpdateService();
