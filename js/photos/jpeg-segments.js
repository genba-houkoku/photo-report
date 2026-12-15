// JPEG の中の「区画」(写真の絵とは別に埋め込まれた追加情報の入れ物)を一覧にする。
// なぜ: 電子小黒板の情報が、Exif・XMP・それ以外のどの区画に入っているか分からないので、
// ExifReader が知らない区画も含めて、種類・識別名・大きさ・中身の先頭を全部見えるようにする。

const PREVIEW_BYTES = 4000;
const PREVIEW_CHARACTERS = 600;
const MARKER_NAMES = {
  0xc0: 'SOF0(絵の大きさ)', 0xc2: 'SOF2(絵の大きさ)', 0xc4: 'DHT', 0xda: 'SOS(絵の始まり)',
  0xdb: 'DQT', 0xdd: 'DRI', 0xfe: 'COM(コメント)',
};
// 中身が絵や色の表で、文字として読んでも意味がない区画
const BINARY_IDENTIFIERS = ['ICC_PROFILE', 'MPF'];

export function isJpeg(bytes) {
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8;
}

/**
 * 戻り値: { isJpeg, segments: [{ marker, identifier, size, offset, utf8, shiftJis }], trailingBytes, problem }
 * APP と COM だけを segments に入れる(ほかは絵を作るための表なので省く)。
 * trailingBytes = 絵の終わりより後ろに付いているデータの大きさ。
 */
export function listJpegSegments(bytes) {
  if (!isJpeg(bytes)) return { isJpeg: false, segments: [], trailingBytes: 0, problem: '' };
  const segments = [];
  let position = 2;
  while (position < bytes.length) {
    if (bytes[position] !== 0xff) {
      return { isJpeg: true, segments, trailingBytes: 0, problem: `${position}バイト目で区画の並びが崩れています` };
    }
    while (bytes[position] === 0xff) position += 1; // 0xFF の詰め物を飛ばす
    const marker = bytes[position];
    position += 1;
    if (marker === 0xd9) { // 絵の終わり
      return { isJpeg: true, segments, trailingBytes: bytes.length - position, problem: '' };
    }
    if (position + 2 > bytes.length) break;
    const length = bytes[position] * 256 + bytes[position + 1];
    if (length < 2 || position + length > bytes.length) break;
    if ((marker >= 0xe0 && marker <= 0xef) || marker === 0xfe) {
      segments.push(describeSegment(marker, bytes.subarray(position + 2, position + length), position - 2));
    }
    position += length;
    if (marker === 0xda) position = endOfScan(bytes, position);
  }
  return { isJpeg: true, segments, trailingBytes: 0, problem: 'ファイルが途中で切れています(絵の終わりの印がありません)' };
}

/** 絵のデータを読み飛ばして、次の区画の印の位置を返す。 */
function endOfScan(bytes, start) {
  let position = bytes.indexOf(0xff, start);
  while (position !== -1 && position + 1 < bytes.length) {
    const next = bytes[position + 1];
    // 00 と D0〜D7 は絵のデータの一部、FF は詰め物
    if (next !== 0 && next !== 0xff && !(next >= 0xd0 && next <= 0xd7)) return position;
    position = bytes.indexOf(0xff, position + 1);
  }
  return bytes.length;
}

function describeSegment(marker, data, offset) {
  const identifier = readIdentifier(data);
  const name = marker === 0xfe ? MARKER_NAMES[0xfe] : `APP${marker - 0xe0}`;
  const isBinary = BINARY_IDENTIFIERS.includes(identifier);
  return {
    marker: name,
    identifier,
    size: data.length,
    offset,
    // 日本の機器は Shift_JIS で書くことがあるので、両方の読み方を見せる
    utf8: isBinary ? '' : readablePreview(data, 'utf-8'),
    shiftJis: isBinary ? '' : readablePreview(data, 'shift_jis'),
  };
}

/** 区画の先頭にある識別名(最初の 0 まで)。文字でなければ16進で返す。 */
function readIdentifier(data) {
  const end = data.subarray(0, 80).indexOf(0);
  const head = data.subarray(0, end === -1 ? 24 : end);
  const isText = head.length > 0 && head.every((byte) => byte >= 0x20 && byte < 0x7f);
  if (isText) return String.fromCharCode(...head);
  const hex = Array.from(data.subarray(0, 12), (byte) => byte.toString(16).padStart(2, '0')).join(' ');
  return hex ? `(文字ではない: ${hex})` : '(空)';
}

/** 区画の先頭を文字として読み、読めない部分を「·」1つにまとめる。 */
function readablePreview(data, encoding) {
  const text = new TextDecoder(encoding).decode(data.subarray(0, PREVIEW_BYTES));
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\x00-\x1f\x7f-\x9f�]+/g, '·').slice(0, PREVIEW_CHARACTERS);
}
