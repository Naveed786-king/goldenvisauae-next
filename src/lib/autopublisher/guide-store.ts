// Guide card covers: saved words per post, the English cover file, and the cached language versions.
import fs from 'fs/promises';
import path from 'path';
import { prisma } from '@/lib/db';
import { getSetting } from '@/lib/settings';
import { savePublicFile, UPLOAD_ROOT } from '@/lib/upload';
import { getTranslation } from '@/lib/i18n/server';
import { translateTexts } from '@/lib/i18n/translate';
import { AutoConfig } from './config';
import { coverBrand } from './cover';
import { applyTexts, guideHash, guideOg, guideTexts, renderGuideCover, splitColon, type GuideSpec } from './guide-cover';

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
  const b = await coverBrand(cfg || ({ images: { showLogo: true, ribbonText: '' } } as AutoConfig));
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
  const url = await saveFile(cover, `${base}-guide-cover`, alt);
  const ogUrl = await saveFile(await guideOg(cover), `${base}-guide-cover-og`, alt);
  return { url, ogUrl };
}

const CACHE = path.join(UPLOAD_ROOT, 'media', 'covers');

/**
 * The cover drawn in another language: the post's own translated title when there is one, the other words
 * translated by the site's translator. Kept on disk; drawn again only when the words change.
 * Returns null when the post has no guide card.
 */
export async function localizedGuideCover(postId: string, locale: string): Promise<Buffer | null> {
  const spec = await getGuideSpec(postId);
  if (!spec) return null;
  const tr = await getTranslation<any>('post', postId, locale).catch(() => null);
  const title = String(tr?.title || '').trim();
  const src = splitColon(spec.title);
  const sub = src.rest || spec.subtitle;
  // the post's own translation of the title (split the same way) wins over translating the pieces
  let texts = guideTexts(spec, src.main, sub);
  let complete = true;
  try {
    texts = await translateTexts(texts, locale);
  } catch {
    complete = false; // the translator is not available now: draw in English, do not keep the file
  }
  const t = applyTexts(spec, texts);
  if (title) {
    const own = splitColon(title);
    t.main = own.main;
    if (own.rest) t.sub = own.rest;
  }
  const hash = guideHash(t, locale);
  const file = path.join(CACHE, locale, `${postId}-${hash}.webp`);
  const hit = await fs.readFile(file).catch(() => null);
  if (hit) return hit;
  const buf = await renderGuideCover(t.spec, t.main, t.sub, await brandFor(), locale);
  if (complete) {
    await fs.mkdir(path.dirname(file), { recursive: true }).catch(() => null);
    // older versions of this post's cover in this language are removed (only our own cache files)
    for (const old of await fs.readdir(path.dirname(file)).catch(() => [] as string[])) if (old.startsWith(`${postId}-`) && old !== path.basename(file)) await fs.unlink(path.join(path.dirname(file), old)).catch(() => null);
    await fs.writeFile(file, buf).catch(() => null);
  }
  return buf;
}
