// 下書き(入力した内容)の形。空の下書き・前の版の下書きの読み込み・新規作成で引き継ぐ物を決める。

import { blankCompany, readCompany } from '../company.js';
import { DEFAULT_PRINT_SCALE } from '../config.js';
import { blankJusuiso, hasJusuisoInput, nextJusuiso, readJusuiso, textOr } from '../jusuiso/form-data.js';
import { newBlank } from '../photos/order.js';

// 下書きの形の番号。1 = 0.0.8 まで / 2 = 受水槽の報告書と、会社の設定の受水槽用の項目が増えた(0.0.9)
// 3 = 表紙の着工・竣工、空欄の枠、写真の撮影日時が増えた(0.1.0)
export const DRAFT_FORMAT = 3;

const PHOTO_TEXT_KEYS = ['id', 'fileName', 'shotDatetime', 'shotDate', 'date', 'category', 'title', 'details'];

export const blankDraft = () => ({
  format: DRAFT_FORMAT,
  recipientLines: ['', ''],
  constructionNames: ['', ''],
  dateMode: 'report', // 'report' = 報告日1行 / 'period' = 着工・竣工の2行
  reportDate: '',
  startDate: '',
  endDate: '',
  printScale: { ...DEFAULT_PRINT_SCALE },
  company: blankCompany(),
  jusuiso: blankJusuiso(),
  photos: [], // 写真 { id, blank: false, fileName, shotDatetime, shotDate, date, category, title, details } か、空欄の枠(order.js の newBlank)
});

/**
 * 保管庫にあった下書きを、今の版の形にする。前の版に無い項目は標準値で埋める。
 * 値が壊れていても、読める分は残して画面を開けるようにする(1か所の壊れで全部の入力を失わないため)。
 */
export function readDraft(saved) {
  const blank = blankDraft();
  if (!saved || typeof saved !== 'object') return blank;
  const twoLines = (lines) => [0, 1].map((index) => textOr(lines?.[index]));
  const scale = (axis) => (typeof saved.printScale?.[axis] === 'number' ? saved.printScale[axis] : blank.printScale[axis]);
  return {
    ...saved, // 知らない項目(新しい版で足した物など)も消さずに残す
    format: DRAFT_FORMAT,
    recipientLines: twoLines(saved.recipientLines),
    constructionNames: twoLines(saved.constructionNames),
    dateMode: saved.dateMode === 'period' ? 'period' : 'report', // 知らない値のときは、いつもの報告日の形にする
    reportDate: textOr(saved.reportDate),
    startDate: textOr(saved.startDate),
    endDate: textOr(saved.endDate),
    printScale: { x: scale('x'), y: scale('y') },
    company: readCompany(saved.company),
    jusuiso: readJusuiso(saved.jusuiso),
    photos: (Array.isArray(saved.photos) ? saved.photos : []).filter((photo) => photo && typeof photo === 'object').map(readPhoto),
  };
}

function readPhoto(saved) {
  // "true" などの文字で写真が空欄に化けて説明が消えないよう、true そのもののときだけ空欄とみなす
  if (saved.blank === true) return { ...saved, ...newBlank(textOr(saved.id)) };
  return { ...saved, blank: false, ...Object.fromEntries(PHOTO_TEXT_KEYS.map((key) => [key, textOr(saved[key])])) };
}

/** 新規作成のあとの下書き。どの報告書でも同じ物(印刷の補正・会社の設定・受水槽の作業員と機器)だけを引き継ぐ。 */
export function nextDraft(draft) {
  return {
    ...blankDraft(),
    printScale: { ...draft.printScale },
    company: structuredClone(draft.company),
    jusuiso: nextJusuiso(draft.jusuiso),
  };
}

/** 新規作成で消えてしまう入力があるか。報告日は、今日の日付が自動で入るので数えない。 */
export function hasInput(draft) {
  const texts = [...draft.recipientLines, ...draft.constructionNames, draft.startDate, draft.endDate];
  return draft.photos.length > 0 || texts.some((text) => text.trim()) || hasJusuisoInput(draft.jusuiso);
}
