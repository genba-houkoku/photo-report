// 受水槽清掃の報告書の入力を確かめて、欄の数をそろえた同じ形の値にする。
// 決まり(文字数の上限・選択肢・止める条件)は PC版 backend\app\jusuiso_input.py の parse_jusuiso と同じ。
//
// PC版と違う所は1つだけ: 最初の1件で止めず、分かるものを全部まとめて返す。
// なぜ: iPad では直す→作るの往復が手間なので、1回で全部直せるようにするため。

import { parseDate } from '../text/wareki.js';
import { displayWidth } from '../text/width.js';
import { JUSUISO_CHOICES, JUSUISO_DEFAULTS } from './defaults.js';

// ---- 設定欄(PC版の設定欄と同じ数) ----
const FREE_INPUT_KEYWORD = '残留塩素'; // 項目名にこれが入る行は自由入力(例 "0.4ppm")
const STOP_COUNT = 2;                  // 断水時間
const HELPER_COUNT = 4;                // 補助者
const MACHINE_ROWS = 4;                // 使用機器の行
const TANK_COUNT = 4;                  // 作業槽
const TANK_ITEM_LIMIT = 18;            // 点検結果の水槽の項目の行
const PUMP_ROWS = 3;
const NOTE_LINES = 3;                  // 特記事項の行
const MAX_TEXT_LENGTH = 80;            // 1つの欄の文字数(用紙の1行に入る量の目安)
const MAX_NOTE_LINE_LENGTH = 120;
const MAX_NOTE_TAIL_LENGTH = 520;
const NOTE_LINE_MAX_WIDTH = 60;        // 特記事項の1行の長さ(全角で数える)。これより長いと縮めた文字が読めない
const NOTE_TAIL_CHARS_PER_LINE = 46;   // 下の大きい枠: 1行に入る全角の文字数
const NOTE_TAIL_MAX_LINES = 11;        // 下の大きい枠: 入る行数

const TEXT_KEYS = ['建築名称', '管理技術者', '消毒剤', '希釈', '最終濃度', '散布'];
const TANK_KEYS = ['名称', '番号', '容量', '有効容量', 'L', 'W', 'H', '補足', '材質', '水源', '場所'];
const TANK_NUMBER_KEYS = ['容量', '有効容量', 'L', 'W', 'H'];
const PAGE = '受水槽の報告書';
const REOPEN = 'アプリを閉じて、もう一度開いてください。';
// ---- 設定欄ここまで ----

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const characterCount = (text) => Array.from(text).length; // 絵文字なども1文字と数える(PC版と同じ)
// 全角の「９：００」「１２．５」も受け付けるため、半角にそろえてから確かめる
const toHalfWidth = (text) => text.normalize('NFKC').trim();

/** 足りない分を空の値で埋め、ちょうど count 個にする。 */
function padded(list, count, makeBlank) {
  return [...list, ...Array.from({ length: count }, makeBlank)].slice(0, count);
}

/** 見つけた間違いをためながら、1つずつ値を取り出す道具。だめな値は空にして先へ進む。 */
class Checker {
  constructor() {
    this.errors = [];
  }

  fail(message, fallback = '') {
    if (!this.errors.includes(message)) this.errors.push(message);
    return fallback;
  }

  /** 文字の欄。項目が無いときは空欄とみなす(古い下書きでも止めないため)。 */
  text(value, label, { limit = MAX_TEXT_LENGTH, keepNewlines = false } = {}) {
    if (value === undefined || value === null) return '';
    if (typeof value !== 'string') return this.fail(`${PAGE}の「${label}」は文字で入力してください。`);
    const unified = value.replace(/\r\n?/g, '\n');
    const text = keepNewlines ? unified : unified.replaceAll('\n', ' '); // 1行の欄に改行は入らない
    const length = characterCount(text);
    if (length > limit) {
      return this.fail(`${PAGE}の「${label}」が長すぎます(${length}文字)。${limit}文字以内にしてください。`);
    }
    return text;
  }

