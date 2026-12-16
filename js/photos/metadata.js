// 選ばれた写真ファイルを「読むだけ」で調べる(撮影日・XMP・全部の付加情報・SHA-256)。
// 元のファイルは変更しない(ブラウザには書き戻す手段が無い)。

import { readBoard, readBoardFromBytes } from './board.js';
import { listJpegSegments } from './jpeg-segments.js';
import { findXmpTexts } from './xmp.js';

const MAX_VALUE_CHARACTERS = 1000;   // 画像の小さい写しなど、長すぎる値で画面が重くならないように
const MAX_XMP_CHARACTERS = 100000;
const XMP_IDENTIFIER = /^http:\/\/ns\.adobe\.com\/(xap|xmp)\//;
const SKIPPED_TAGS = ['thumbnail', 'Thumbnail', 'base64', 'image'];

/**
 * 写真1枚を調べる。途中の1つが読めなくても止めず、読めなかった理由を problems に残す。
 * file: { name, type, size, lastModified } / bytes: 中身(Uint8Array) / entrance: どの入口から選んだか
 */
export async function inspectPhoto(file, bytes, entrance, { ExifReader, subtle }) {
  const problems = [];
  const result = {
    entrance,
    name: file.name,
    type: file.type || '(種類の情報なし)',
    size: file.size,
    lastModified: file.lastModified ? new Date(file.lastModified).toISOString() : '',
    sha256: '',
    shotDate: '',
    shotDatetime: '',
    shotDateSource: '',
    xmp: '',
    xmpUnreadable: false, // XMP の区画はあるのに、どの方法でも読めなかった
    board: null, // 電子小黒板の文字(小黒板の写真でなければ null のまま)
    hasTamperCheck: false, // 電子小黒板アプリが付ける改ざん検知の区画があるか
    tags: [],
    jpeg: listJpegSegments(bytes),
    problems,
  };
  result.hasTamperCheck = result.jpeg.segments.some(({ identifier }) => identifier === 'RMETA');
  if (result.jpeg.problem) problems.push(`JPEGの区画: ${result.jpeg.problem}`);
  try {
    result.sha256 = await sha256Hex(bytes, subtle);
  } catch (error) {
    problems.push(`SHA-256を計算できませんでした(${error.message})`);
  }
  try {
    // ExifReader は読み取り位置のある配列(subarray)も受け取れるが、念のため中身の範囲だけを渡す
    const groups = await ExifReader.load(toArrayBuffer(bytes), { expanded: true, includeUnknown: true, async: true });
    result.tags = flattenTags(groups);
    result.xmp = String(groups.xmp?._raw ?? '').slice(0, MAX_XMP_CHARACTERS);
    Object.assign(result, findShotDate(groups));
    result.board = readBoard(groups.xmp);
  } catch (error) {
    problems.push(`写真の付加情報を読めませんでした(${error.message})`);
  }
  readXmpDirectly(result, bytes);
  return result;
}

/** ExifReader が XMP を捨てたときの予備。「本当に無い」と「あるのに読めなかった」を見分けられるよう、使ったことを残す。 */
function readXmpDirectly(result, bytes) {
  if (result.board) return;
  const texts = findXmpTexts(bytes);
  if (!result.xmp && texts.length > 0) {
    result.xmp = texts.join('\n').slice(0, MAX_XMP_CHARACTERS);
    result.problems.push('XMPは入っていますが、いつもの方法では読めなかったので、予備の方法で読みました');
  }
  result.board = readBoardFromBytes(bytes);
  if (!result.xmp && result.jpeg.segments.some(({ identifier }) => XMP_IDENTIFIER.test(identifier))) {
    result.xmpUnreadable = true;
    result.problems.push('XMPは入っていますが、読めない形でした。この画面の「確認結果をコピー」の中身を知らせてください');
  }
}

