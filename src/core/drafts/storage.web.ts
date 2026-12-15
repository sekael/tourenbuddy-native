/** Where a kept draft waits in this browser: local storage, so a closed tab finds it again. */
export const draftStorage = {
  read: (key: string): string | null => window.localStorage.getItem(key),
  write: (key: string, value: string): void => window.localStorage.setItem(key, value),
  remove: (key: string): void => window.localStorage.removeItem(key),
};
