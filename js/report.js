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
 * 工期の形(dateMode が 'period')では、reportDate に竣工日が入る(ファイル名と受水槽の報告日にも使うため。PC版と同じ)。
 * startDate は工期の形のときだけ着工日、ほかは ''。dateMode や blank の無い古い形は、報告日の形・ふつうの写真とみなす。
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
  const isPeriod = draft.dateMode === 'period';
  const startDate = isPeriod ? isoDate(draft.startDate, '着工日') : '';
  const reportDate = isPeriod ? isoDate(draft.endDate, '竣工日') : isoDate(draft.reportDate, '報告日');
  // どちらも YYYY-MM-DD の形なので、文字のまま比べれば日付の前後になる(同じ日は通す)
  if (startDate && reportDate && reportDate < startDate) {
    errors.push('竣工日が着工日より前になっています。着工日と竣工日を確認してください。');
  }

  // 空欄の枠も1件と数える(空欄だけの報告書も作れる)
  if (draft.photos.length === 0) errors.push('写真が1枚もありません。報告書に載せる写真を選んでください。');
  const photos = draft.photos.map((photo, index) => {
    if (photo.blank === true) return { blank: true, date: '', category: '', title: '', details: [] };
    const data = photoData.get(photo.id);
    if (!data) errors.push(`${index + 1}枚目の写真が見つかりません。削除して、もう一度選んでください。`);
    return {
      blank: false,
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
  const report = { recipientLines, constructionName: nameLines.join('\n'), reportDate, startDate, photos, jusuiso };
  return errors.length > 0 ? { errors, report: null } : { errors, report };
}

/** 印刷補正値を確かめる。おかしな値は、黙って直さずに知らせる。 */
export function checkPrintScale(scale) {
  const valid = (value) => Number.isFinite(value) && value >= PRINT_SCALE_MIN && value <= PRINT_SCALE_MAX;
  if (valid(scale.x) && valid(scale.y)) return [];
  return [`印刷補正値は ${PRINT_SCALE_MIN}〜${PRINT_SCALE_MAX} の数字で入れてください(補正しないときは 1)。`];
}
