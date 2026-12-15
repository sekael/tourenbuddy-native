import Storage from 'expo-sqlite/kv-store';

/** Where a kept draft waits on the device: the app's key-value store, read and written at once. */
export const draftStorage = {
  read: (key: string): string | null => Storage.getItemSync(key),
  write: (key: string, value: string): void => Storage.setItemSync(key, value),
  remove: (key: string): void => void Storage.removeItemSync(key),
};
