// "Guide card" covers (layout after the admin's reference, dubaigoldenvisa.ai/blog): cream and gold, the title
// with a gold italic accent, a white card with 5 numbered key points (each with its own icon) and a dark trust
// bar. Drawn entirely by the website (no AI picture), so a cover takes about a second, every word is exact,
// and the same cover can be drawn in every website language (Arabic mirrored right-to-left).
import path from 'path';
import crypto from 'crypto';
import sharp, { type OverlayOptions } from 'sharp';
import { COVER_ICONS, iconSvg, type CoverBrand } from './cover-design';
import { guaranteeFound, stripHtml } from './text';

// src: where the point came from in the article (so the same point can be taken from a translation)
export type GuidePoint = { text: string; icon: string; src?: { t: 'li' | 'qa' | 'h2'; n: number } };
export type GuideSpec = {
  v: 1;
  kicker: string; // category pill, e.g. "Golden Visa"
  title: string; // the article title (split into a dark part and a gold italic accent when drawn)
  subtitle: string;
  listTitle: string; // heading of the white card, e.g. "At a glance"
  points: GuidePoint[]; // 3-5
  trust: GuidePoint[]; // 3 items in the dark bar
  readMore: string; // "Read more at"
  motif: 'chart' | 'coin';
  banner?: BannerSpec; // set when the featured image is the photo banner (this card then goes inside the article)
};

// ---------------------------------------------------------------- words (no AI: instant and never times out)

const ICON_RULES: [RegExp, string][] = [
  [/salary|income|earn|wage|راتب|зарплат|maaş|salaire|gehalt|sueldo|salariu|वेतन|工资/i, 'money'],
  [/propert|villa|apartment|real estate|house|home|title deed|off-plan|عقار|недвиж|mülk|immobil|propied|imobil|संपत्ति|房产/i, 'home'],
  [/invest|capital|fund|deposit|استثمار|инвест|yatırım|投资/i, 'investment'],
  [/famil|spouse|wife|husband|child|parent|dependent|sponsor.*(family|child)|عائل|семь|aile|famil|परिवार|家庭/i, 'family'],
  [/student|graduat|universit|school|grade|gpa|academ|طالب|студент|öğrenci|étudiant|छात्र|学生/i, 'graduation'],
  [/doctor|medical|health|nurse|clinic|hospital|طبيب|врач|doktor|médecin|arzt|डॉक्टर|医生/i, 'medical'],
  [/fee|cost|price|aed|dirham|budget|رسوم|стоимост|ücret|frais|kosten|शुल्क|费用/i, 'calculator'],
  [/document|passport|certificate|paper|proof|attest|statement|وثيق|докум|belge|document|दस्तावेज़|文件/i, 'document'],
  [/year|month|day|valid|renew|deadline|within|duration|سنوات|лет|yıl|ans|jahre|वर्ष|年/i, 'calendar'],
  [/apply|application|submit|step|process|portal|طلب|заявк|başvuru|demande|antrag|आवेदन|申请/i, 'checklist'],
  [/government|ministry|icp|gdrfa|authority|official|federal|حكوم|правитель|hükümet|gouvernement|सरकार|政府/i, 'government'],
  [/business|company|entrepreneur|licen[cs]e|trade|startup|أعمال|бизнес|şirket|entreprise|व्यवसाय|企业/i, 'briefcase'],
  [/travel|abroad|outside the uae|entry|airport|flight|سفر|путеш|seyahat|voyage|यात्रा|旅行/i, 'plane'],
  [/law|legal|rule|regulation|court|قانون|закон|kanun|loi|gesetz|कानून|法律/i, 'legal'],
  [/insurance|protect|secure|safe|تأمين|страхов|sigorta|assurance|बीमा|保险/i, 'shield'],
  [/talent|artist|athlete|creative|scientist|influencer|موهب|талант|yetenek|प्रतिभा|人才/i, 'talent'],
  [/retire|pension|تقاعد|пенси|emekli|retraite|सेवानिवृत्त|退休/i, 'retire'],
  [/approv|eligib|qualif|criteria|requirement|accept|أهلي|требован|şart|critère|पात्रता|资格/i, 'verified'],
  [/time|wait|processing|fast|quick|hours|weeks|وقت|срок|süre|délai|समय|时间/i, 'clock'],
  [/support|help|consult|advice|whatsapp|دعم|поддерж|destek|सहायता|支持/i, 'support'],
  [/visa|residen|id card|emirates id|إقامة|виз|vize|visa|वीज़ा|签证/i, 'id-card'],
];
const FALLBACK_ICONS = ['check', 'document', 'calendar', 'shield', 'checklist'];

/** One fitting icon for a key point (by its words), never the same icon twice in a row if avoidable */
export function iconFor(text: string, used: string[] = []): string {
  const hits = ICON_RULES.filter(([re]) => re.test(text)).map(([, n]) => n);
  return hits.find((n) => !used.includes(n)) || hits[0] || FALLBACK_ICONS.find((n) => !used.includes(n)) || 'check';
}

// plain text; a leading bullet or list number ("•", "1.", "2)") is removed, a year like "2026 rules" is kept
const clean = (s: string) => stripHtml(String(s || '')).replace(/\s+/g, ' ').trim().replace(/^(?:[\-–—•*·]+\s*|\d{1,2}[.)]\s+)/, '').trim();