function toArrayBuffer(bytes) {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

/** SHA-256 = ファイルの指紋。1バイトでも違えば別の値になる。パソコンで計算した値と見比べる。 */
export async function sha256Hex(bytes, subtle) {
  if (!subtle) throw new Error('この開き方では計算の機能が使えません。https の住所で開いてください');
  const digest = new Uint8Array(await subtle.digest('SHA-256', bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * 撮影日時 → 更新日時 の順に探す(PC版 photo_processing.get_shot_datetime と同じ順)。
 * shotDatetime は撮影順に並べるための "YYYY-MM-DDTHH:MM:SS"。時刻まで読めないときは '' にして、日付だけ使う。
 */
export function findShotDate(groups) {
  const candidates = [['DateTimeOriginal', '撮影日時'], ['DateTime', '更新日時(撮影日時が無いため)']];
  for (const [tagName, source] of candidates) {
    const tag = groups.exif?.[tagName];
    const raw = Array.isArray(tag?.value) ? tag.value[0] : tag?.value;
    const text = String(raw ?? '').trim().replace(/^\0+|\0+$/g, ''); // カメラによっては末尾に空の文字が付く
    const shotDate = dateIn(text);
    // 「0000:00:00」や2月30日のような壊れた日時は使わず、次の候補を試す
    if (shotDate) return { shotDate, shotDatetime: datetimeIn(text, shotDate), shotDateSource: source };
  }
  return { shotDate: '', shotDatetime: '', shotDateSource: '' };
}

const twoDigits = (text) => text.padStart(2, '0');

function dateIn(text) {
  const match = /^(\d{4}):(\d{1,2}):(\d{1,2})/.exec(text);
  if (!match) return '';
  const [year, month, day] = match.slice(1).map(Number);
  // 組み立てて読み戻す(無い日は別の日にずれるので見つかる)。0〜99年は1900年代に読み替えられるので、ここで外れる
  const check = new Date(Date.UTC(year, month - 1, day));
  const exists = check.getUTCFullYear() === year && check.getUTCMonth() === month - 1 && check.getUTCDate() === day;
  return exists ? `${match[1]}-${twoDigits(match[2])}-${twoDigits(match[3])}` : '';
}

/** 文字全体が日時の形のときだけ、時刻まで付けて返す。余計な文字が付いたものは、時刻も信用できないので使わない。 */
function datetimeIn(text, shotDate) {
  const match = /^\d{4}:\d{1,2}:\d{1,2}\s+(\d{1,2}):(\d{1,2}):(\d{1,2})$/.exec(text);
  if (!match) return '';
  const [hour, minute, second] = match.slice(1);
  if (Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59) return '';
  return `${shotDate}T${[hour, minute, second].map(twoDigits).join(':')}`;
}

/** 組(exif・xmp・iptc など)ごとの情報を、{ group, name, text } の一覧にする。 */
export function flattenTags(groups) {
  const list = [];
  for (const [group, tags] of Object.entries(groups)) {
    if (SKIPPED_TAGS.includes(group) || !tags || typeof tags !== 'object') continue;
    for (const [name, tag] of Object.entries(tags)) {
      if (SKIPPED_TAGS.includes(name) || name === '_raw') continue;
      list.push({ group, name, text: tagText(tag) });
    }
  }
  return list;
}

function tagText(tag) {
  if (tag === null || typeof tag !== 'object') return String(tag);
  let text = typeof tag.description === 'string' ? tag.description : '';
  // 説明の文が無い・中身が入れ子のものは、値をそのまま文字にして見せる
  if (!text || text.includes('[object')) text = safeJson('value' in tag ? tag.value : tag);
  return text.length > MAX_VALUE_CHARACTERS ? `${text.slice(0, MAX_VALUE_CHARACTERS)}…(全${text.length}文字)` : text;
}

function safeJson(value) {
  try {
    return JSON.stringify(value, (key, inner) => (typeof inner === 'bigint' ? String(inner) : inner)) ?? '';
  } catch (error) {
    return `(文字にできない値: ${error.message})`;
  }
}

/** 「本当に無い」と「あるのに読めなかった」を分けて出す。 */
export function xmpState({ xmp, xmpUnreadable }) {
  if (xmp) return `あり(${xmp.length}文字)`;
  return xmpUnreadable ? 'あり(読めず)' : 'なし';
}

/** 「確認結果をコピー」で渡す文章。 */
export function resultToText(result) {
  const lines = [
    `■ ${result.name}`,
    `入口: ${result.entrance}`,
    `種類: ${result.type} / 大きさ: ${result.size} バイト / 更新: ${result.lastModified || '不明'}`,
    `SHA-256: ${result.sha256 || '計算できず'}`,
    `撮影日: ${result.shotDate ? `${result.shotDate}(${result.shotDateSource})` : '読めませんでした'}`,
    `XMP: ${xmpState(result)}`,
    `改ざん検知の区画: ${result.hasTamperCheck ? 'あり' : 'なし'}`,
    ...result.problems.map((problem) => `注意: ${problem}`),
    '--- JPEGの中の区画 ---',
    ...segmentLines(result.jpeg),
    '--- 読めた付加情報 ---',
    ...(result.tags.length > 0 ? result.tags.map((tag) => `[${tag.group}] ${tag.name}: ${tag.text}`) : ['なし']),
  ];
  if (result.xmp) lines.push('--- XMPの中身 ---', result.xmp);
  return lines.join('\n');
}

export function segmentLines(jpeg) {
  if (!jpeg.isJpeg) return ['JPEGではないので、区画はありません(HEIC など)'];
  const lines = jpeg.segments.flatMap((segment) => {
    const head = `${segment.marker} / ${segment.identifier} / ${segment.size}バイト`;
    if (!segment.utf8) return [head];
    const preview = [`  UTF-8で読むと: ${segment.utf8}`];
    if (segment.shiftJis !== segment.utf8) preview.push(`  Shift_JISで読むと: ${segment.shiftJis}`);
    return [head, ...preview];
  });
  if (lines.length === 0) lines.push('追加情報の区画はありません');
  if (jpeg.trailingBytes > 0) lines.push(`絵の終わりより後ろに ${jpeg.trailingBytes} バイトのデータが付いています`);
  return lines;
}
