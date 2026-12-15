// 保存名を作る。規則は PC版 backend\app\report_files.py と同じ(並べたときに探しやすいように)。

import { constructionNameOneLine, REPORT_TITLE } from './caption.js';

const MAX_NAME_LENGTH = 60; // 長すぎる名前は Windows で保存できないことがある
// Windows のファイル名に使えない文字と、目に見えない制御文字
// eslint-disable-next-line no-control-regex
const INVALID_CHARACTERS = /[\\/:*?"<>|\x00-\x1f\x7f-\x9f]/g;
const trimEdges = (text) => text.replace(/^[ 　.]+|[ 　.]+$/g, '');

export function safeFilenamePart(text) {
  const cleaned = trimEdges(text.replace(INVALID_CHARACTERS, '_'));
  // Array.from で数えるのは、絵文字などを途中で切って壊さないため
  return trimEdges(Array.from(cleaned).slice(0, MAX_NAME_LENGTH).join('')) || '工事';
}

/** 「2026-09-02_工事名_写真報告書.xlsx」の形。extension は ".xlsx" か ".pdf"。 */
export function makeOutputFilename(reportDateIso, constructionName, extension) {
  return `${reportDateIso}_${safeFilenamePart(constructionNameOneLine(constructionName))}_${REPORT_TITLE}${extension}`;
}
