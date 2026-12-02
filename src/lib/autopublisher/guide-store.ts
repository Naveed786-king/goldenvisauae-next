// Guide card covers: saved words per post, the English cover file, and the cached language versions.
import fs from 'fs/promises';
import path from 'path';
import { prisma } from '@/lib/db';
import { getSetting } from '@/lib/settings';
import { readStored, savePublicFile, UPLOAD_ROOT } from '@/lib/upload';
import { getTranslation } from '@/lib/i18n/server';
import { translateTexts } from '@/lib/i18n/translate';
import { AutoConfig, getAutoConfig } from './config';
import { coverBrand } from './cover';
import { composeCover } from './cover-design';
import { bannerText, guideHash, guideOg, pointsFromTranslation, renderGuideCover, shortClause, splitColon, type GuideSpec } from './guide-cover';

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

/** "At a glance", "Read more at" and the 3 trust items in every website language */
const LABELS: Record<string, [string, string, string[]]> = {
  ar: ['نظرة سريعة', 'اقرأ المزيد على', ['إرشاد خطوة بخطوة', 'رسوم واضحة', 'دعم عبر واتساب']],
  ru: ['Коротко', 'Подробнее на', ['Пошаговое сопровождение', 'Прозрачные сборы', 'Поддержка в WhatsApp']],
  tr: ['Bir bakışta', 'Devamını okuyun', ['Adım adım rehberlik', 'Net ücretler', 'WhatsApp desteği']],
  zh: ['要点一览', '阅读更多', ['逐步指导', '费用透明', 'WhatsApp支持']],
  fr: ['En bref', 'Lire la suite sur', ['Accompagnement pas à pas', 'Frais clairs', 'Assistance WhatsApp']],
  de: ['Auf einen Blick', 'Mehr lesen auf', ['Schritt-für-Schritt-Begleitung', 'Klare Gebühren', 'WhatsApp-Support']],
  es: ['De un vistazo', 'Lee más en', ['Guía paso a paso', 'Tarifas claras', 'Soporte por WhatsApp']],
  ro: ['Pe scurt', 'Citește mai mult pe', ['Îndrumare pas cu pas', 'Taxe clare', 'Asistență pe WhatsApp']],
  hi: ['एक नज़र में', 'और पढ़ें', ['चरण-दर-चरण मार्गदर्शन', 'स्पष्ट शुल्क', 'व्हाट्सऐप सहायता']],
  ur: ["ایک نظر میں", "مزید پڑھیں", ["قدم بہ قدم رہنمائی", "واضح فیس", "واٹس ایپ سپورٹ"]],
  fa: ["در یک نگاه", "بیشتر بخوانید در", ["راهنمایی گام به گام", "هزینه‌های شفاف", "پشتیبانی واتس‌اپ"]],
  it: ["In breve", "Leggi di più su", ["Assistenza passo dopo passo", "Costi chiari", "Supporto WhatsApp"]],
  pt: ["Em resumo", "Leia mais em", ["Orientação passo a passo", "Taxas claras", "Suporte por WhatsApp"]],
  nl: ["In één oogopslag", "Lees meer op", ["Stap-voor-stap begeleiding", "Duidelijke kosten", "WhatsApp-ondersteuning"]],
  pl: ["W skrócie", "Czytaj więcej na", ["Pomoc krok po kroku", "Jasne opłaty", "Wsparcie przez WhatsApp"]],
  id: ["Sekilas", "Baca selengkapnya di", ["Panduan langkah demi langkah", "Biaya transparan", "Dukungan WhatsApp"]],
  ja: ["ひと目でわかる", "詳しくはこちら", ["ステップごとのサポート", "明確な料金", "WhatsAppサポート"]],
  ko: ["한눈에 보기", "자세히 보기", ["단계별 안내", "투명한 비용", "WhatsApp 지원"]],
  bn: ["এক নজরে", "আরও পড়ুন", ["ধাপে ধাপে নির্দেশনা", "স্পষ্ট ফি", "হোয়াটসঅ্যাপ সহায়তা"]],
  uk: ["Коротко", "Детальніше на", ["Супровід крок за кроком", "Прозорі збори", "Підтримка у WhatsApp"]],
  kk: ["Қысқаша", "Толығырақ", ["Қадамдық көмек", "Ашық төлемдер", "WhatsApp қолдауы"]],
};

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
  const tr = locale === 'en' ? null : await getTranslation<any>('post', postId, locale).catch(() => null);
  const src = splitColon(spec.title);
  let main = src.main;
  let sub = src.rest || spec.subtitle;
  let points = spec.points;
  let complete = false;
  if (locale === 'en') complete = true;
  else if (tr?.title && tr?.content) {
    const own = splitColon(String(tr.title));
    main = own.main;
    sub = own.rest || (spec.subtitle ? shortClause(String(tr.excerpt || ''), locale === 'zh' ? 32 : 64) : '');
    const fromTr = pointsFromTranslation(spec, String(tr.content), '', locale);
    if (fromTr) {
      points = fromTr;
      complete = true;
    }
  }
  // the fixed labels are built in (instant, always right); the category comes from the post's translation
  const L = LABELS[locale];
  let kicker = locale === 'en' ? spec.kicker : String(tr?.category || '').trim();
  if (!kicker) {
    kicker = (await translateTexts([spec.kicker], locale).catch(() => [spec.kicker]))[0] || spec.kicker;
    if (kicker === spec.kicker) complete = false;
  }
  const local: GuideSpec = L
    ? { ...spec, kicker, listTitle: L[0], readMore: L[1], trust: spec.trust.map((t, i) => ({ ...t, text: L[2][i] || t.text })), points }
    : { ...spec, kicker, points };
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

/** Keeps a drawn picture on disk once its words are really in that language (old versions removed) */
async function cached(dir: string, postId: string, hash: string, complete: boolean, draw: () => Promise<Buffer>): Promise<Buffer> {
  const file = path.join(CACHE, dir, `${postId}-${hash}.webp`);
  const hit = await fs.readFile(file).catch(() => null);
  if (hit) return hit;
  const buf = await draw();
  if (complete) {
    await fs.mkdir(path.dirname(file), { recursive: true }).catch(() => null);
    for (const old of await fs.readdir(path.dirname(file)).catch(() => [] as string[])) if (old.startsWith(`${postId}-`) && old !== path.basename(file)) await fs.unlink(path.join(path.dirname(file), old)).catch(() => null);
    await fs.writeFile(file, buf).catch(() => null);
  }
  return buf;
}

/**
 * The photo banner (featured image) in another language: the same photo, the post's translated title, and the
 * cards and icon bar from the built-in word list. Null when the post has no banner words saved.
 */
export async function localizedBanner(postId: string, locale: string): Promise<Buffer | null> {
  const spec = await getGuideSpec(postId);
  if (!spec?.banner?.photo) return null;
  const tr = await getTranslation<any>('post', postId, locale).catch(() => null);
  const title = String(tr?.title || spec.title);
  const sub = splitColon(title).rest ? '' : shortClause(String(tr?.excerpt || ''), locale === 'zh' ? 24 : 48);
  const words = bannerText(spec.banner, title, sub, locale);
  const hash = guideHash(words, locale, spec.banner.photo);
  return cached(path.join('banner', locale), postId, hash, !!tr?.title, async () => {
    const photo = await readStored(spec.banner!.photo.replace(/^\/uploads\//, ''));
    if (!photo) throw new Error('banner photo missing');
    return composeCover(photo, words, await brandFor(), 1600, 900, { locale, visaCard: words.visaCard });
  });
}
