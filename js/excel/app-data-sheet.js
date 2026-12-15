// 隠しシート「アプリ用データ」の中身を作る。形は PC版 backend\app\excel_report\app_data_sheet.py と同じ。
// なぜ入れるか: PC版の「Excelから読み込む」で、作業区分や状況の切れ目まで正確に戻せるようにするため。
//   A1 = 目印 / A2 = 形の版 / A3, A4, … = JSON を切って順に入れる

import { captionText } from '../text/caption.js';

const MARKER_TEXT = 'photo-report-data';
const SHEET_FORMAT_VERSION = '1';
const JSON_FORMAT_VERSION = 1;
export const CHUNK_LIMIT = 30000; // Excel の1セルの上限 32767 文字より少なめ
// セルの先頭にあると、Excel が文字として受け取らないおそれのある文字。切れ目をここに置かない
const UNSAFE_CHUNK_START = "'=+-@";

/** front は受水槽の2ページに書いた中身(toFrontContent の戻り値)。受水槽を付けないときは null。 */
export function buildAppData(report, cover, front = null) {
  const isPeriod = Boolean(report.startDate);
  return {
    format: JSON_FORMAT_VERSION,
    recipient_lines: [...report.recipientLines, '', ''].slice(0, 2),
    construction_name: report.constructionName,
    date_mode: isPeriod ? 'period' : 'report',
    report_date: report.reportDate, // 工期の形では竣工日と同じ
    start_date: isPeriod ? report.startDate : '',
    end_date: isPeriod ? report.reportDate : '',
    cover,
    photos: report.photos.map((photo) => (photo.blank ? { blank: true } : {
      blank: false,
      date: photo.date,
      category: photo.category,
      title: photo.title,
      details: photo.details,
      caption: captionText(photo, report.constructionName),
    })),
    jusuiso: front ? report.jusuiso : null,
    jusuiso_front: front,
  };
}

/** 文字を limit 文字以下ずつに切る。つなげ直すと必ず元に戻る。 */
export function splitText(text, limit = CHUNK_LIMIT) {
  if (limit < 2) throw new Error('切る長さが短すぎます。');
  const chunks = [];
  let start = 0;
  while (start < text.length) {
    const end = start + limit >= text.length ? text.length : safeCut(text, start, start + limit);
    chunks.push(text.slice(start, end));
    start = end;
  }
  return chunks;
}

const isLowSurrogate = (text, index) => /[\udc00-\udfff]/.test(text[index]) && /[\ud800-\udbff]/.test(text[index - 1]);

function safeCut(text, start, end) {
  // 絵文字などは2文字分で1つなので、真ん中では切らない
  const limitCut = isLowSurrogate(text, end) ? end - 1 : end;
  for (let cut = limitCut; cut > start; cut -= 1) {
    if (!UNSAFE_CHUNK_START.includes(text[cut]) && !isLowSurrogate(text, cut)) return cut;
  }
  return limitCut;
}

/** A1 から順に書く文字の一覧。 */
export function appDataCellTexts(report, cover, front = null) {
  return [MARKER_TEXT, SHEET_FORMAT_VERSION, ...splitText(JSON.stringify(buildAppData(report, cover, front)))];
}