/** A key point short enough for the card: the first clause when it is long enough, else cut at a word */
export function shortPoint(s: string, max = 58): string {
  // "Step 1: Secure financing — get a mortgage from…" → "Secure financing"
  let t = clean(s).replace(/^(step|stage|phase)\s*\d+\s*[:.)\-–—]\s*/i, '').replace(/^\d+[.)]\s*/, '').replace(/[.;:]+$/, '');
  if (t.length <= max) return t;
  // the first complete clause that fits; never a sentence chopped in the middle ("… AED 3 million with a")
  const cjk = /[\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/.test(t);
  for (const part of t.split(/\s+[—–]\s+|:\s+|;\s+|\.\s+|,\s+(?=(?:and|but|or|so|which|with|while)\b)|\s+-\s+|[，；：。、—]/)) {
    const c = part.replace(/[,;:.，；：。]+$/, '').trim();
    if (c.length >= (cjk ? 5 : 12) && c.length <= max && (cjk || /\s/.test(c))) return c;
  }
  const comma = t.split(/,\s+/)[0].trim();
  if (comma.length >= 12 && comma.length <= max) return comma;
  // "Submit your documents to the DLD and pay the fees" → "Submit your documents to the DLD"
  const lead = t.split(/\s+(?:and|with|from|so that|to ensure|before|after|including|и|та|і|ve|ile|et|und|y|e|en|dan|i|și|oraz|و|और|اور|এবং|және)\s+/i)[0].trim();
  if (lead.length >= 16 && lead.length <= max && lead.split(/\s+/).length >= 3) return lead;
  return ''; // too long to show whole: leave it off the card
}

const safe = (s: string) => !guaranteeFound(s).length && !/\b(guarantee|100%|instant approval|cheapest|best price)\b/i.test(s);

/** The cover's words, taken from the finished article itself (its lists, quick answer and headings) */
export function guideSpecFrom(a: { title: string; category?: string; excerpt?: string; quickAnswer?: string; contentHtml?: string; focusKeyword?: string }): GuideSpec {
  const src = articleParts(a.contentHtml || '', a.quickAnswer || '');
  const cand: { text: string; src: { t: 'li' | 'qa' | 'h2'; n: number } }[] = [];
  // the article's own section headings first (short and complete), then list items, the quick answer last
  src.h2.forEach((h, n) => {
    const t = clean(h);
    if (t && !/\?$/.test(t) && !/^(what|who|how|why|when|where|which|is|are|can|do|does|faq|frequently|conclusion|final|summary|how we can help)\b/i.test(t)) cand.push({ text: t, src: { t: 'h2', n } });
  });
  // list items are short facts; at most 2 from each section so the card covers the whole article
  const perSection = new Map<number, number>();
  src.li.forEach((li, n) => {
    const t = clean(li.text);
    const used = perSection.get(li.section) || 0;
    if (t.length >= 12 && !/\?$/.test(t) && used < 2) {
      perSection.set(li.section, used + 1);
      cand.push({ text: t, src: { t: 'li', n } });
    }
  });
  src.qa.forEach((q, n) => q.length >= 20 && cand.push({ text: q, src: { t: 'qa', n } }));
  const points: GuidePoint[] = [];
  const seen = new Set<string>();
  for (const c of cand) {
    const text = shortPoint(c.text);
    const key = text.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 24);
    if (!text || text.length < 10 || seen.has(key) || !safe(text)) continue;
    seen.add(key);
    points.push({ text, icon: iconFor(text, points.map((p) => p.icon)), src: c.src });
    if (points.length === 5) break;
  }
  const { rest } = splitColon(a.title);
  const sub = rest || shortClause(a.excerpt || '', 64);
  return {
    v: 1,
    kicker: shortPoint(a.category || 'Golden Visa', 28),
    title: clean(a.title),
    subtitle: safe(sub) ? sub : '',
    listTitle: 'At a glance',
    points,
    trust: [
      { text: 'Step-by-step guidance', icon: 'checklist' },
      { text: 'Clear fees', icon: 'calculator' },
      { text: 'WhatsApp support', icon: 'support' },
    ],
    readMore: 'Read more at',
    motif: /fee|cost|salary|price|invest|budget|income/i.test(a.title) ? 'chart' : 'coin',
  };
}

/** List items (with their section), quick-answer sentences and headings of an article, in order */
export function articleParts(html: string, quickAnswer: string) {
  const li: { text: string; section: number }[] = [];
  html.split(/(?=<h2[\s>])/i).forEach((sec, section) => {
    for (const m of sec.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)) li.push({ text: clean(m[1]), section });
  });
  const qa = clean(quickAnswer).split(/(?<=[.!。！؟])\s*/).map((x) => x.trim()).filter(Boolean);
  const h2 = [...html.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/gi)].map((m) => clean(m[1]));
  return { li, qa, h2 };
}

/** The same key points taken from a translated article (same list item / sentence / heading) */
export function pointsFromTranslation(spec: GuideSpec, html: string, quickAnswer: string, locale: string): GuidePoint[] | null {
  // a saved post keeps its quick answer inside the content (<div class="quick-answer">…<p>text</p></div>)
  const qaHtml = html.match(/<div class="quick-answer">[\s\S]*?<p>(?!<strong>)([\s\S]*?)<\/p>/i)?.[1] || '';
  const parts = articleParts(html.replace(/<div class="quick-answer">[\s\S]*?<\/div>/i, ''), quickAnswer || qaHtml);
  const max = locale === 'zh' || locale === 'ja' ? 30 : 62;
  const out: GuidePoint[] = [];
  for (const p of spec.points) {
    if (!p.src) return null;
    const raw = p.src.t === 'li' ? parts.li[p.src.n]?.text : p.src.t === 'qa' ? parts.qa[p.src.n] : parts.h2[p.src.n];
    if (!raw) return null;
    // a translated heading may have turned into a question: keep the statement after it
    const text = /[?？؟]/.test(raw) ? raw.split(/[?？؟]\s*/).filter(Boolean).pop() || raw : raw;
    const short = shortPoint(text, max);
    if (!short) continue; // a translated line too long to show whole is left off, never cut
    out.push({ ...p, text: short });
  }
  return out;
}

/** The first sentence or clause when it fits; never a sentence cut in the middle */
export function shortClause(s: string, max = 64): string {
  const t = clean(s);
  const sentence = t.split(/(?<=[.!?。！؟])\s+/)[0].replace(/[.。]$/, '');
  if (sentence.length <= max) return sentence;
  const clause = sentence.split(/(?<=[,;:،，])\s*|\s+[—–]\s+/)[0].replace(/[,;:،，]$/, '');
  return clause.length >= 16 && clause.length <= max ? clause : '';
}

