// 受水槽清掃の報告書の入力データを扱う部品(PC版 jusuiso-data.js と同じ考え方)。
// 画面の部品(form.js)から切り離しているのは、画面なしのテストで「古い下書き」「引き継ぎ」を確かめるため。

import { JUSUISO_CHOICES, JUSUISO_DEFAULTS } from './defaults.js';

// 新しい報告書へ引き継ぐ欄(PC版 jusuiso_input.py の CARRY_OVER_KEYS と同じ)。作業員・消毒剤・機器は次の現場でも同じことが多い。
// 建築名称・実施日・水槽・点検結果は、前のお客様の値が残ったまま渡す事故を防ぐため、絶対に足さない。
export const CARRY_OVER_KEYS = ['管理技術者', '補助者', '消毒剤', '希釈', '最終濃度', '散布', '使用機器'];

// 点検結果のうち、〇×ではなく数値を手で入れる行(例 "0.4ppm")。項目名で判断する(PC版と同じ約束)
export const isFreeTextItem = (itemName) => itemName.includes('残留塩素');

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

// ============================================================
// 壊れた値・足りない値の手当て
// ============================================================
/** 文字として使える値だけを通す。使えない値は標準値にする(壊れた下書きでも画面が開くように)。 */
export function textOr(value, fallback = '') {
  if (typeof value === 'string') return value;
  return Number.isFinite(value) ? String(value) : fallback;
}
const listOf = (value) => (Array.isArray(value) ? value : []);
const objectOf = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});
// 日付欄・時刻欄は、形の違う文字を空欄に見せる。見えない値が残ると直しようがないので、ここで空欄にする
const matching = (pattern, value) => (pattern.test(textOr(value)) ? value : '');
const judgment = (value) => (JUSUISO_CHOICES.result_choices.includes(value) ? value : '');
const period = (value) => ({ 開始: matching(TIME_PATTERN, objectOf(value).開始), 終了: matching(TIME_PATTERN, objectOf(value).終了) });

/**
 * 保存してあった値を標準値の上に重ねる。欠けや壊れがあっても、点検項目と水槽4つがそろった形を返す。
 * 点検項目とポンプは「項目名」で対応付ける(並びが変わっても、別の行の判定が入らないように)。ほかは「位置」で対応付ける。
 */
export function readValues(saved) {
  const raw = objectOf(saved);
  const values = structuredClone(JUSUISO_DEFAULTS);
  for (const key of ['建築名称', '管理技術者', '消毒剤', '希釈', '最終濃度', '散布']) values[key] = textOr(raw[key], values[key]);
  values.実施日 = matching(DATE_PATTERN, raw.実施日);
  Object.assign(values, period(raw));
  values.断水 = values.断水.map((_, index) => period(listOf(raw.断水)[index]));
  values.補助者 = values.補助者.map((name, index) => textOr(listOf(raw.補助者)[index], name));
  values.使用機器 = values.使用機器.map((standard, index) => {
    const row = listOf(listOf(raw.使用機器)[index]);
    return [textOr(row[0], standard[0]), row[1] === true, textOr(row[2], standard[2]), row[3] === true];
  });
  values.作業槽 = values.作業槽.map((standard, index) => {
    const tank = objectOf(listOf(raw.作業槽)[index]);
    return Object.fromEntries(Object.entries(standard).map(([key, value]) => [key, textOr(tank[key], value)]));
  });
  values.点検結果 = readResults(objectOf(raw.点検結果), values.点検結果);
  return values;
}

function readResults(raw, standard) {
  const rows = listOf(raw.水槽).map(objectOf);
  const pumps = listOf(raw.ポンプ).map(listOf);
  return {
    列見出し: standard.列見出し.map((heading, index) => textOr(listOf(raw.列見出し)[index], heading)),
    水槽: standard.水槽.map(({ 項目, 結果 }) => {
      const saved = listOf(rows.find((row) => row.項目 === 項目)?.結果);
      const read = isFreeTextItem(項目) ? textOr : judgment;
      return { 項目, 結果: 結果.map((_, column) => read(saved[column])) };
    }),
    ポンプ: standard.ポンプ.map(([left, , right]) => {
      const saved = pumps.find((row) => row[0] === left && row[2] === right) ?? [];
      return [left, judgment(saved[1]), right, judgment(saved[3])];
    }),
    特記事項: standard.特記事項.map((_, index) => textOr(listOf(raw.特記事項)[index])),
    特記事項の続き: textOr(raw.特記事項の続き),
  };
}

// ============================================================
// 下書きの出し入れ・新規作成
// ============================================================
export const blankJusuiso = () => ({ enabled: false, values: structuredClone(JUSUISO_DEFAULTS) });

/** 下書きの jusuiso を読む。前の版の下書きには無いので、そのときは「付けない」として標準値を入れる。 */
export function readJusuiso(saved) {
  return { enabled: objectOf(saved).enabled === true, values: readValues(objectOf(saved).values) };
}

/** 新しい報告書の jusuiso。スイッチは切り、作業員・消毒剤・機器だけを引き継ぐ。 */
export function nextJusuiso(current) {
  const next = blankJusuiso();
  for (const key of CARRY_OVER_KEYS) next.values[key] = structuredClone(current.values[key]);
  return next;
}

/** 新規作成で消えてしまう入力があるか(スイッチを切っていても、入れた値は残っているので数える)。 */
export function hasJusuisoInput(current) {
  return JSON.stringify(current.values) !== JSON.stringify(nextJusuiso(current).values);
}

/** 報告書を作るときに渡す形。点検結果の列見出しは、水槽の名称と番号から作り直す。 */
export function jusuisoForReport({ enabled, values }) {
  const copy = structuredClone(values);
  copy.点検結果.列見出し = copy.点検結果.列見出し.map((_, column) => columnHeading(values, column));
  return { enabled, values: copy };
}

// ============================================================
// 画面の補助
// ============================================================
/** 点検結果の列見出し(例「受水槽№1」)。同じことを2か所に打たなくて済むよう、水槽の名称と番号から作る。 */
export function columnHeading(values, column) {
  const { 名称, 番号 } = values.作業槽[column];
  return `${名称}${番号}`.trim() || values.点検結果.列見出し[column] || `水槽${column + 1}`;
}

/** 水槽1つ分の点検結果をまとめて同じ値にする。残留塩素は数値を入れる欄なので触らない。 */
export function fillColumn(values, column, value) {
  for (const row of values.点検結果.水槽) {
    if (!isFreeTextItem(row.項目)) row.結果[column] = value;
  }
}

/** まとめて入れると書き換わってしまう、空欄でも同じ値でもない判定(確認の文に使う)。重複なし。 */
export function judgmentsOverwrittenBy(values, column, value) {
  const current = values.点検結果.水槽.filter((row) => !isFreeTextItem(row.項目)).map((row) => row.結果[column]);
  return [...new Set(current.filter((other) => other && other !== value))];
}

/** 点検結果の空欄マスの数。column を省くと4つ全部の合計。 */
export function emptyResultCount(values, column = null) {
  return values.点検結果.水槽
    .flatMap((row) => (column === null ? row.結果 : [row.結果[column]]))
    .filter((value) => !value.trim()).length;
}

// 入力欄に「データのどこに入るか(道順)」を持たせ、1か所で出し入れする(欄ごとの書き漏れを防ぐため)。例: ['作業槽', 0, '容量']
export const getValueAt = (values, path) => path.reduce((target, key) => target[key], values);
export function setValueAt(values, path, value) {
  getValueAt(values, path.slice(0, -1))[path.at(-1)] = value;
}
