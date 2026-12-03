import Storage from 'expo-sqlite/kv-store';

const KEY = 'tours-list-sort';

/** The tours list's order as last picked on this device (tour-list-view); none: the default. */
export function readTourSort(): string | null {
  try {
    return Storage.getItemSync(KEY);
  } catch {
    return null;
  }
}

export function writeTourSort(sort: string): void {
  try {
    Storage.setItemSync(KEY, sort);
  } catch {
    // ponytail: unsaved, the list opens in the default order at the next launch.
  }
}
