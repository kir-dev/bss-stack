export function normalizeCatalogName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase()
}
