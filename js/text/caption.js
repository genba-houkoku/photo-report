// 表紙と写真の説明に入れる文字を組み立てる。規則は PC版 backend\app\excel_report\content.py と同じ。
// PC版と同じ結果になるかは tests\fixtures\pc-version.json(PC版のプログラムで作った正解)で確かめている。

import {
  CAPTION_CHARS_PER_LINE, CAPTION_MAX_LINES, COVER_RECIPIENT_CHARS_PER_LINE, COVER_TITLE_CHARS_PER_LINE,
} from '../layout.js';
import { toWareki } from './wareki.js';
import { displayWidth, wrappedLineCount } from './width.js';

export const REPORT_TITLE = '写真報告書';
export const JUSUISO_TITLE = '受水槽清掃作業'; // 受水槽の報告書を付けたときの表紙の件名1行目
const CONSTRUCTION_NAME_JOINER = '　'; // 2行の工事名を1行にするときは全角スペースでつなぐ

const normalizeNewlines = (text) => (text ?? '').replace(/\r\n?/g, '\n');
const singleLine = (text) => normalizeNewlines(text).split('\n').join(' ');

/** 工事名「1行目\n2行目」を、前後の空白と空の行を除いた行の一覧にする。 */
export function constructionNameLines(name) {
  return normalizeNewlines(name).split('\n').map((line) => line.trim()).filter(Boolean);
}

/** 写真の説明とファイル名に使う、1行の工事名。 */
export function constructionNameOneLine(name) {
  return constructionNameLines(name).join(CONSTRUCTION_NAME_JOINER);
}

/** 補足欄の文字を1行ずつに分ける。字下げの全角スペースは残し、末尾の空の行だけ落とす。 */
export function detailLines(text) {
  const lines = normalizeNewlines(text).split('\n');
  while (lines.length > 0 && !lines.at(-1).trim()) lines.pop();
  return lines;
}

/**
 * 表紙に書く中身。隠しシートの "cover" にもこの形のまま入れる(PC版が読む形)。
 * 受水槽の報告書を付けるときは、PC版と同じく工事名の代わりに「受水槽清掃作業」と書く(工事名は写真の説明に残る)。
 */
export function coverContent(report, company) {
  const titles = report.jusuiso ? [JUSUISO_TITLE] : constructionNameLines(report.constructionName);
  return {
    宛先: [...report.recipientLines.map(singleLine), '', ''].slice(0, 2),
    件名: [...(titles.length > 0 ? titles : ['']), REPORT_TITLE],
    日付: coverDateLines(report),
    社名: company.name,
    電話: company.tel,
  };
}

/** 表紙の日付。ふだんは報告日の1行、工期の形(startDate がある)なら【着工】【竣工】の2行。 */
function coverDateLines({ startDate, reportDate }) {
  if (!startDate) return [toWareki(reportDate, '報告日')];
  return [`【着工】${toWareki(startDate, '着工日')}`, `【竣工】${toWareki(reportDate, '竣工日')}`];
}

/**
 * 写真の右の説明: 撮影日 / 工事名 / 【作業区分】 / 空行 / 状況 / 補足の各行。
 * 空欄の枠は何も書かない(撮影日・工事名も入れない。あとで手書きや Excel で書き込むため)。
 */
export function captionText(photo, constructionName) {
  if (photo.blank) return '';
  return captionLines(photo, constructionName, toWareki(photo.date, '撮影日')).join('\n');
}

function captionLines(photo, constructionName, dateText) {
  const lines = [dateText, constructionNameOneLine(constructionName)];
  if (photo.category) lines.push(`【${photo.category}】`); // 空なら【】だけの行は出さない
  return [...lines, '', singleLine(photo.title), ...photo.details];
}

/** Excel で説明が枠からあふれそうなときの注意(目安の行数は PC版と同じ)。 */
export function captionWarnings(report) {
  return report.photos.flatMap((photo, index) => {
    if (photo.blank) return [];
    const total = captionLines(photo, report.constructionName, '撮影日')
      .reduce((sum, line) => sum + wrappedLineCount(line, CAPTION_CHARS_PER_LINE), 0);
    if (total <= CAPTION_MAX_LINES) return [];
    return [`${index + 1}枚目の説明文が長いため(約${total}行)、Excelでは枠の下が切れる可能性があります。`
      + '補足を短くするか、仕上がりを確認してください。'];
  });
}

/** 表紙の宛先・工事名が長くて、文字を縮めて入れるときの注意。 */
export function coverWarnings(cover) {
  const notes = [];
  cover['宛先'].forEach((line, index) => {
    if (displayWidth(line.replace(/[ 　]+$/, '')) > COVER_RECIPIENT_CHARS_PER_LINE) {
      notes.push(`表紙の宛先${index + 1}行目が長いため、文字を小さくして1行に入れます。`);
    }
  });
  cover['件名'].slice(0, -1).forEach((line, index, names) => {
    if (displayWidth(line) > COVER_TITLE_CHARS_PER_LINE) {
      const where = names.length > 1 ? `${index + 1}行目` : '';
      notes.push(`表紙の工事名${where}が長いため、文字を小さくして1行に入れます。`);
    }
  });
  return notes;
}
