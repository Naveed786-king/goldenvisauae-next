// Language versions of blog pictures. No imports on purpose: used by the data layer, the sitemap and metadata.
//
// - "Guide card" cover (file name contains "guide-cover"): the card itself is the featured image; drawn in
//   every website language at /covers/<locale>/<postId>.webp.
// - "Pro" cover (file name contains "gvpro-"): the featured image is the photo banner (drawn in every language
//   at /covers/<locale>/<postId>.webp) and the guide card goes inside the article at
//   /covers/guide/<locale>/<postId>.webp (also in English).
// Other covers are the same in every language.

export const isGuideCover = (url?: string | null) => !!url && /guide-cover/.test(url);
export const isProCover = (url?: string | null) => !!url && /gvpro-/.test(url);
const localised = (url?: string | null) => isGuideCover(url) || isProCover(url);

/** The cover a visitor (and Google) sees for this post in this language */
export function localCover(post: { id: string; cover?: string | null }, locale?: string): string | null {
  if (!post.cover) return null;
  if (!locale || locale === 'en' || !localised(post.cover)) return post.cover;
  return `/covers/${locale}/${post.id}.webp`;
}

/** The guide card shown inside the article (pro covers only) */
export function guideImage(post: { id: string; cover?: string | null }, locale?: string): string | null {
  return isProCover(post.cover) ? `/covers/guide/${locale || 'en'}/${post.id}.webp` : null;
}

const esc = (s: string) => String(s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** Article HTML with the guide card placed under the quick answer (or before the first section) */
export function withGuideFigure(content: string, post: { id: string; cover?: string | null; title?: string }, locale?: string): string {
  const src = guideImage(post, locale);
  if (!src || !content || content.includes('/covers/guide/')) return content;
  const fig = `<figure class="guide-card"><img src="${src}" alt="${esc(post.title || '')}" width="1600" height="900" loading="lazy" decoding="async"></figure>`;
  const qa = content.match(/<div class="quick-answer">[\s\S]*?<\/div>/i);
  if (qa && qa.index !== undefined) return content.slice(0, qa.index + qa[0].length) + fig + content.slice(qa.index + qa[0].length);
  const h2 = content.search(/<h2[\s>]/i);
  return h2 >= 0 ? content.slice(0, h2) + fig + content.slice(h2) : fig + content;
}

/** Same post list with each cover switched to its language version */
export function withLocalCovers<T extends { id: string; cover?: string | null }>(items: T[], locale?: string): T[] {
  if (!locale || locale === 'en') return items;
  return items.map((p) => (localised(p.cover) ? { ...p, cover: localCover(p, locale) } : p));
}