  list(value, label, limit) {
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value)) return this.fail(`${PAGE}の「${label}」の形が正しくありません。${REOPEN}`, []);
    if (value.length > limit) {
      return this.fail(`${PAGE}の「${label}」は${limit}つまでです(現在${value.length}つ)。`, value.slice(0, limit));
    }
    return value;
  }

  object(value, label) {
    if (value === undefined || value === null) return {};
    if (!isPlainObject(value)) return this.fail(`${PAGE}の「${label}」の形が正しくありません。${REOPEN}`, {});
    return value;
  }

  /** 時刻。"9:00" も全角も "09:00" にそろえる。読めないときは null(空欄の "" と区別し、二重に知らせないため)。 */
  time(value, label) {
    const before = this.errors.length;
    const text = toHalfWidth(this.text(value, label));
    if (this.errors.length > before) return null;
    if (!text) return '';
    const match = /^(\d{1,2}):(\d{2})$/.exec(text);
    if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) {
      return this.fail(`${PAGE}の「${label}」の時刻の形が正しくありません(入力: 「${value}」)。9:00 のように入力してください。`, null);
    }
    return `${match[1].padStart(2, '0')}:${match[2]}`;
  }

  order(start, end, label) {
    // どちらも "09:00" の形にそろっているので、文字のまま比べられる
    if (start && end && end <= start) this.fail(`${PAGE}の「${label}」の終わりの時刻が、始まりの時刻より前になっています。`);
  }

  number(value, label) {
    const text = toHalfWidth(this.text(value, label));
    if (text && !/^\d+(\.\d+)?$/.test(text)) return this.fail(`${PAGE}の「${label}」は数字で入力してください(入力: 「${value}」)。`);
    return text;
  }

  result(value, label, freeInput) {
    const text = this.text(value, label).trim();
    const choices = JUSUISO_CHOICES.result_choices;
    if (!freeInput && !choices.includes(text)) {
      return this.fail(`${PAGE}の「${label}」は ${choices.filter(Boolean).join('・')} か空欄にしてください(入力: 「${text}」)。`);
    }
    return text;
  }

  flag(value, label) {
    if (value === undefined) return false;
    if (typeof value !== 'boolean') return this.fail(`${PAGE}の「${label}」のチェックの形が正しくありません。`, false);
    return value;
  }
}

/**
 * 画面の入力を確かめる。戻り値は { errors: [利用者向けの文], values }。
 * values は errors が空のときだけ使える(1つでも間違いがあれば null)。
 * requireBasics を false にすると、建築名称・実施日などが空でもよい(標準値や書きかけを読むとき用)。
 */
export function parseJusuiso(raw, { requireBasics = true } = {}) {
  const check = new Checker();
  if (!isPlainObject(raw)) {
    return { errors: [`${PAGE}の入力の形が正しくありません。${REOPEN}`], values: null };
  }
  const texts = Object.fromEntries(TEXT_KEYS.map((key) => [key, check.text(raw[key], key)]));
  texts['建築名称'] = texts['建築名称'].trim();
  if (requireBasics && !texts['建築名称'] && !(typeof raw['建築名称'] === 'string' && raw['建築名称'].trim())) {
    check.fail(`${PAGE}の「建築名称」が入力されていません。`);
  }
  const rawTanks = check.list(raw['作業槽'], '作業槽', TANK_COUNT);
  const values = {
    ...texts,
    実施日: parseWorkDate(check, raw['実施日'], requireBasics),
    ...parseTimes(check, raw),
    補助者: padded(check.list(raw['補助者'], '補助者', HELPER_COUNT)
      .map((name, index) => check.text(name, `補助者(${index + 1})`)), HELPER_COUNT, () => ''),
    使用機器: parseMachines(check, raw['使用機器']),
    作業槽: padded(rawTanks.map((tank, index) => parseTank(check, tank, index + 1)), TANK_COUNT,
      () => Object.fromEntries(TANK_KEYS.map((key) => [key, '']))),
    点検結果: parseInspection(check, check.object(raw['点検結果'], '点検結果')),
  };
  if (requireBasics) checkComplete(check, rawTanks.length, values['点検結果']['水槽']);
  return { errors: check.errors, values: check.errors.length > 0 ? null : values };
}

function parseWorkDate(check, value, required) {
  const before = check.errors.length;
  const text = check.text(value, '実施日').trim();
  if (check.errors.length > before) return '';
  if (!text) return required ? check.fail(`${PAGE}の「実施日」が入力されていません。`) : '';
  try {
    return parseDate(text, `${PAGE}の実施日`).iso;
  } catch (error) {
    return check.fail(error.message);
  }
}

function parseTimes(check, raw) {
  const start = check.time(raw['開始'], '作業の開始');
  const end = check.time(raw['終了'], '作業の終了');
  check.order(start, end, '作業時間');
  const stops = check.list(raw['断水'], '断水時間', STOP_COUNT).map((item, index) => {
    const label = `断水時間(${index + 1})`;
    const stop = check.object(item, label);
    const stopStart = check.time(stop['開始'], `${label}の開始`);
    const stopEnd = check.time(stop['終了'], `${label}の終了`);
    if (stopStart !== null && stopEnd !== null && Boolean(stopStart) !== Boolean(stopEnd)) {
      check.fail(`${PAGE}の「${label}」は、始まりと終わりの両方を入力してください。`);
    }
    check.order(stopStart, stopEnd, label);
    return { 開始: stopStart, 終了: stopEnd };
  });
  return { 開始: start, 終了: end, 断水: padded(stops, STOP_COUNT, () => ({ 開始: '', 終了: '' })) };
}

