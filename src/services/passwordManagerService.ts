import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = '@campo_password_manager_credentials_v1';

export interface SavedCredential {
  username: string;
  password: string;
  savedAt: string;
}

export const passwordManagerService = {
  /**
   * Retrieve all saved credentials
   */
  async getSavedCredentials(): Promise<SavedCredential[]> {
    try {
      const data = await AsyncStorage.getItem(STORAGE_KEY);
      if (!data) return [];
      const parsed = JSON.parse(data);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.warn('Failed to read saved credentials from storage', e);
      return [];
    }
  },

  /**
   * Save or update credential for a given username
   */
  async saveCredential(username: string, password: string): Promise<SavedCredential[]> {
    const cleanUser = username.trim();
    if (!cleanUser || !password) return this.getSavedCredentials();

    try {
      const list = await this.getSavedCredentials();
      const existingIdx = list.findIndex(
        (c) => c.username.toLowerCase() === cleanUser.toLowerCase()
      );

      const entry: SavedCredential = {
        username: cleanUser,
        password,
        savedAt: new Date().toISOString(),
      };

      let updated: SavedCredential[];
      if (existingIdx >= 0) {
        updated = [...list];
        updated[existingIdx] = entry;
      } else {
        updated = [entry, ...list];
      }

      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      return updated;
    } catch (e) {
      console.error('Failed to save credential to Password Manager:', e);
      return [];
    }
  },

  /**
   * Check if exact username and password are already saved
   */
  async isSaved(username: string, password?: string): Promise<boolean> {
    const cleanUser = username.trim().toLowerCase();
    const list = await this.getSavedCredentials();
    const match = list.find((c) => c.username.toLowerCase() === cleanUser);
    if (!match) return false;
    if (password !== undefined) {
      return match.password === password;
    }
    return true;
  },

  /**
   * Remove a saved credential
   */
  async removeCredential(username: string): Promise<SavedCredential[]> {
    try {
      const list = await this.getSavedCredentials();
      const updated = list.filter(
        (c) => c.username.toLowerCase() !== username.trim().toLowerCase()
      );
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      return updated;
    } catch {
      return [];
    }
  },

  /**
   * Clear all saved credentials
   */
  async clearAll(): Promise<void> {
    try {
      await AsyncStorage.removeItem(STORAGE_KEY);
    } catch {}
  },
};

export default passwordManagerService;