/** "Main title: the angle" → main + rest (the angle becomes the subtitle) */
export function splitColon(title: string): { main: string; rest: string } {
  const t = clean(title);
  const m = t.match(/^(.{6,}?)\s*(?:[:|–—]\s+|[：︰]\s*)(.{4,})$/);
  if (m) return { main: m[1].trim(), rest: m[2].trim() };
  // "What does X offer? Real benefits and costs" → the question is the title, the rest the subtitle
  const q = t.match(/^(.{12,}?[?？؟])\s+(.{6,})$/);
  return q ? { main: q[1].trim(), rest: q[2].trim() } : { main: t, rest: '' };
}

/** The title as a dark part and a gold italic accent (the last words), like the reference covers */
export function splitAccent(main: string, locale: string): { dark: string; accent: string } {
  const t = main.trim();
  if (locale === 'zh' || locale === 'ja') {
    if (t.length < 8) return { dark: t, accent: '' };
    // cut after a natural break (年 的 者 与 和 、) close to the middle, never inside a word like 房产
    const target = t.length * 0.5;
    let cut = Math.round(t.length * 0.55);
    let best = Infinity;
    for (let i = 3; i < t.length - 2; i++) if (/[年的者与和、：:のとはでへ]/.test(t[i - 1]) && Math.abs(i - target) < best) (best = Math.abs(i - target)), (cut = i);
    const v = Math.max(t.indexOf('黄金签证'), t.indexOf('ゴールデンビザ'));
    if (v > 2 && Math.abs(v - target) < best) cut = v;
    return { dark: t.slice(0, cut), accent: t.slice(cut) };
  }
  const words = t.split(/\s+/);
  if (words.length < 4) return { dark: t, accent: '' };
  // accent = the last ~40% of the characters, at least 2 words, never a lone short word at the start
  let k = words.length - 2;
  while (k > 2 && words.slice(k).join(' ').length < t.length * 0.38) k--;
  return { dark: words.slice(0, k).join(' '), accent: words.slice(k).join(' ') };
}

/** Text items to translate, in a fixed order (so the translations map back) */
export function guideTexts(spec: GuideSpec, main: string, sub: string): string[] {
  return [spec.kicker, main, sub, spec.listTitle, spec.readMore, ...spec.points.map((p) => p.text), ...spec.trust.map((p) => p.text)];
}
export function applyTexts(spec: GuideSpec, t: string[]): { spec: GuideSpec; main: string; sub: string } {
  const n = spec.points.length;
  return {
    main: t[1],
    sub: t[2],
    spec: {
      ...spec,
      kicker: t[0],
      listTitle: t[3],
      readMore: t[4],
      points: spec.points.map((p, i) => ({ ...p, text: t[5 + i] || p.text })),
      trust: spec.trust.map((p, i) => ({ ...p, text: t[5 + n + i] || p.text })),
    },
  };
}

export const guideHash = (...parts: unknown[]) => crypto.createHash('sha1').update(JSON.stringify(parts)).digest('hex').slice(0, 10);

// ---------------------------------------------------------------- drawing

const FONT_DIR = path.join(process.cwd(), 'assets', 'fonts');
type Font = { file: string; name: string };
const f = (file: string, name: string): Font => ({ file: path.join(FONT_DIR, file), name });
type Fonts = { head: Font; accent: Font; text: Font; label: Font };

/** Fonts that can write this language (the site's own Inter/Cormorant for Latin and Cyrillic) */
function fontsFor(locale: string): Fonts {
  if (locale === 'ar' || locale === 'fa' || locale === 'ur') return { head: f('GV-Arabic-SemiBold.ttf', 'GVArabic,'), accent: f('GV-Arabic-SemiBold.ttf', 'GVArabic,'), text: f('GV-Arabic-Medium.ttf', 'GVArabicText,'), label: f('GV-Arabic-SemiBold.ttf', 'GVArabic,') };
  if (locale === 'hi') return { head: f('GV-Hindi-SemiBold.ttf', 'GVHindi,'), accent: f('GV-Hindi-SemiBold.ttf', 'GVHindi,'), text: f('GV-Hindi-Medium.ttf', 'GVHindiText,'), label: f('GV-Hindi-SemiBold.ttf', 'GVHindi,') };
  if (locale === 'zh') return { head: f('GV-Chinese-SemiBold.ttf', 'GVChinese,'), accent: f('GV-Chinese-SemiBold.ttf', 'GVChinese,'), text: f('GV-Chinese-SemiBold.ttf', 'GVChinese,'), label: f('GV-Chinese-SemiBold.ttf', 'GVChinese,') };
  if (locale === 'ja') return { head: f('GV-Japanese-SemiBold.ttf', 'GVJapanese,'), accent: f('GV-Japanese-SemiBold.ttf', 'GVJapanese,'), text: f('GV-Japanese-SemiBold.ttf', 'GVJapanese,'), label: f('GV-Japanese-SemiBold.ttf', 'GVJapanese,') };
  if (locale === 'ko') return { head: f('GV-Korean-SemiBold.ttf', 'GVKorean,'), accent: f('GV-Korean-SemiBold.ttf', 'GVKorean,'), text: f('GV-Korean-SemiBold.ttf', 'GVKorean,'), label: f('GV-Korean-SemiBold.ttf', 'GVKorean,') };
  if (locale === 'bn') return { head: f('GV-Bengali-SemiBold.ttf', 'GVBengali,'), accent: f('GV-Bengali-SemiBold.ttf', 'GVBengali,'), text: f('GV-Bengali-Medium.ttf', 'GVBengaliText,'), label: f('GV-Bengali-SemiBold.ttf', 'GVBengali,') };
  return { head: f('Inter-SemiBold.ttf', 'GVSans,'), accent: f('GV-Serif-Italic.ttf', 'GVSerifItalic, Italic'), text: f('Inter-Medium.ttf', 'GVSansText,'), label: f('Inter-SemiBold.ttf', 'GVSans,') };
}

