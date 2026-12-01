// Language versions of blog covers. A "Guide card" cover (file name contains "guide-cover") is drawn again
// in every website language at /covers/<locale>/<postId>.webp; other covers are the same in every language.
// No imports on purpose: used by the data layer, the sitemap and the page metadata.

export const isGuideCover = (url?: string | null) => !!url && /guide-cover/.test(url);

/** The cover a visitor (and Google) sees for this post in this language */
export function localCover(post: { id: string; cover?: string | null }, locale?: string): string | null {
  if (!post.cover) return null;
  if (!locale || locale === 'en' || !isGuideCover(post.cover)) return post.cover;
  return `/covers/${locale}/${post.id}.webp`;
}

/** Same post list with each cover switched to its language version */
export function withLocalCovers<T extends { id: string; cover?: string | null }>(items: T[], locale?: string): T[] {
  if (!locale || locale === 'en') return items;
  return items.map((p) => (isGuideCover(p.cover) ? { ...p, cover: localCover(p, locale) } : p));
}
