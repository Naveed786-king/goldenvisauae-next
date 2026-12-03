import { getGuideSpec } from '@/lib/autopublisher/guide-store';
import { bannerFromLibrary } from '@/lib/autopublisher/images';
import { ok, fail, refreshSite } from '@/lib/api';
import { requireAdmin } from '@/lib/auth';
import { getAutoConfig, publicConfig, saveAutoConfig, PROVIDERS, ProviderId } from '@/lib/autopublisher/config';
import { getStatus } from '@/lib/autopublisher/status';
import { testProvider } from '@/lib/autopublisher/ai';
import { autoLog } from '@/lib/autopublisher/log';
import { producePicture } from '@/lib/autopublisher/images';
import { prisma } from '@/lib/db';
import { guideSpecFrom } from '@/lib/autopublisher/guide-cover';
import { makeGuideCover, saveGuideSpec } from '@/lib/autopublisher/guide-store';
import { isGuideCover } from '@/lib/cover-url';
import { slugify } from '@/lib/autopublisher/text';


export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/** Settings (keys masked) + live status */
export async function GET() {
  if (!(await requireAdmin())) return fail('Admins only', 403);
  const cfg = await getAutoConfig();
  return ok({ config: publicConfig(cfg), status: await getStatus(cfg), providers: PROVIDERS });
}

/** Save settings. Masked keys sent back keep the stored key. */
export async function PUT(req: Request) {
  const s = await requireAdmin();
  if (!s) return fail('Admins only', 403);
  const body = await req.json().catch(() => null);
  if (!body?.config || typeof body.config !== 'object') return fail('Invalid data');
  const before = await getAutoConfig();
  const next = await saveAutoConfig(body.config);
  if (before.enabled !== next.enabled) await autoLog('info', `Publisher switched ${next.enabled ? 'ON' : 'OFF'} by ${s.email}`);
  return ok({ config: publicConfig(next), status: await getStatus(next) });
}

