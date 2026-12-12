import { slugify } from '../shared/slug'
import { normalizeCatalogName } from '#/lib/catalog-name.ts'

export function isAccentSimilar(a: string, b: string): boolean {
  const fa = slugify(normalizeCatalogName(a))
  const fb = slugify(normalizeCatalogName(b))
  return fa === fb && normalizeCatalogName(a) !== normalizeCatalogName(b)
}
