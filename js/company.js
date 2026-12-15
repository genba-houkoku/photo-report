// 会社の設定を確かめて、報告書に書く形にする。表紙用(会社名・電話)と、受水槽の報告書用(8項目と社印)がある。
// 本物の会社名・社印は、公開される部品には書かない。iPad の画面で入れて、その iPad の中だけに保存する。

import { COMPANY_FILE_MAX_BYTES, COMPANY_TEXT_MAX_LENGTH, SEAL_MAX_BYTES, SEAL_MAX_PIXELS } from './config.js';

// 受水槽の報告書に入る項目(PC版の会社情報のファイルと同じ名前・並び)
export const REPORT_KEYS = ['登録番号', '住所', '社名前置き', '社名', '代表者肩書', '代表者', '電話', 'FAX'];
const REQUIRED_KEYS = ['社名', '住所', '代表者']; // これが無い報告書は、誰が出したのか分からないので作らない
const WARNING_KEYS = ['登録番号', '電話', 'FAX'];

const FILE_FORMAT = 'photo-report-company';
const FILE_VERSION = 1;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

// ============================================================
// 保存してある形
// ============================================================
export const blankCompany = () => ({
  name: '', tel: '', report: Object.fromEntries(REPORT_KEYS.map((key) => [key, ''])), sealPng: null,
});

/** 下書きの company を読む。0.0.8 までは会社名と電話だけ、0.0.5 までは項目ごと無い。足りない分は空にする。 */
export function readCompany(saved) {
  const text = (value) => (typeof value === 'string' ? value : '');
  return {
    name: text(saved?.name),
    tel: text(saved?.tel),
    report: Object.fromEntries(REPORT_KEYS.map((key) => [key, text(saved?.report?.[key])])),
    sealPng: saved?.sealPng instanceof Uint8Array && !sealProblem(saved.sealPng) ? saved.sealPng : null,
  };
}

/** 上書きすると消える設定があるか。 */
export function hasCompany({ name, tel, report, sealPng }) {
  return [name, tel, ...Object.values(report)].some((text) => text.trim()) || sealPng !== null;
}

// ============================================================
// 報告書を作るときの確かめ
// ============================================================
/**
 * draft の company(入力したままの文字)から { errors, company } を作る。errors が空のときだけ company が使える。
 * withJusuiso = 受水槽の報告書を付けるか。付けないときは、受水槽用の項目が空でも止めない。
 */
export function prepareCompany({ name, tel, report = {}, sealPng = null }, withJusuiso = false) {
  const texts = Object.fromEntries(REPORT_KEYS.map((key) => [key, (report[key] ?? '').trim()]));
  const company = {
    name: name.trim(),
    tel: withMark(tel.trim(), '℡'),
    report: { ...texts, 電話: withMark(texts.電話, '電話'), FAX: withMark(texts.FAX, 'FAX') },
    sealPng,
  };
  const errors = [];
  // 会社名が空のまま、お客様に渡してしまわないように止める
  if (!company.name) errors.push('会社名が入力されていません。「設定と確認」の「会社の設定」に入力してください。');
  const missing = withJusuiso ? missingReportKeys(company) : [];
  if (missing.length > 0) {
    errors.push(`受水槽の報告書に入れる会社の「${missing.join('」「')}」が入力されていません。`
      + '「設定と確認」の「会社の設定」で、会社設定ファイルを読み込むか、入力してください。');
  }
  return errors.length > 0 ? { errors, company: null } : { errors, company };
}

/** 受水槽の報告書を作れない原因になる、空の項目。 */
export const missingReportKeys = ({ report }) => REQUIRED_KEYS.filter((key) => !report[key].trim());

