/**
 * Whether `typed` is the phrase that unlocks account deletion (#89, "LÖSCHEN" / "DELETE"): case and
 * surrounding spaces don't matter, anything else does.
 */
export function isDeletePhrase(typed: string, phrase: string): boolean {
  return typed.trim().toLocaleUpperCase() === phrase.trim().toLocaleUpperCase();
}
