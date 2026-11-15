import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { rgb, type PDFDocument, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';

/** Setjeka's letterhead, from the company's own report template
 * ("SETJEKA GROUP Report Template.docx", 02 Client Inputs/Company Documents):
 * the logo at the top left, "CONSTRUCTION PROJECT MANAGEMENT" at the top
 * right, and a pale green rule through both. Every PDF the platform writes
 * uses it, so a report, a certificate and a transmittal all look like they
 * come from the same firm.
 *
 * The template is one full-page picture. It is drawn here as its two
 * pieces plus a vector rule, at the template's own size and place, so it
 * stays sharp and also fits a landscape page. */

/** The logo's green (#0B3824) and the rule's pale green (#ACC697). */
export const BRAND_GREEN = rgb(11 / 255, 56 / 255, 36 / 255);
export const BRAND_RULE = rgb(172 / 255, 198 / 255, 151 / 255);
export const BRAND_MUTED = rgb(0.38, 0.43, 0.4);

/** How far down from the top of the page the body may start, in points. */
export const LETTERHEAD_TOP = 108;
/** How far up from the bottom of the page the body may run, in points. */
export const FOOTER_SPACE = 44;

// The template's picture is 1553 px wide drawn 558.75 pt wide, 16.56 pt
// from the left and 33.82 pt from the top of an A4 page.
const S = 558.75 / 1553;
const X0 = 16.56;
const Y0 = 33.82;
const px = (n: number) => n * S;
/** The right-hand end of the template's picture, from the page's right edge. */
const RIGHT = 595.28 - (X0 + px(1553));

let cache: { logo: Buffer; tagline: Buffer } | null | undefined;
function files() {
  if (cache !== undefined) return cache;
  const dir = process.env.LETTERHEAD_DIR ?? join(process.cwd(), 'assets');
  const logo = join(dir, 'letterhead-logo.png');
  const tagline = join(dir, 'letterhead-tagline.png');
  cache = existsSync(logo) && existsSync(tagline) ? { logo: readFileSync(logo), tagline: readFileSync(tagline) } : null;
  return cache;
}

export interface Letterhead {
  logo: PDFImage;
  tagline: PDFImage;
}

/** Embeds the letterhead once per document; null if the pictures are missing,
 * in which case the pages still get the rule and the firm's name in text. */
export async function embedLetterhead(doc: PDFDocument): Promise<Letterhead | null> {
  const f = files();
  if (!f) return null;
  const [logo, tagline] = await Promise.all([doc.embedPng(new Uint8Array(f.logo)), doc.embedPng(new Uint8Array(f.tagline))]);
  return { logo, tagline };
}

/** Draws the letterhead at the top of a page of any size. */
export function drawLetterhead(page: PDFPage, lh: Letterhead | null, font?: PDFFont) {
  const { width: W, height: H } = page.getSize();
  const lineY = H - (Y0 + px(86));
  const t = px(3);
  // The short rule to the left of the logo, and the long one to its right.
  page.drawLine({ start: { x: X0 + px(14), y: lineY }, end: { x: X0 + px(80), y: lineY }, thickness: t, color: BRAND_RULE });
  page.drawLine({ start: { x: X0 + px(353), y: lineY }, end: { x: W - RIGHT - px(4), y: lineY }, thickness: t, color: BRAND_RULE });
  if (lh) {
    page.drawImage(lh.logo, { x: X0 + px(95), y: H - (Y0 + px(162)), width: px(240), height: px(152) });
    page.drawImage(lh.tagline, { x: W - RIGHT - px(549), y: H - (Y0 + px(80)), width: px(549), height: px(38) });
  } else if (font) {
    page.drawText('SETJEKA GROUP', { x: X0 + px(100), y: lineY + 8, size: 14, font, color: BRAND_GREEN });
    const tag = 'CONSTRUCTION PROJECT MANAGEMENT';
    page.drawText(tag, { x: W - RIGHT - font.widthOfTextAtSize(tag, 8) - 2, y: lineY + 8, size: 8, font, color: BRAND_GREEN });
  }
}

/** The footer every platform PDF shares: a pale green rule, then the
 * document's own line on the left and (if given) the page number right. */
export function drawFooter(page: PDFPage, font: PDFFont, text: string, right?: string) {
  const { width: W } = page.getSize();
  const M = 40;
  page.drawLine({ start: { x: M, y: 30 }, end: { x: W - M, y: 30 }, thickness: 0.6, color: BRAND_RULE });
  let t = [...text.replace(/\s+/g, ' ')]
    .map((ch) => {
      try {
        font.encodeText(ch);
        return ch;
      } catch {
        return ch === '—' || ch === '–' ? '-' : '?';
      }
    })
    .join('');
  const room = W - 2 * M - (right ? font.widthOfTextAtSize(right, 7.5) + 16 : 0);
  while (t.length > 1 && font.widthOfTextAtSize(t, 7.5) > room) t = `${t.slice(0, -2)}…`;
  page.drawText(t, { x: M, y: 18, size: 7.5, font, color: BRAND_MUTED });
  if (right) page.drawText(right, { x: W - M - font.widthOfTextAtSize(right, 7.5), y: 18, size: 7.5, font, color: BRAND_MUTED });
}