/** iPad では「℡」などを打ちにくいので、番号だけなら PC版と同じ印を前に付ける。 */
function withMark(number, mark) {
  return /^[0-9０-９(（+＋]/.test(number) ? `${mark}${number}` : number;
}

/** 無くても作れるが、入れ忘れに気づけるように知らせる。 */
export function companyWarnings({ tel, report, sealPng }, withJusuiso = false) {
  const warnings = tel ? [] : ['電話番号が空なので、表紙に電話は入っていません。'];
  if (!withJusuiso) return warnings;
  const missing = [...WARNING_KEYS.filter((key) => !report[key]), ...(sealPng ? [] : ['社印'])];
  if (missing.length > 0) warnings.push(`受水槽の報告書の会社の欄に、「${missing.join('」「')}」は入っていません(会社の設定が空のため)。`);
  return warnings;
}

// ============================================================
// 会社設定ファイル(tools/make-company-setting.py で作る JSON)
// ============================================================
/**
 * ファイルの中身(Uint8Array)から company を作る。だめなときは、理由を日本語で書いたエラーを投げる。
 * 1つでもおかしければ全部やめる(半分だけ入ると、古い設定と混ざったことに気づけないため)。
 */
export function parseCompanyFile(bytes) {
  if (bytes.length > COMPANY_FILE_MAX_BYTES) {
    throw new Error(`ファイルが大きすぎます(上限 ${COMPANY_FILE_MAX_BYTES / 1024 / 1024}MB)。会社設定ファイルではない可能性があります。`);
  }
  let data;
  try {
    data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new Error('中身を読めません。会社設定ファイルではないか、途中で壊れています。');
  }
  if (data?.format !== FILE_FORMAT) throw new Error('会社設定ファイルではありません。');
  if (data.version !== FILE_VERSION) {
    throw new Error(`このアプリでは読めない版のファイルです(ファイルの版 ${String(data.version)}・読める版 ${FILE_VERSION})。アプリを新しくするか、ファイルを作り直してください。`);
  }
  const cover = readTexts(data, '表紙', ['社名', '電話']);
  return { name: cover.社名, tel: cover.電話, report: readTexts(data, '会社', REPORT_KEYS), sealPng: readSeal(data.社印PNG) };
}

function readTexts(data, group, keys) {
  const wrong = keys.filter((key) => typeof data[group]?.[key] !== 'string');
  if (wrong.length > 0) throw new Error(`ファイルに足りない項目があります(${group}の「${wrong.join('」「')}」)。ファイルを作り直してください。`);
  return Object.fromEntries(keys.map((key) => {
    const text = data[group][key].trim();
    if (text.length > COMPANY_TEXT_MAX_LENGTH || /[\r\n]/.test(text)) {
      throw new Error(`${group}の「${key}」が長すぎるか、改行が入っています(1行・${COMPANY_TEXT_MAX_LENGTH}文字まで)。`);
    }
    return [key, text];
  }));
}

function readSeal(base64) {
  if (base64 === '' || base64 === undefined || base64 === null) return null; // 社印なしのファイルも使える
  let binary;
  try {
    if (typeof base64 !== 'string') throw new TypeError('文字ではない');
    binary = atob(base64);
  } catch {
    throw new Error('社印の画像を読めません。ファイルを作り直してください。');
  }
  const png = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  const problem = sealProblem(png);
  if (problem) throw new Error(problem);
  return png;
}

/** 社印として使える PNG か。問題があれば理由の文、なければ ''。 */
export function sealProblem(png) {
  if (png.length < 33 || PNG_SIGNATURE.some((byte, index) => png[index] !== byte)) return '社印が PNG という種類の画像ではありません。';
  if (png.length > SEAL_MAX_BYTES) return `社印の画像が大きすぎます(上限 ${SEAL_MAX_BYTES / 1024}KB)。`;
  // PNG は、必ず先頭の決まった場所に幅と高さが書いてある
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const [width, height] = [view.getUint32(16), view.getUint32(20)];
  if (width === 0 || height === 0 || width > SEAL_MAX_PIXELS || height > SEAL_MAX_PIXELS) {
    return `社印の画像の縦横が大きすぎるか、正しくありません(縦横とも${SEAL_MAX_PIXELS}ドットまで)。`;
  }
  return isCompletePng(png, view) ? '' : '社印の画像が途中で切れています。';
}

/** PNG は「長さ・名前・中身・確かめの数」の区画が並び、IEND で終わる。途中で切れた画像もブラウザは半分だけ表示してしまうので、最後まであるかを見る。 */
function isCompletePng(png, view) {
  let position = PNG_SIGNATURE.length;
  while (position + 12 <= png.length) {
    const name = String.fromCharCode(...png.subarray(position + 4, position + 8));
    position += 12 + view.getUint32(position);
    if (name === 'IEND') return position <= png.length;
  }
  return false;
}
