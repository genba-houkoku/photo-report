// 受水槽の2ページ(報告書・点検結果)の模型をまとめて作る入口。Excel・PDF・画面の注意が同じものを使う。

import { coverContent } from '../text/caption.js';
import { buildCheckPage } from './check-page.js';
import { toFrontContent } from './front-content.js';
import { buildReportPage } from './report-page.js';
import { CELL_PADDING_PT, textWidth } from './sheet-model.js';

const SHOWN_LENGTH = 15; // 注意の文に入れる、縮めた文字の長さ
const READABLE_SIZE_PT = 7.5; // これより小さくなる文字は、紙で読みにくい(標準の小さい項目名は 8pt)

/** 戻り値: { front: 紙に書く中身(隠しシートにも入れる), models: [報告書, 点検結果] } */
export function buildJusuisoPages(report, company, cover = coverContent(report, company)) {
  const front = toFrontContent(report.jusuiso, {
    recipientLines: report.recipientLines, reportDate: report.reportDate, companyReport: company.report, cover,
  });
  return { front, models: [buildReportPage(front, { hasSeal: Boolean(company.sealPng) }), buildCheckPage(front)] };
}

/** 紙の幅に入らず文字を小さくした所を知らせる文。受水槽を付けないときは空。 */
export function jusuisoWarnings(report, company) {
  if (!report.jusuiso) return [];
  return buildJusuisoPages(report, company).models.flatMap((model) => (
    [...new Set([...model.shrunkTexts, ...tooSmallTexts(model)])].map((text) => {
      const characters = Array.from(text);
      const shown = characters.length > SHOWN_LENGTH ? `${characters.slice(0, SHOWN_LENGTH).join('')}…` : text;
      return `${model.name}ページの「${shown}」が長いため、文字を小さくして1行に入れます。読みにくいときは短くしてください。`;
    })));
}

/**
 * 「縮小して全体を表示」の欄(建築名称・列見出しなど)で、読みにくい大きさまで縮む文字。
 * 少し縮むだけの所は知らせない(標準の項目名でも起きるので、毎回出ると大事な知らせが埋もれるため)。
 */
function tooSmallTexts(model) {
  return model.cells.filter((cell) => {
    if (!cell.shrink || !cell.text.trim()) return false;
    const room = model.rectOf(cell).width - 2 * CELL_PADDING_PT;
    const width = textWidth(cell.text, cell.size);
    return width > room && (cell.size * room) / width < READABLE_SIZE_PT;
  }).map((cell) => cell.text);
}
