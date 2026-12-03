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

/** Article HTML with the guide card placed in the middle, before a section heading */
export function withGuideFigure(content: string, post: { id: string; cover?: string | null; title?: string }, locale?: string): string {
  const src = guideImage(post, locale);
  if (!src || !content || content.includes('/covers/guide/')) return content;
  const fig = `<figure class="guide-card"><img src="${src}" alt="${esc(post.title || '')}" width="1600" height="900" loading="lazy" decoding="async"></figure>`;
  // in the middle of the article, just before the section heading closest to the halfway point
  // (not FAQ / conclusion); short articles: before the first section
  const heads = [...content.matchAll(/<h2[\s>][\s\S]*?<\/h2>/gi)].filter((m) => !/faq|frequently|question|conclusion|final|summary|bottom line/i.test(m[0].replace(/<[^>]+>/g, '')));
  if (heads.length) {
    const mid = content.length / 2;
    const pick = heads.length >= 3 ? heads.slice(1).reduce((a, b) => (Math.abs((b.index || 0) - mid) < Math.abs((a.index || 0) - mid) ? b : a)) : heads[0];
    const at = pick.index || 0;
    return content.slice(0, at) + fig + content.slice(at);
  }
  const qa = content.match(/<div class="quick-answer">[\s\S]*?<\/div>/i);
  if (qa && qa.index !== undefined) return content.slice(0, qa.index + qa[0].length) + fig + content.slice(qa.index + qa[0].length);
  return fig + content;
}

/** Same post list with each cover switched to its language version */
export function withLocalCovers<T extends { id: string; cover?: string | null }>(items: T[], locale?: string): T[] {
  if (!locale || locale === 'en') return items;
  return items.map((p) => (localised(p.cover) ? { ...p, cover: localCover(p, locale) } : p));
}
