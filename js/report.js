// 画面の入力を確かめて、Excel と PDF の両方に渡す「報告書」の形にそろえる。
// なぜ最初にまとめて確かめるか: 作っている途中で止まると、何が悪いのか分かりにくいため。

import { PRINT_SCALE_MAX, PRINT_SCALE_MIN } from './config.js';
import { parseJusuiso } from './jusuiso/input.js';
import { constructionNameLines, detailLines } from './text/caption.js';
import { parseDate } from './text/wareki.js';

const MAX_LINES = 2; // 表紙の宛先・工事名は2行まで

/**
 * draft(画面の入力)と photoData(id → { jpeg, width, height })から { errors, report } を作る。
 * errors が空のときだけ report が使える。
 */
export function prepareReport(draft, photoData) {
  const errors = [];
  const isoDate = (value, itemName) => {
    try {
      return parseDate(value, itemName).iso;
    } catch (error) {
      errors.push(error.message);
      return '';
    }
  };

  const recipientLines = draft.recipientLines.filter((line) => line.trim());
  if (recipientLines.length === 0) errors.push('宛先が入力されていません。1行以上入力してください。');
  if (recipientLines.length > MAX_LINES) errors.push(`宛先は${MAX_LINES}行までです。`);
  const nameLines = constructionNameLines(draft.constructionName);
  if (nameLines.length === 0) errors.push('工事名が入力されていません。');
  if (nameLines.length > MAX_LINES) errors.push(`工事名は${MAX_LINES}行までです。`);
  const reportDate = isoDate(draft.reportDate, '報告日');

  if (draft.photos.length === 0) errors.push('写真が1枚もありません。報告書に載せる写真を選んでください。');
  const photos = draft.photos.map((photo, index) => {
    const data = photoData.get(photo.id);
    if (!data) errors.push(`${index + 1}枚目の写真が見つかりません。削除して、もう一度選んでください。`);
    return {
      date: isoDate(photo.date, `${index + 1}枚目の撮影日`),
      category: photo.category.trim(),
      title: photo.title,
      details: detailLines(photo.details),
      jpeg: data?.jpeg,
      width: data?.width ?? 0,
      height: data?.height ?? 0,
    };
  });
  // 受水槽の報告書は、付けるときだけ確かめる(外しているあいだの書きかけで、写真報告書まで止めないため)。
  // 受水槽の欄ができる前の古い下書きには draft.jusuiso が無いので、そのときも「付けない」になる
  let jusuiso = null;
  if (draft.jusuiso?.enabled) {
    const parsed = parseJusuiso(draft.jusuiso.values);
    errors.push(...parsed.errors);
    jusuiso = parsed.values;
  }
  const report = { recipientLines, constructionName: nameLines.join('\n'), reportDate, photos, jusuiso };
  return errors.length > 0 ? { errors, report: null } : { errors, report };
}

/** 印刷補正値を確かめる。おかしな値は、黙って直さずに知らせる。 */
export function checkPrintScale(scale) {
  const valid = (value) => Number.isFinite(value) && value >= PRINT_SCALE_MIN && value <= PRINT_SCALE_MAX;
  if (valid(scale.x) && valid(scale.y)) return [];
  return [`印刷補正値は ${PRINT_SCALE_MIN}〜${PRINT_SCALE_MAX} の数字で入れてください(補正しないときは 1)。`];
}
