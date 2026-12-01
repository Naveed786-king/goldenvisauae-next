// Guide card covers: saved words per post, the English cover file, and the cached language versions.
import fs from 'fs/promises';
import path from 'path';
import { prisma } from '@/lib/db';
import { getSetting } from '@/lib/settings';
import { savePublicFile, UPLOAD_ROOT } from '@/lib/upload';
import { getTranslation } from '@/lib/i18n/server';
import { translateTexts } from '@/lib/i18n/translate';
import { AutoConfig, getAutoConfig } from './config';
import { coverBrand } from './cover';
import { guideHash, guideOg, pointsFromTranslation, renderGuideCover, shortClause, splitColon, type GuideSpec } from './guide-cover';

const key = (postId: string) => `guidecover:${postId}`;

export async function saveGuideSpec(postId: string, spec: GuideSpec) {
  const value = JSON.stringify(spec);
  await prisma.setting.upsert({ where: { key: key(postId) }, update: { value }, create: { key: key(postId), value } });
}

export async function getGuideSpec(postId: string): Promise<GuideSpec | null> {
  const row = await prisma.setting.findUnique({ where: { key: key(postId) } }).catch(() => null);
  try {
    const v = row ? JSON.parse(row.value) : null;
    return v?.v === 1 ? v : null;
  } catch {
    return null;
  }
}

async function brandFor(cfg?: AutoConfig) {
  const site: any = await getSetting('site').catch(() => ({}));
  // the same ribbon and logo as the English cover
  const b = await coverBrand(cfg || (await getAutoConfig()));
  return { ...b, name: String(site?.name || 'Golden Visa UAE') };
}

async function saveFile(buf: Buffer, name: string, alt: string) {
  const saved = await savePublicFile(new File([new Uint8Array(buf)], `${name}.webp`, { type: 'image/webp' }));
  await prisma.media.create({ data: { filename: saved.filename, url: saved.url, mime: 'image/webp', size: saved.size, alt: alt.slice(0, 300) } }).catch(() => null);
  return saved.url;
}

/** The English cover (1600×900) and its Open Graph version, saved in Media. About a second, no AI. */
export async function makeGuideCover(spec: GuideSpec, base: string, alt: string, cfg: AutoConfig): Promise<{ url: string; ogUrl: string }> {
  const { main, rest } = splitColon(spec.title);
  const cover = await renderGuideCover(spec, main, rest || spec.subtitle, await brandFor(cfg), 'en');
  // the "guide-cover" marker goes first: long file names are shortened when saved
  const url = await saveFile(cover, `guide-cover-${base.slice(0, 32)}`, alt);
  const ogUrl = await saveFile(await guideOg(cover), `guide-cover-og-${base.slice(0, 29)}`, alt);
  return { url, ogUrl };
}

const CACHE = path.join(UPLOAD_ROOT, 'media', 'covers');

/**
 * The cover drawn in another language. The title, subtitle and the 5 key points come from the post's own
 * translation (the site's translation queue makes it; the same list items as the English cover), the few
 * labels ("At a glance", "Read more at"…) from the translator. The file is kept on disk only when the post
 * is really translated; until then the cover is drawn again on each request (so it switches by itself once
 * the translation is ready). Returns null when the post has no guide card.
 */
export async function localizedGuideCover(postId: string, locale: string): Promise<Buffer | null> {
  const spec = await getGuideSpec(postId);
  if (!spec) return null;
  const tr = await getTranslation<any>('post', postId, locale).catch(() => null);
  const src = splitColon(spec.title);
  let main = src.main;
  let sub = src.rest || spec.subtitle;
  let points = spec.points;
  let complete = false;
  if (tr?.title && tr?.content) {
    const own = splitColon(String(tr.title));
    main = own.main;
    sub = own.rest || (spec.subtitle ? shortClause(String(tr.excerpt || ''), 64) : '');
    const fromTr = pointsFromTranslation(spec, String(tr.content), '', locale);
    if (fromTr) {
      points = fromTr;
      complete = true;
    }
  }
  // small labels: translated (and remembered) by the site's translator; English when it is busy
  const labels = [spec.kicker, spec.listTitle, spec.readMore, ...spec.trust.map((t) => t.text)];
  let tl = labels;
  try {
    tl = await translateTexts(labels, locale);
  } catch {
    /* keep English labels */
  }
  if (tl.filter((x, i) => x !== labels[i]).length < Math.ceil(labels.length / 2)) complete = false;
  const local: GuideSpec = { ...spec, kicker: tl[0], listTitle: tl[1], readMore: tl[2], trust: spec.trust.map((t, i) => ({ ...t, text: tl[3 + i] || t.text })), points };
  const hash = guideHash(local, main, sub, locale);
  const file = path.join(CACHE, locale, `${postId}-${hash}.webp`);
  const hit = await fs.readFile(file).catch(() => null);
  if (hit) return hit;
  const buf = await renderGuideCover(local, main, sub, await brandFor(), locale);
  if (complete) {
    await fs.mkdir(path.dirname(file), { recursive: true }).catch(() => null);
    // older versions of this post's cover in this language are removed (only our own cache files)
    for (const old of await fs.readdir(path.dirname(file)).catch(() => [] as string[])) if (old.startsWith(`${postId}-`) && old !== path.basename(file)) await fs.unlink(path.join(path.dirname(file), old)).catch(() => null);
    await fs.writeFile(file, buf).catch(() => null);
  }
  return buf;
}