/** Actions: test a provider, pause, resume */
export async function POST(req: Request) {
  const s = await requireAdmin();
  if (!s) return fail('Admins only', 403);
  const body = await req.json().catch(() => ({}));
  const action = String(body?.action || '');

  if (action === 'test') {
    const id = String(body.provider || '') as ProviderId;
    if (!PROVIDERS.some((p) => p.id === id)) return fail('Unknown provider');
    try {
      const r = await testProvider(id);
      await autoLog('info', `Test ${id} OK (${r.model}, ${r.ms} ms)`);
      return ok(r);
    } catch (e: any) {
      await autoLog('warn', `Test ${id} failed: ${e?.message || e}`);
      return fail(e?.message || 'Test failed', 400);
    }
  }

  if (action === 'testPicture') {
    try {
      const cfg = await getAutoConfig();
      const t = Date.now();
      // a title (and optionally the admin's own picture idea) — the same steps as for a real article:
      // library photo match, AI photo editor scenes, generation and all quality checks
      const title = String(body.title || 'UAE Golden Visa for families').slice(0, 200);
      const idea = String(body.idea || '').trim().slice(0, 400);
      const r = await producePicture(
        { kind: 'cover', purpose: `cover picture for "${title}"`, idea: idea || undefined, alt: `${title} — test picture` },
        { topic: title, focusKeyword: title.toLowerCase(), variant: Math.floor(Math.random() * 1000), summary: idea },
        cfg,
      );
      return r.ok ? ok({ ...r, ms: Date.now() - t }) : fail(`Picture failed the checks: ${(r as { reason: string }).reason}`);
    } catch (e: any) {
      return fail(e?.message || 'Picture test failed');
    }
  }

  if (action === 'refreshGuides') {
    // rebuild the guide card words (whole points from the article's headings) for posts with a photo banner
    try {
      const posts = await prisma.post.findMany({ where: { status: 'published', cover: { contains: 'gvpro-' } }, orderBy: { publishedAt: 'desc' }, take: 400 });
      let n = 0;
      for (const p of posts) {
        const old = await getGuideSpec(p.id);
        const qa = p.content.match(/<div class="quick-answer">[\s\S]*?<p>(?!<strong>)([\s\S]*?)<\/p>/i)?.[1] || '';
        const spec = guideSpecFrom({ title: p.title, category: p.category, excerpt: p.excerpt || '', quickAnswer: qa, contentHtml: p.content.replace(/<div class="quick-answer">[\s\S]*?<\/div>/i, '') });
        await saveGuideSpec(p.id, { ...spec, banner: old?.banner });
        n++;
      }
      refreshSite();
      return ok({ refreshed: n });
    } catch (e: any) {
      return fail(e?.message || 'Refresh failed');
    }
  }
  if (action === 'bannerCovers') {
    // published posts that still show the temporary guide card as their featured image get the photo banner
    // (photo from our library + their own title and words); the guide card then shows inside the article
    try {
      const cfg = await getAutoConfig();
      const where: any = body.slug ? { slug: String(body.slug) } : { status: 'published', cover: { contains: 'guide-cover' } };
      const posts = await prisma.post.findMany({ where, orderBy: { publishedAt: 'desc' }, take: Math.min(30, Number(body.limit) || 8) });
      const done: string[] = [];
      let i = 0;
      for (const p of posts) {
        const res = await bannerFromLibrary({ title: p.title, content: p.content, excerpt: p.excerpt, slug: p.slug }, cfg, Date.now() + i++);
        if (!res || !res.ok) continue;
        let spec = await getGuideSpec(p.id);
        if (!spec) {
          const qa = p.content.match(/<div class="quick-answer">[\s\S]*?<p>(?!<strong>)([\s\S]*?)<\/p>/i)?.[1] || '';
          spec = guideSpecFrom({ title: p.title, category: p.category, excerpt: p.excerpt || '', quickAnswer: qa, contentHtml: p.content.replace(/<div class="quick-answer">[\s\S]*?<\/div>/i, '') });
        }
        await saveGuideSpec(p.id, { ...spec, banner: res.banner });
        await prisma.post.update({ where: { id: p.id }, data: { cover: res.url } });
        done.push(p.slug);
      }
      refreshSite();
      await autoLog('info', `Photo banner covers made for ${done.length} post(s) by ${s.email}`);
      return ok({ done, left: await prisma.post.count({ where: { status: 'published', cover: { contains: 'guide-cover' } } }) });
    } catch (e: any) {
      return fail(e?.message || 'Banner covers failed');
    }
  }
  if (action === 'guideCovers') {
    // older posts get a Guide card cover too (drawn from their own text, in every language). Their old
    // cover file stays in Media. One post (slug) or the next `limit` posts without a guide card.
    try {
      const cfg = await getAutoConfig();
      const where: any = body.slug ? { slug: String(body.slug) } : { status: 'published' };
      const posts = (await prisma.post.findMany({ where, orderBy: { publishedAt: 'desc' }, take: 400 })).filter((p) => body.slug || !isGuideCover(p.cover)).slice(0, Math.min(50, Number(body.limit) || 10));
      const done: string[] = [];
      for (const p of posts) {
        const qa = p.content.match(/<div class="quick-answer">[\s\S]*?<p>(?!<strong>)([\s\S]*?)<\/p>/i)?.[1] || '';
        const spec = guideSpecFrom({ title: p.title, category: p.category, excerpt: p.excerpt || '', quickAnswer: qa, contentHtml: p.content.replace(/<div class="quick-answer">[\s\S]*?<\/div>/i, '') });
        const made = await makeGuideCover(spec, slugify(p.slug, 40), `${p.title} — ${spec.points.map((x) => x.text).slice(0, 2).join(', ')}`.slice(0, 250), cfg);
        await saveGuideSpec(p.id, spec);
        await prisma.post.update({ where: { id: p.id }, data: { cover: made.url } });
        done.push(p.slug);
      }
      refreshSite();
      await autoLog('info', `Guide card covers made for ${done.length} post(s) by ${s.email}`);
      return ok({ done, left: body.slug ? 0 : (await prisma.post.count({ where: { status: 'published' } })) - (await prisma.post.count({ where: { status: 'published', cover: { contains: 'guide-cover' } } })) });
    } catch (e: any) {
      return fail(e?.message || 'Guide covers failed');
    }
  }

  if (action === 'pause') {
    const hours = Math.min(24 * 30, Math.max(1, Number(body.hours) || 24));
    const next = await saveAutoConfig({ pausedUntil: new Date(Date.now() + hours * 3_600_000).toISOString() } as any);
    await autoLog('info', `Paused for ${hours} h by ${s.email}`);
    return ok({ config: publicConfig(next), status: await getStatus(next) });
  }

  if (action === 'resume') {
    const next = await saveAutoConfig({ pausedUntil: '' } as any);
    await autoLog('info', `Resumed by ${s.email}`);
    return ok({ config: publicConfig(next), status: await getStatus(next) });
  }

  return fail('Unknown action');
}
