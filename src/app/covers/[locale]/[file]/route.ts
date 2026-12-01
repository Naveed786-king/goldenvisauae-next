import { prisma } from '@/lib/db';
import { TRANSLATED_LOCALES } from '@/lib/i18n/config';
import { localizedGuideCover } from '@/lib/autopublisher/guide-store';

export const dynamic = 'force-dynamic';

// /covers/<locale>/<postId>.webp — the post's "Guide card" cover drawn in that language (Arabic mirrored).
// Posts without a guide card get their normal cover, so the address always shows a picture.
export async function GET(_req: Request, { params }: { params: Promise<{ locale: string; file: string }> }) {
  const { locale, file } = await params;
  const id = file.replace(/\.webp$/, '');
  if (!(TRANSLATED_LOCALES as string[]).includes(locale) || !/^[a-z0-9]{10,40}$/i.test(id)) return new Response('Not found', { status: 404 });
  try {
    const buf = await localizedGuideCover(id, locale);
    if (buf) return new Response(new Uint8Array(buf), { headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800', 'X-Content-Type-Options': 'nosniff' } });
    const post = await prisma.post.findUnique({ where: { id }, select: { cover: true } });
    if (post?.cover) return Response.redirect(new URL(post.cover, process.env.NEXT_PUBLIC_SITE_URL || 'https://goldenvisauae.ai'), 302);
  } catch {
    /* fall through */
  }
  return new Response('Not found', { status: 404 });
}