const esc = (s: string) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
type Txt = { buf: Buffer; width: number; height: number };

/** Text as a transparent PNG; shrinks until it fits maxWidth (and maxHeight when wrapping) */
async function text(t: string, font: Font, size: number, color: string, maxWidth: number, o: { align?: 'left' | 'right' | 'centre'; wrap?: boolean; maxHeight?: number; spacing?: number; minSize?: number; lineSpacing?: number } = {}): Promise<Txt> {
  let s = size;
  const min = o.minSize ?? Math.round(size * 0.55);
  for (;;) {
    const sp = o.spacing ? ` letter_spacing="${Math.round(o.spacing * s * 1024)}"` : '';
    const buf = await sharp({
      text: {
        text: `<span foreground="${color}"${sp}>${esc(t)}</span>`,
        font: `${font.name} ${s}`,
        fontfile: font.file,
        rgba: true,
        dpi: 72,
        align: o.align || 'left',
        spacing: o.lineSpacing ? Math.round(s * o.lineSpacing) : undefined,
        ...(o.wrap ? { width: Math.round(maxWidth), wrap: 'word-char' as const } : {}),
      },
    })
      .png()
      .toBuffer();
    const m = await sharp(buf).metadata();
    const w = m.width || 0;
    const h = m.height || 0;
    if ((w <= maxWidth && (!o.maxHeight || h <= o.maxHeight)) || s <= min) {
      if (w > maxWidth) return { buf: await sharp(buf).resize({ width: Math.round(maxWidth) }).png().toBuffer(), width: Math.round(maxWidth), height: Math.round(h * (maxWidth / w)) };
      return { buf, width: w, height: h };
    }
    s = Math.max(min, Math.round(s * 0.92));
  }
}

/** Places an svg icon at x,y */
const icon = (name: string, x: number, y: number, size: number, color: string, stroke = 1.8) => iconSvg(name in COVER_ICONS ? name : 'check', size, color, stroke).replace('<svg ', `<svg x="${x}" y="${y}" `);

/**
 * Draws a guide card cover. `main` is the (translated) title without the part after a colon; `sub` the
 * subtitle. 1600×900; everything mirrors for right-to-left languages.
 */
