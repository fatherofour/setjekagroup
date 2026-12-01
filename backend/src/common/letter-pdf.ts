import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { BRAND_GREEN, FOOTER_SPACE, LETTERHEAD_TOP, drawFooter, drawLetterhead, embedLetterhead } from './letterhead.js';

const INK = rgb(0.13, 0.13, 0.13);
const MUTED = rgb(0.42, 0.42, 0.42);
const LINE = rgb(0.85, 0.83, 0.78);
const SHADE = rgb(0.95, 0.96, 0.94);

/** One block of a document on the letterhead. */
export type Block =
  | { kind: 'heading'; text: string }
  | { kind: 'text'; text: string; muted?: boolean }
  | { kind: 'facts'; rows: [string, string][] }
  | { kind: 'table'; columns: { label: string; width: number; align?: 'left' | 'right' }[]; rows: string[][]; totals?: string[] }
  | { kind: 'space'; height: number };

/** A plain document on Setjeka's letterhead (Go-live, 1 Dec 2026): invoices,
 * fee statements and the lessons learned report. A title, then blocks, with
 * new pages as needed, each with the letterhead and footer. */
export async function letterPdf(opts: { title: string; subtitle?: string; footer: string; blocks: Block[] }): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(opts.title);
  pdf.setAuthor('Setjeka Group');
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const lh = await embedLetterhead(pdf);
  const W = 595.28;
  const H = 841.89;
  const M = 48;
  const pages: PDFPage[] = [];
  let page!: PDFPage;
  let y = 0;
  const newPage = () => {
    page = pdf.addPage([W, H]);
    pages.push(page);
    drawLetterhead(page, lh, bold);
    y = H - LETTERHEAD_TOP;
  };
  const need = (h: number) => {
    if (y - h < FOOTER_SPACE + 10) newPage();
  };
  const safe = (f: PDFFont, s: string) =>
    [...s.replace(/[\r\t]/g, ' ')]
      .map((ch) => {
        try {
          f.encodeText(ch);
          return ch;
        } catch {
          return ch === '—' || ch === '–' ? '-' : ch === '’' ? "'" : '?';
        }
      })
      .join('');
  const wrap = (f: PDFFont, s: string, size: number, width: number) => {
    const out: string[] = [];
    for (const para of safe(f, s).split('\n')) {
      let line = '';
      for (const word of para.split(/\s+/)) {
        const t = line ? `${line} ${word}` : word;
        if (f.widthOfTextAtSize(t, size) > width && line) {
          out.push(line);
          line = word;
        } else line = t;
      }
      out.push(line);
    }
    return out;
  };
  const fit = (f: PDFFont, s: string, size: number, width: number) => {
    let t = safe(f, s);
    while (t.length > 1 && f.widthOfTextAtSize(t, size) > width) t = `${t.slice(0, -2)}…`;
    return t;
  };

  newPage();
  page.drawText(safe(bold, opts.title), { x: M, y, size: 16, font: bold, color: BRAND_GREEN });
  y -= 20;
  if (opts.subtitle) {
    for (const l of wrap(font, opts.subtitle, 10, W - 2 * M)) {
      page.drawText(l, { x: M, y, size: 10, font, color: MUTED });
      y -= 13;
    }
  }
  y -= 8;

  for (const b of opts.blocks) {
    if (b.kind === 'space') y -= b.height;
    else if (b.kind === 'heading') {
      need(30);
      y -= 6;
      page.drawText(safe(bold, b.text), { x: M, y, size: 11.5, font: bold, color: BRAND_GREEN });
      y -= 6;
      page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.5, color: LINE });
      y -= 13;
    } else if (b.kind === 'text') {
      for (const l of wrap(font, b.text, 9.5, W - 2 * M)) {
        need(13);
        page.drawText(l, { x: M, y, size: 9.5, font, color: b.muted ? MUTED : INK });
        y -= 12.5;
      }
      y -= 4;
    } else if (b.kind === 'facts') {
      for (const [k, v] of b.rows) {
        const lines = wrap(font, v, 9.5, W - 2 * M - 150);
        need(13 * lines.length);
        page.drawText(fit(bold, k, 9.5, 145), { x: M, y, size: 9.5, font: bold, color: INK });
        for (const l of lines) {
          page.drawText(l, { x: M + 150, y, size: 9.5, font, color: INK });
          y -= 13;
        }
      }
      y -= 4;
    } else if (b.kind === 'table') {
      const total = b.columns.reduce((s, c) => s + c.width, 0);
      const widths = b.columns.map((c) => (c.width / total) * (W - 2 * M));
      const drawRow = (cells: string[], f: PDFFont, shade: boolean) => {
        need(16);
        if (shade) page.drawRectangle({ x: M, y: y - 4, width: W - 2 * M, height: 15, color: SHADE });
        let x = M;
        cells.forEach((c, i) => {
          const w = widths[i] - 6;
          const t = fit(f, c ?? '', 8.5, w);
          const tx = b.columns[i].align === 'right' ? x + widths[i] - 3 - f.widthOfTextAtSize(t, 8.5) : x + 3;
          page.drawText(t, { x: tx, y, size: 8.5, font: f, color: INK });
          x += widths[i];
        });
        y -= 15;
      };
      drawRow(b.columns.map((c) => c.label), bold, true);
      for (const r of b.rows) drawRow(r, font, false);
      if (b.totals) {
        page.drawLine({ start: { x: M, y: y + 11 }, end: { x: W - M, y: y + 11 }, thickness: 0.5, color: LINE });
        drawRow(b.totals, bold, false);
      }
      y -= 6;
    }
  }
  pages.forEach((p, i) => drawFooter(p, font, opts.footer, `Page ${i + 1} of ${pages.length}`));
  return pdf.save();
}
