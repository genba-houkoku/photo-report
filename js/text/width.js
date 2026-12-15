// 文字の幅の数え方と、行の折り返し。

// 全角として数える「幅があいまいな文字」(× ± ° など)。PC版は unicodedata の幅 F・W・A を全角としている
const AMBIGUOUS_LATIN = '¡¤§¨ª\u00ad®°±²³´¶·¸¹º¼½¾¿ÆÐ×ØÞßàáæèéêìíðòó÷øùúüþ';

/** 全角1文字 = 1、半角1文字 = 0.5 として数える(PC版 report_layout.display_width と同じ考え方)。 */
export function displayWidth(text) {
  let width = 0;
  for (const character of text) width += isFullWidth(character) ? 1 : 0.5;
  return width;
}

function isFullWidth(character) {
  const code = character.codePointAt(0);
  if (code < 0xa1) return false;
  if (code < 0x100) return AMBIGUOUS_LATIN.includes(character);
  if (code < 0x391) return false;                      // アクセント付きの欧文
  if (code >= 0xff61 && code <= 0xffdc) return false;  // 半角カナ
  if (code >= 0xffe8 && code <= 0xffee) return false;  // 半角の記号
  return true;
}

/** 1行に chars 文字入る欄で、text が何行になるかの目安。 */
export function wrappedLineCount(text, charsPerLine) {
  return Math.max(1, Math.ceil(displayWidth(text) / charsPerLine));
}

// 行の先頭に来ると読みにくい文字(句読点・閉じかっこ・小さい文字など)
const NOT_AT_LINE_START = '、。，．,.)）」』】〕］｝〉》・:;：；!?！？ーぁぃぅぇぉっゃゅょァィゥェォッャュョ々';

/**
 * 幅 maxWidth に収まるように折り返した行の一覧を返す。measure(文字) は幅を返す関数。
 * canvas には自動の折り返しが無いので、1文字ずつ足して測る。
 */
export function wrapText(text, maxWidth, measure) {
  const lines = [];
  for (const paragraph of text.split('\n')) {
    let current = [];
    for (const character of paragraph) {
      if (current.length > 0 && measure(current.join('') + character) > maxWidth) {
        // 句読点などが行の先頭に来るときは、前の1文字も一緒に次の行へ送る
        const carried = NOT_AT_LINE_START.includes(character) && current.length > 1 ? [current.pop()] : [];
        lines.push(current.join(''));
        current = carried;
      }
      current.push(character);
    }
    lines.push(current.join(''));
  }
  return lines;
}