export async function renderGuideCover(spec: GuideSpec, main: string, sub: string, brand: CoverBrand & { name?: string }, locale = 'en'): Promise<Buffer> {
  const W = 1600;
  const H = 900;
  const rtl = locale === 'ar' || locale === 'fa' || locale === 'ur';
  const F = fontsFor(locale);
  const upper = (s: string) => (locale === 'en' || /^(ru|tr|fr|de|es|ro|it|pt|nl|pl|id|uk|kk)$/.test(locale) ? s.toLocaleUpperCase(locale) : s);
  const { gold, ink } = brand.colors;
  const goldDeep = '#B8892F';
  const X = (x: number, w = 0) => (rtl ? W - x - w : x);
  const align = rtl ? 'right' : 'left';
  const layers: OverlayOptions[] = [];
  const put = (t: Txt, x: number, boxW: number, y: number) => layers.push({ input: t.buf, left: Math.round(rtl ? X(x, boxW) + (boxW - t.width) : x), top: Math.round(y) });

  // ---- card (left in LTR): heading + up to 5 numbered points
  const CX = 110;
  const CY = 150;
  const CW = 660;
  const CH = 540;
  const pts = spec.points.slice(0, 5);
  const rowsTop = CY + 92;
  const rowH = pts.length ? Math.min(92, Math.floor((CY + CH - 26 - rowsTop) / pts.length)) : 0;
  let svg = '';
  // background, motif, card, tiles, bar
  svg += `<defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FCF8EF"/><stop offset="0.55" stop-color="#F7EEDB"/><stop offset="1" stop-color="#EFDFBC"/></linearGradient>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#E9C977"/><stop offset="1" stop-color="${goldDeep}"/></linearGradient>
    <linearGradient id="gb" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#D9B260"/><stop offset="0.5" stop-color="#F0D58C"/><stop offset="1" stop-color="#C9A04A"/></linearGradient>
    <filter id="sh" x="-20%" y="-20%" width="140%" height="150%"><feGaussianBlur stdDeviation="22"/></filter>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>`;
  if (spec.motif === 'chart') {
    // faint bar chart behind the card
    const bx = X(CX + 70, 560);
    for (let i = 0; i < 7; i++) {
      const h = [120, 180, 150, 240, 200, 290, 260][i];
      svg += `<rect x="${bx + i * 80}" y="${CY + CH + 40 - h}" width="46" height="${h}" fill="none" stroke="${gold}" stroke-opacity="0.22" stroke-width="2"/>`;
    }
    svg += `<polyline points="${[0, 1, 2, 3, 4, 5, 6].map((i) => `${bx + i * 80 + 23},${CY + CH + 40 - [150, 210, 170, 260, 230, 320, 300][i]}`).join(' ')}" fill="none" stroke="${gold}" stroke-opacity="0.35" stroke-width="3"/>`;
  } else {
    // faint coin rings
    const cx = X(CX + 80);
    svg += `<circle cx="${cx}" cy="${CY + CH - 40}" r="330" fill="none" stroke="${gold}" stroke-opacity="0.13" stroke-width="26"/><circle cx="${cx}" cy="${CY + CH - 40}" r="270" fill="none" stroke="${gold}" stroke-opacity="0.10" stroke-width="3"/>`;
  }
  svg += `<rect x="${X(CX, CW) + 6}" y="${CY + 22}" width="${CW}" height="${CH}" rx="30" fill="#6b4e16" fill-opacity="0.18" filter="url(#sh)"/>
  <rect x="${X(CX, CW)}" y="${CY}" width="${CW}" height="${CH}" rx="30" fill="#FFFFFF"/>`;
  svg += icon('check', X(CX + 44, 28), CY + 40, 28, goldDeep, 2);
  pts.forEach((_, i) => {
    const y = rowsTop + i * rowH;
    const tile = 56;
    const ty = y + (rowH - tile) / 2 - 6;
    svg += `<rect x="${X(CX + 86, tile)}" y="${ty}" width="${tile}" height="${tile}" rx="14" fill="url(#g)"/>`;
    svg += icon(pts[i].icon, X(CX + 86, tile) + 13, ty + 13, 30, '#FFFFFF', 2);
    if (i < pts.length - 1) svg += `<line x1="${X(CX + 86)}" y1="${y + rowH - 6}" x2="${X(CX + CW - 40)}" y2="${y + rowH - 6}" stroke="#EADFC8" stroke-width="2"/>`;
  });
  // right block: brand row, pill outline, divider
  const RX = 870;
  const RW = 630;
  svg += `<circle cx="${X(RX + 34)}" cy="146" r="34" fill="url(#g)"/>`;
  // bottom bar + gold "read more" block
  const BY = 760;
  svg += `<rect x="0" y="${BY}" width="${W}" height="${H - BY}" fill="${ink}"/>
  <polygon points="${rtl ? `0,${BY} ${W - 1110},${BY} ${W - 1060},${H} 0,${H}` : `1110,${BY} ${W},${BY} ${W},${H} 1060,${H}`}" fill="url(#gb)"/>
  <line x1="0" y1="${BY}" x2="${W}" y2="${BY}" stroke="${gold}" stroke-opacity="0.6" stroke-width="2"/>`;
  spec.trust.slice(0, 3).forEach((t, i) => {
    const x = 110 + i * 320;
    svg += `<circle cx="${X(x + 28)}" cy="${BY + 70}" r="28" fill="none" stroke="#FFFFFF" stroke-opacity="0.55" stroke-width="2"/>`;
    svg += icon(t.icon, X(x + 28) - 15, BY + 55, 30, '#E9D3A0', 1.8);
  });

  // ---- text layers
  const lt = await text(upper(spec.listTitle), F.label, 22, goldDeep, CW - 150, { align, spacing: locale === 'en' ? 0.12 : 0.02 });
  put(lt, CX + 84, CW - 150, CY + 42);
  for (const [i, p] of pts.entries()) {
    const y = rowsTop + i * rowH;
    const num = await text(String(i + 1), F.label, 24, '#8B8070', 40, { align });
    put(num, CX + 44, 30, y + (rowH - num.height) / 2 - 6);
    const t = await text(p.text, F.text, 27, '#1D1A16', CW - 210, { align, wrap: true, maxHeight: rowH - 14, minSize: 18 });
    put(t, CX + 164, CW - 210, y + (rowH - t.height) / 2 - 6);
  }
  // brand name next to the round mark
  const bn = await text(upper(brand.name || brand.ribbon || ''), F.label, 26, goldDeep, RW - 90, { align, spacing: 0.14 });
  put(bn, RX + 86, RW - 90, 146 - bn.height / 2);
  if (brand.emblem) {
    const em = await sharp(brand.emblem).resize(68, 68, { fit: 'cover' }).png().toBuffer();
    layers.push({ input: await sharp(em).composite([{ input: Buffer.from(`<svg width="68" height="68"><circle cx="34" cy="34" r="34"/></svg>`), blend: 'dest-in' }]).png().toBuffer(), left: X(RX, 68), top: 112 });
  }
  // kicker pill
  let y = 214;
  const kp = await text(upper(spec.kicker), F.label, 19, goldDeep, RW - 60, { align, spacing: 0.12 });
  const pillW = kp.width + 44;
  const pillH = kp.height + 18;
  const pill = Buffer.from(`<svg width="${pillW}" height="${pillH}"><rect x="1.5" y="1.5" width="${pillW - 3}" height="${pillH - 3}" rx="${pillH / 2}" fill="#FFF8E8" stroke="${gold}" stroke-width="2"/></svg>`);
  layers.push({ input: pill, left: Math.round(rtl ? X(RX, pillW) : RX), top: y });
  layers.push({ input: kp.buf, left: Math.round((rtl ? X(RX, pillW) : RX) + 22), top: y + 9 });
  y += pillH + 26;
  // title: dark part + gold italic accent. One line each when it fits; the sizes shrink until the
  // subtitle still fits above the bar
  const { dark, accent } = splitAccent(main, locale);
  const latin = locale === 'en' || /^(ru|tr|fr|de|es|ro|it|pt|nl|pl|id|uk|kk)$/.test(locale);
  const line = async (t: string, font: Font, size: number, color: string, maxH: number, oneLineMin = 0.78) => {
    const one = await text(t, font, size, color, RW, { align, minSize: Math.round(size * oneLineMin) });
    return one.width < RW ? one : text(t, font, size, color, RW, { align, wrap: true, maxHeight: maxH, minSize: 36, lineSpacing: 0 });
  };
  const top = y;
  let parts: { td: Txt; ta: Txt | null; ts: Txt | null } | null = null;
  for (const k of [1, 0.88, 0.78, 0.68]) {
    const big = Math.round((locale === 'zh' || locale === 'ja' ? 66 : 74) * k);
    const td = await line(dark || main, F.head, big, ink, accent ? 180 : 270);
    const ta = accent ? await line(accent, F.accent, latin ? big + 8 : big, goldDeep, 170, 0.6) : null; // the gold accent stays on one line
    const ts = sub ? await text(sub, F.text, Math.round(30 * Math.max(k, 0.85)), '#5E554A', RW, { align, wrap: true, maxHeight: 84, minSize: 20 }) : null;
    parts = { td, ta, ts };
    if (top + td.height + 14 + (ta?.height || 0) + 60 + (ts?.height || 0) <= BY - 34) break;
  }
  const { td, ta, ts } = parts!;
  put(td, RX, RW, y);
  y += td.height + 14;
  if (ta) {
    put(ta, RX, RW, y);
    y += ta.height;
  }
  y += 26;
  // gold divider with a diamond
  const dv = Buffer.from(`<svg width="200" height="16"><line x1="0" y1="8" x2="200" y2="8" stroke="${gold}" stroke-width="2"/><rect x="${rtl ? 150 : 44}" y="2" width="12" height="12" transform="rotate(45 ${rtl ? 156 : 50} 8)" fill="${gold}"/></svg>`);
  layers.push({ input: dv, left: X(RX, 200), top: Math.round(y) });
  y += 34;
  if (ts && y + ts.height <= BY - 20) put(ts, RX, RW, y);
  // bottom bar texts
  for (const [i, t] of spec.trust.slice(0, 3).entries()) {
    const x = 110 + i * 320 + 70;
    const tt = await text(upper(t.text), F.label, 19, '#FFFFFF', 220, { align, wrap: true, maxHeight: 60, spacing: locale === 'en' ? 0.08 : 0, minSize: 14 });
    put(tt, x, 220, BY + 70 - tt.height / 2);
  }
  const blockX = rtl ? 0 : 1110;
  const blockW = W - 1110;
  const rm = await text(upper(spec.readMore), F.label, 19, '#3A2A0A', blockW - 120, { align: 'centre', spacing: 0.14 });
  layers.push({ input: rm.buf, left: Math.round(blockX + (blockW - rm.width) / 2 + (rtl ? -20 : 20)), top: BY + 36 });
  const dom = await text(brand.ribbon || '', f('Inter-SemiBold.ttf', 'GVSans,'), 44, ink, blockW - 100, { align: 'centre' });
  layers.push({ input: dom.buf, left: Math.round(blockX + (blockW - dom.width) / 2 + (rtl ? -20 : 20)), top: BY + 36 + rm.height + 10 });

  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${svg}</svg>`))
    .composite(layers)
    .webp({ quality: 88 })
    .toBuffer();
}

/** Open Graph size (1200×630) from a 1600×900 cover, nothing cut off */
export async function guideOg(cover: Buffer): Promise<Buffer> {
  return sharp(cover).resize(1200, 630, { fit: 'contain', background: '#F7EEDB' }).webp({ quality: 85 }).toBuffer();
}

// ---------------------------------------------------------------- photo banner words (featured image)

type Vocab = { key: string; icon: string; re: RegExp };
const CARD_VOCAB: Vocab[] = [
  { key: 'Eligibility', icon: 'verified', re: /eligib|qualif|who can|criteria|requirement/i },
  { key: 'Documents', icon: 'document', re: /document|paper|attest|certificate|passport/i },
  { key: 'Costs', icon: 'calculator', re: /cost|fee|price|aed|budget|pay\b/i },
  { key: 'Steps', icon: 'checklist', re: /step|apply|process|application|how to/i },
  { key: 'Timeline', icon: 'calendar', re: /timeline|how long|processing time|days|weeks|renew/i },
  { key: 'Family', icon: 'family', re: /family|spouse|child|parent|dependent/i },
  { key: 'Property', icon: 'home', re: /property|real estate|villa|apartment|off-plan/i },
  { key: 'Salary', icon: 'money', re: /salary|income/i },
  { key: 'Investment', icon: 'investment', re: /invest|business|company|entrepreneur/i },
  { key: 'Medical', icon: 'medical', re: /medical|health|insurance|doctor/i },
  { key: 'Students', icon: 'graduation', re: /student|graduat|universit|school/i },
  { key: 'Benefits', icon: 'award', re: /benefit|advantage|perk/i },
];
const FEATURE_EXTRA: Vocab[] = [
  { key: 'Attestation', icon: 'fingerprint', re: /attest|document|certificate/i },
  { key: 'Expert support', icon: 'support', re: /./ },
];

/** Card and icon-bar words in every website language (a fixed list, so every translation is exact) */
export const BANNER_WORDS: Record<string, Record<string, string>> = {
  ar: { Eligibility: 'الأهلية', Documents: 'المستندات', Costs: 'التكاليف', Steps: 'الخطوات', Timeline: 'المدة', Family: 'العائلة', Property: 'العقار', Salary: 'الراتب', Investment: 'الاستثمار', Medical: 'الفحص الطبي', Students: 'الطلاب', Benefits: 'المزايا', 'Golden Visa': 'الإقامة الذهبية', Rules: 'قواعد', Attestation: 'التصديق', 'Expert support': 'دعم الخبراء' },
  ru: { Eligibility: 'Требования', Documents: 'Документы', Costs: 'Расходы', Steps: 'Шаги', Timeline: 'Сроки', Family: 'Семья', Property: 'Недвижимость', Salary: 'Зарплата', Investment: 'Инвестиции', Medical: 'Медосмотр', Students: 'Студенты', Benefits: 'Преимущества', 'Golden Visa': 'Золотая виза', Rules: 'Правила', Attestation: 'Легализация', 'Expert support': 'Помощь экспертов' },
  tr: { Eligibility: 'Uygunluk', Documents: 'Belgeler', Costs: 'Maliyetler', Steps: 'Adımlar', Timeline: 'Süre', Family: 'Aile', Property: 'Gayrimenkul', Salary: 'Maaş', Investment: 'Yatırım', Medical: 'Sağlık', Students: 'Öğrenciler', Benefits: 'Avantajlar', 'Golden Visa': 'Altın Vize', Rules: 'Kurallar', Attestation: 'Tasdik', 'Expert support': 'Uzman desteği' },
  zh: { Eligibility: '申请资格', Documents: '所需文件', Costs: '费用', Steps: '办理步骤', Timeline: '办理时间', Family: '家庭', Property: '房产', Salary: '薪资', Investment: '投资', Medical: '体检', Students: '学生', Benefits: '优势', 'Golden Visa': '黄金签证', Rules: '规则', Attestation: '认证', 'Expert support': '专家支持' },
  fr: { Eligibility: 'Éligibilité', Documents: 'Documents', Costs: 'Coûts', Steps: 'Étapes', Timeline: 'Délais', Family: 'Famille', Property: 'Immobilier', Salary: 'Salaire', Investment: 'Investissement', Medical: 'Médical', Students: 'Étudiants', Benefits: 'Avantages', 'Golden Visa': 'Golden Visa', Rules: 'Règles', Attestation: 'Légalisation', 'Expert support': 'Aide d’experts' },
  de: { Eligibility: 'Voraussetzungen', Documents: 'Dokumente', Costs: 'Kosten', Steps: 'Schritte', Timeline: 'Dauer', Family: 'Familie', Property: 'Immobilien', Salary: 'Gehalt', Investment: 'Investition', Medical: 'Medizinisch', Students: 'Studierende', Benefits: 'Vorteile', 'Golden Visa': 'Golden Visa', Rules: 'Regeln', Attestation: 'Beglaubigung', 'Expert support': 'Expertenhilfe' },
  es: { Eligibility: 'Requisitos', Documents: 'Documentos', Costs: 'Costes', Steps: 'Pasos', Timeline: 'Plazos', Family: 'Familia', Property: 'Inmuebles', Salary: 'Salario', Investment: 'Inversión', Medical: 'Médico', Students: 'Estudiantes', Benefits: 'Ventajas', 'Golden Visa': 'Golden Visa', Rules: 'Normas', Attestation: 'Legalización', 'Expert support': 'Ayuda experta' },
  ro: { Eligibility: 'Eligibilitate', Documents: 'Documente', Costs: 'Costuri', Steps: 'Pași', Timeline: 'Durată', Family: 'Familie', Property: 'Imobiliare', Salary: 'Salariu', Investment: 'Investiții', Medical: 'Medical', Students: 'Studenți', Benefits: 'Avantaje', 'Golden Visa': 'Viza de Aur', Rules: 'Reguli', Attestation: 'Apostilare', 'Expert support': 'Sprijin expert' },
  hi: { Eligibility: 'पात्रता', Documents: 'दस्तावेज़', Costs: 'लागत', Steps: 'प्रक्रिया', Timeline: 'समय', Family: 'परिवार', Property: 'संपत्ति', Salary: 'वेतन', Investment: 'निवेश', Medical: 'मेडिकल', Students: 'छात्र', Benefits: 'लाभ', 'Golden Visa': 'गोल्डन वीज़ा', Rules: 'नियम', Attestation: 'सत्यापन', 'Expert support': 'विशेषज्ञ सहायता' },
  ur: { Eligibility: "اہلیت", Documents: "دستاویزات", Costs: "اخراجات", Steps: "مراحل", Timeline: "دورانیہ", Family: "خاندان", Property: "جائیداد", Salary: "تنخواہ", Investment: "سرمایہ کاری", Medical: "میڈیکل", Students: "طلبہ", Benefits: "فوائد", "Golden Visa": "گولڈن ویزا", Rules: "قواعد", Attestation: "تصدیق", "Expert support": "ماہرین کی مدد" },
  fa: { Eligibility: "شرایط", Documents: "مدارک", Costs: "هزینه‌ها", Steps: "مراحل", Timeline: "زمان‌بندی", Family: "خانواده", Property: "ملک", Salary: "حقوق", Investment: "سرمایه‌گذاری", Medical: "معاینه پزشکی", Students: "دانشجویان", Benefits: "مزایا", "Golden Visa": "ویزای طلایی", Rules: "قوانین", Attestation: "تأیید اسناد", "Expert support": "پشتیبانی متخصص" },
  it: { Eligibility: "Requisiti", Documents: "Documenti", Costs: "Costi", Steps: "Passaggi", Timeline: "Tempi", Family: "Famiglia", Property: "Immobili", Salary: "Stipendio", Investment: "Investimento", Medical: "Visita medica", Students: "Studenti", Benefits: "Vantaggi", "Golden Visa": "Golden Visa", Rules: "Regole", Attestation: "Legalizzazione", "Expert support": "Supporto esperto" },
  pt: { Eligibility: "Requisitos", Documents: "Documentos", Costs: "Custos", Steps: "Etapas", Timeline: "Prazos", Family: "Família", Property: "Imóveis", Salary: "Salário", Investment: "Investimento", Medical: "Exame médico", Students: "Estudantes", Benefits: "Benefícios", "Golden Visa": "Golden Visa", Rules: "Regras", Attestation: "Legalização", "Expert support": "Apoio especializado" },
  nl: { Eligibility: "Voorwaarden", Documents: "Documenten", Costs: "Kosten", Steps: "Stappen", Timeline: "Doorlooptijd", Family: "Gezin", Property: "Vastgoed", Salary: "Salaris", Investment: "Investering", Medical: "Medisch", Students: "Studenten", Benefits: "Voordelen", "Golden Visa": "Golden Visa", Rules: "Regels", Attestation: "Legalisatie", "Expert support": "Deskundige hulp" },
  pl: { Eligibility: "Wymagania", Documents: "Dokumenty", Costs: "Koszty", Steps: "Kroki", Timeline: "Czas", Family: "Rodzina", Property: "Nieruchomości", Salary: "Wynagrodzenie", Investment: "Inwestycja", Medical: "Badania", Students: "Studenci", Benefits: "Korzyści", "Golden Visa": "Złota Wiza", Rules: "Zasady", Attestation: "Legalizacja", "Expert support": "Wsparcie eksperta" },
  id: { Eligibility: "Syarat", Documents: "Dokumen", Costs: "Biaya", Steps: "Langkah", Timeline: "Waktu", Family: "Keluarga", Property: "Properti", Salary: "Gaji", Investment: "Investasi", Medical: "Medis", Students: "Pelajar", Benefits: "Manfaat", "Golden Visa": "Golden Visa", Rules: "Aturan", Attestation: "Legalisasi", "Expert support": "Bantuan ahli" },
  ja: { Eligibility: "申請資格", Documents: "必要書類", Costs: "費用", Steps: "手続き", Timeline: "期間", Family: "家族", Property: "不動産", Salary: "給与", Investment: "投資", Medical: "健康診断", Students: "学生", Benefits: "メリット", "Golden Visa": "ゴールデンビザ", Rules: "規則", Attestation: "認証", "Expert support": "専門家サポート" },
  ko: { Eligibility: "자격 요건", Documents: "필요 서류", Costs: "비용", Steps: "절차", Timeline: "소요 기간", Family: "가족", Property: "부동산", Salary: "급여", Investment: "투자", Medical: "건강검진", Students: "학생", Benefits: "혜택", "Golden Visa": "골든 비자", Rules: "규정", Attestation: "공증", "Expert support": "전문가 지원" },
  bn: { Eligibility: "যোগ্যতা", Documents: "কাগজপত্র", Costs: "খরচ", Steps: "ধাপ", Timeline: "সময়সীমা", Family: "পরিবার", Property: "সম্পত্তি", Salary: "বেতন", Investment: "বিনিয়োগ", Medical: "মেডিকেল", Students: "শিক্ষার্থী", Benefits: "সুবিধা", "Golden Visa": "গোল্ডেন ভিসা", Rules: "নিয়ম", Attestation: "সত্যায়ন", "Expert support": "বিশেষজ্ঞ সহায়তা" },
  uk: { Eligibility: "Вимоги", Documents: "Документи", Costs: "Витрати", Steps: "Кроки", Timeline: "Терміни", Family: "Сім’я", Property: "Нерухомість", Salary: "Зарплата", Investment: "Інвестиції", Medical: "Медогляд", Students: "Студенти", Benefits: "Переваги", "Golden Visa": "Золота віза", Rules: "Правила", Attestation: "Легалізація", "Expert support": "Допомога експертів" },
  kk: { Eligibility: "Талаптар", Documents: "Құжаттар", Costs: "Шығындар", Steps: "Қадамдар", Timeline: "Мерзім", Family: "Отбасы", Property: "Жылжымайтын мүлік", Salary: "Жалақы", Investment: "Инвестиция", Medical: "Медициналық тексеру", Students: "Студенттер", Benefits: "Артықшылықтар", "Golden Visa": "Алтын виза", Rules: "Ережелер", Attestation: "Растау", "Expert support": "Сарапшы көмегі" },
};

/** Banner words keyed for translation: cards and bar items keep their English key */
export type BannerSpec = { photo: string; visaCard?: boolean; cards: { key: string; icon: string }[]; features: { key: string; icon: string; year?: string }[] };

/** The 4 cards and 4 icon-bar items of the photo banner, chosen from the article's headings (no AI) */
export function bannerSpecFrom(a: { title: string; contentHtml?: string }, photo: string): BannerSpec {
  const heads = [...String(a.contentHtml || '').matchAll(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/gi)].map((m) => clean(m[1]));
  const text = `${a.title} ${heads.join(' ')}`;
  const firstAt = (v: Vocab) => {
    const i = heads.findIndex((h) => v.re.test(h));
    return i < 0 ? (v.re.test(a.title) ? -1 : 999) : i;
  };
  const cards = CARD_VOCAB.filter((v) => v.re.test(text))
    .sort((x, y) => firstAt(x) - firstAt(y))
    .slice(0, 4);
  for (const d of ['Eligibility', 'Documents', 'Costs', 'Steps']) if (cards.length < 4 && !cards.some((c) => c.key === d)) cards.push(CARD_VOCAB.find((v) => v.key === d)!);
  const year = a.title.match(/\b(20\d\d)\b/)?.[1] || String(new Date().getFullYear());
  const features: BannerSpec['features'] = [
    { key: 'Golden Visa', icon: 'gem' },
    { key: 'Rules', icon: 'calendar', year },
  ];
  for (const v of [...CARD_VOCAB.filter((v) => !cards.includes(v) && v.re.test(text)), ...FEATURE_EXTRA]) if (features.length < 4 && !features.some((f) => f.key === v.key)) features.push({ key: v.key, icon: v.icon });
  return { photo, cards: cards.map((c) => ({ key: c.key, icon: c.icon })), features };
}

/** Banner words in a language: title lines from the (translated) title, cards and bar from the fixed list */
export function bannerText(b: BannerSpec, title: string, subtitle: string, locale: string) {
  const W = BANNER_WORDS[locale] || {};
  const tr = (k: string) => W[k] || k;
  const { main, rest } = splitColon(title);
  // gold first line ends after "Golden Visa" when the title has it; else the title is split in two
  let line1 = main;
  let line2 = '';
  const gv = main.match(/^(.{0,40}?(golden visa|الإقامة الذهبية|التأشيرة الذهبية|золотая виза|altın vize|黄金签证|गोल्डन वीज़ा|visa dorada|visa en or|goldenes visum|viza de aur))\s*(.+)$/i);
  if (gv && gv[3].length >= 3) {
    line1 = gv[1];
    line2 = gv[3];
  } else {
    const s = splitAccent(main, locale);
    if (s.accent) {
      line1 = s.dark;
      line2 = s.accent;
    }
  }
  return {
    line1,
    line2,
    subtitle: rest || subtitle,
    cards: b.cards.map((c) => ({ label: tr(c.key), icon: c.icon })),
    features: b.features.map((f) => ({ label: f.key === 'Rules' ? (locale === 'zh' || locale === 'ja' ? `${f.year}年${tr('Rules')}` : /^(ar|tr|hi|ur|fa|bn)$/.test(locale) ? `${tr('Rules')} ${f.year}` : `${f.year} ${tr('Rules')}`) : tr(f.key), icon: f.icon })),
    visaCard: !!b.visaCard,
  };
}