function parseMachines(check, raw) {
  const rows = check.list(raw, '使用機器', MACHINE_ROWS).map((item, index) => {
    const label = `使用機器の${index + 1}行目`;
    const row = check.list(item, label, 4);
    return [check.text(row[0], `${label}の左`), check.flag(row[1], `${label}の左`),
      check.text(row[2], `${label}の右`), check.flag(row[3], `${label}の右`)];
  });
  return padded(rows, MACHINE_ROWS, () => ['', false, '', false]);
}

function parseTank(check, raw, number) {
  const tank = check.object(raw, `作業槽${number}`);
  return Object.fromEntries(TANK_KEYS.map((key) => {
    const label = `作業槽${number}の${key}`;
    return [key, TANK_NUMBER_KEYS.includes(key) ? check.number(tank[key], label) : check.text(tank[key], label)];
  }));
}

function parseInspection(check, raw) {
  const headings = check.list(raw['列見出し'], '点検結果の列見出し', TANK_COUNT)
    .map((text, index) => check.text(text, `点検結果の列見出し${index + 1}`));
  const items = check.list(raw['水槽'], '点検結果の水槽の項目', TANK_ITEM_LIMIT).map((value, index) => {
    const item = check.object(value, `点検結果の${index + 1}行目`);
    const name = check.text(item['項目'], `点検結果の${index + 1}行目の項目名`);
    const results = check.list(item['結果'], `点検結果「${name}」の結果`, TANK_COUNT)
      .map((result, column) => check.result(result, `点検結果「${name}」の${column + 1}列目`, name.includes(FREE_INPUT_KEYWORD)));
    return { 項目: name, 結果: padded(results, TANK_COUNT, () => '') };
  });
  const pumps = check.list(raw['ポンプ'], '点検結果のポンプ', PUMP_ROWS).map((value, index) => {
    const label = `ポンプの${index + 1}行目`;
    const row = check.list(value, label, 4);
    return [check.text(row[0], `${label}の左の項目`), check.result(row[1] ?? '', `${label}の左の結果`, false),
      check.text(row[2], `${label}の右の項目`), check.result(row[3] ?? '', `${label}の右の結果`, false)];
  });
  const notes = check.list(raw['特記事項'], '特記事項', NOTE_LINES).map((line, index) => parseNoteLine(check, line, index + 1));
  return {
    列見出し: padded(headings, TANK_COUNT, () => ''),
    水槽: items,
    ポンプ: padded(pumps, PUMP_ROWS, () => ['', '', '', '']),
    特記事項: padded(notes, NOTE_LINES, () => ''),
    特記事項の続き: parseNoteTail(check, raw['特記事項の続き']),
  };
}

/** 特記事項の1行。紙の1行に読める大きさで入る長さまで。 */
function parseNoteLine(check, value, number) {
  const text = check.text(value, `特記事項の${number}行目`, { limit: MAX_NOTE_LINE_LENGTH });
  const width = displayWidth(text);
  if (width > NOTE_LINE_MAX_WIDTH) {
    return check.fail(`特記事項の1行は全角${NOTE_LINE_MAX_WIDTH}文字までです(${number}行目が全角で約${Math.ceil(width)}文字)。`
      + '続きは次の行か「特記事項の続き」の大きい欄に書いてください。');
  }
  return text;
}

/** 特記事項の下の大きい欄。折り返したあとの行数が枠に入るかまで確かめる。 */
function parseNoteTail(check, value) {
  const text = check.text(value, '特記事項の続き', { limit: MAX_NOTE_TAIL_LENGTH, keepNewlines: true });
  if (!text) return '';
  const lines = text.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(displayWidth(line) / NOTE_TAIL_CHARS_PER_LINE)), 0);
  if (lines > NOTE_TAIL_MAX_LINES) {
    return check.fail(`「特記事項の続き」が枠に入りきりません(折り返すと約${lines}行。${NOTE_TAIL_MAX_LINES}行まで)。`
      + '文を短くするか、改行を減らしてください。');
  }
  return text;
}

/** 中身の欠けた下書きから、点検項目の無い報告書が黙ってできてしまうのを防ぐ。 */
function checkComplete(check, tankCount, items) {
  const advice = '受水槽の欄を開き直すか、標準値に戻してください。';
  if (tankCount < TANK_COUNT) {
    check.fail(`${PAGE}の作業槽が足りません(${TANK_COUNT}つ必要・現在${tankCount}つ)。${advice}`);
  }
  const names = new Set(items.map((item) => item['項目']));
  const missing = JUSUISO_DEFAULTS['点検結果']['水槽'].map((item) => item['項目']).filter((name) => !names.has(name));
  if (missing.length > 0) {
    check.fail(`点検結果の項目が足りません(${missing.slice(0, 2).join('、')}${missing.length > 2 ? ' など' : ''})。${advice}`);
  }
}
