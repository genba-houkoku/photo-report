// 下書き(入力した内容)の形。空の下書き・前の版の下書きの読み込み・新規作成で引き継ぐ物を決める。

import { blankCompany, readCompany } from '../company.js';
import { DEFAULT_PRINT_SCALE } from '../config.js';
import { blankJusuiso, hasJusuisoInput, nextJusuiso, readJusuiso, textOr } from '../jusuiso/form-data.js';

// 下書きの形の番号。1 = 0.0.8 まで / 2 = 受水槽の報告書と、会社の設定の受水槽用の項目が増えた(0.0.9)
export const DRAFT_FORMAT = 2;

export const blankDraft = () => ({
  format: DRAFT_FORMAT,
  recipientLines: ['', ''],
  constructionNames: ['', ''],
  reportDate: '',
  printScale: { ...DEFAULT_PRINT_SCALE },
  company: blankCompany(),
  jusuiso: blankJusuiso(),
  photos: [], // { id, fileName, date, category, title, details }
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
    reportDate: textOr(saved.reportDate),
    printScale: { x: scale('x'), y: scale('y') },
    company: readCompany(saved.company),
    jusuiso: readJusuiso(saved.jusuiso),
    photos: (Array.isArray(saved.photos) ? saved.photos : []).filter((photo) => photo && typeof photo === 'object').map((photo) => ({
      ...photo,
      ...Object.fromEntries(['id', 'fileName', 'date', 'category', 'title', 'details'].map((key) => [key, textOr(photo[key])])),
    })),
  };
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

/** 新規作成で消えてしまう入力があるか。 */
export function hasInput(draft) {
  const texts = [...draft.recipientLines, ...draft.constructionNames, draft.reportDate];
  return draft.photos.length > 0 || texts.some((text) => text.trim()) || hasJusuisoInput(draft.jusuiso);
}
