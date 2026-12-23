/**
 * Text as a person reads it: without the no-break spaces and word joiners that only steer where a
 * line may break ("42 cm", "km/h", "50–80", "Open-Meteo" kept whole; #88 follow-up, rounds 2 to 6).
 */
export const asRead = (text: string) => text.replace(/\u2060/g, '').replace(/\u00a0/g, ' ');

/** A label as the app writes it: each number held to its unit and range, "km/h" never split. */
export const asShown = (label: string) =>
  label
    .replace(/km\/h/g, 'km/\u2060h')
    .replace(/(\d) (cm|mm|km\/\u2060h|°C)/g, '$1\u00a0$2')
    .replace(/(\d)–(\d)/g, '$1\u2060–\u2060$2');
