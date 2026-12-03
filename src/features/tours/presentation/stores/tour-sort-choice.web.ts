const KEY = 'tours.list.sort';

/** The tours list's order as last picked in this browser (tour-list-view); none: the default. */
export function readTourSort(): string | null {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function writeTourSort(sort: string): void {
  try {
    window.localStorage.setItem(KEY, sort);
  } catch {
    // Private mode: the order lasts until the page reloads.
  }
}
