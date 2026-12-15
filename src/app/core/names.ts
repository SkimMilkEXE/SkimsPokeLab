// showdown's id rule: lowercase letters and digits only ("Farfetch’d" -> "farfetchd", "Indeedee-F" -> "indeedeef").
// always compare pokemon names through this, never raw
export function toID(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '');
}
