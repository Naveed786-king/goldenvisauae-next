import { prisma } from '@/lib/db';
import { TRANSLATED_LOCALES } from '@/lib/i18n/config';
import { localizedBanner, localizedGuideCover } from '@/lib/autopublisher/guide-store';

export const dynamic = 'force-dynamic';

const webp = (buf: Buffer) => new Response(new Uint8Array(buf), { headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800', 'X-Content-Type-Options': 'nosniff' } });

// /covers/<locale>/<postId>.webp        featured image in that language (photo banner, or the guide card)
// /covers/guide/<locale>/<postId>.webp  the guide card shown inside the article (also /covers/guide/en/…)
export async function GET(_req: Request, { params }: { params: Promise<{ parts: string[] }> }) {
  const parts = (await params).parts || [];
  const inside = parts[0] === 'guide';
  const [locale, file] = inside ? parts.slice(1) : parts;
  const id = String(file || '').replace(/\.webp$/, '');
  const okLocale = (TRANSLATED_LOCALES as string[]).includes(locale) || (inside && locale === 'en');
  if (!okLocale || !/^[a-z0-9]{10,40}$/i.test(id)) return new Response('Not found', { status: 404 });
  try {
    if (inside) {
      const buf = await localizedGuideCover(id, locale);
      if (buf) return webp(buf);
    } else {
      const buf = (await localizedBanner(id, locale)) || (await localizedGuideCover(id, locale));
      if (buf) return webp(buf);
      const post = await prisma.post.findUnique({ where: { id }, select: { cover: true } });
      if (post?.cover) return Response.redirect(new URL(post.cover, process.env.NEXT_PUBLIC_SITE_URL || 'https://goldenvisauae.ai'), 302);
    }
  } catch {
    /* fall through */
  }
  return new Response('Not found', { status: 404 });
}
