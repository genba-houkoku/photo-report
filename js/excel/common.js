// Excel の各シートで共通に使う、印刷の設定と文字の守り方。

import { MM_PER_INCH, PAGE_MARGIN_MM } from '../layout.js';

const PAPER_SIZE_A4 = 9;

/** Excel は「_x0041_」の形を記号の番号と読むので、その形の文字が本文にあるときだけ目印を付けて守る。 */
export const protectText = (text) => text.replace(/_x([0-9A-Fa-f]{4})_/g, '_x005F_x$1_');

/**
 * 印刷の設定。印刷範囲は A列の1行目から。
 * ExcelJS は列の $ だけを付けるので、行の $ はこちらで付ける(付けないと、動く範囲の指定になってしまう)。
 * onePage は、縦も必ず1ページに収めたいシート(受水槽の2ページ)で付ける。
 */
export function pageSetup(lastColumn, lastRow, { onePage = false } = {}) {
  const margin = PAGE_MARGIN_MM / MM_PER_INCH; // ExcelJS の余白はインチ
  return {
    paperSize: PAPER_SIZE_A4,
    orientation: 'portrait',
    margins: { left: margin, right: margin, top: margin, bottom: margin, header: 0, footer: 0 },
    // 横は1ページに収める・縦は自動。別のPCで少し広く印刷されても、右の列が別のページに飛ばない
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: onePage ? 1 : 0,
    printArea: `A$1:${lastColumn}$${lastRow}`,
  };
}
