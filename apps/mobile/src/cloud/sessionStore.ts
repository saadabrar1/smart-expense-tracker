import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

/**
 * Storage for the Supabase session (access and refresh tokens): the Android Keystore / iOS
 * Keychain, not plain AsyncStorage. A session is larger than SecureStore's ~2 KB per item, so
 * values are split into chunks: `<key>.n` holds the count, `<key>.0`, `<key>.1`… the parts.
 *
 * Sessions saved by older versions in AsyncStorage are moved here on first read, so nobody is
 * logged out by the update.
 */

const CHUNK = 1800;
const opts: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };

// SecureStore keys allow only letters, digits, '.', '-' and '_'.
const safe = (key: string) => key.replace(/[^A-Za-z0-9._-]/g, '_');

async function removeChunks(key: string): Promise<void> {
  const count = Number(await SecureStore.getItemAsync(`${key}.n`, opts));
  for (let i = 0; i < (Number.isFinite(count) ? count : 0); i++) await SecureStore.deleteItemAsync(`${key}.${i}`, opts);
  await SecureStore.deleteItemAsync(`${key}.n`, opts);
}

async function write(key: string, value: string): Promise<void> {
  await removeChunks(key);
  const parts = Math.max(1, Math.ceil(value.length / CHUNK));
  for (let i = 0; i < parts; i++) await SecureStore.setItemAsync(`${key}.${i}`, value.slice(i * CHUNK, (i + 1) * CHUNK), opts);
  await SecureStore.setItemAsync(`${key}.n`, String(parts), opts);
}

export const secureSessionStorage = {
  async getItem(name: string): Promise<string | null> {
    const key = safe(name);
    const count = Number(await SecureStore.getItemAsync(`${key}.n`, opts));
    if (count > 0) {
      const parts: string[] = [];
      for (let i = 0; i < count; i++) {
        const p = await SecureStore.getItemAsync(`${key}.${i}`, opts);
        if (p == null) return null; // incomplete write: treat as logged out
        parts.push(p);
      }
      return parts.join('');
    }
    // One-time move from the old unencrypted storage.
    const legacy = await AsyncStorage.getItem(name);
    if (legacy != null) {
      await write(key, legacy);
      await AsyncStorage.removeItem(name);
    }
    return legacy;
  },
  async setItem(name: string, value: string): Promise<void> {
    await write(safe(name), value);
  },
  async removeItem(name: string): Promise<void> {
    await removeChunks(safe(name));
    await AsyncStorage.removeItem(name); // in case an old copy is still there
  },
};
