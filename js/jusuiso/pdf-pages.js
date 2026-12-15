// 紙の模型を、PDF に重ねる絵(canvas)に描く。座標は用紙の左上からの pt。
// Excel のセルの見え方(はみ出し・縮小して全体を表示・折り返し・均等割り・斜線)をまねる。
//
// 文字は1文字ずつ、ＭＳ 明朝と同じ升目(全角 = 文字の大きさ、半角 = その半分)に置く。
// なぜ: iPad には ＭＳ 明朝が無く、代わりの明朝体は英数字の幅が違う。そのまま書くと数字が隣の見出しに重なるため。

import { CENTER_OFFSET_PER_PT, PDF_BASELINE_FROM_CENTER, PDF_CELL_TOP_PADDING_PT, PDF_FONT_FAMILY } from '../layout.js';
import { displayWidth, wrapText } from '../text/width.js';
import { CELL_PADDING_PT } from './sheet-model.js';

// ---- 設定欄 ----
const BORDER_WIDTH_PT = 0.96;          // Excel の細線を PDF に出したときの太さ(実測)
const BORDER_SHIFT_PT = 0.48;          // Excel の線は、境目の右側・下側に引かれる(実測)
const WRAP_LINE_PER_SIZE = 12.25 / 11; // 折り返した行の送り ÷ 文字の大きさ(Excel で ＭＳ 明朝 11pt を測った値)
const SHRINK_STEP = 0.97;
// 文字は大きく書いてから縮める。10.5 のような小さい大きさのままだと、字の幅を整数に丸めるブラウザがあるため
const FONT_MAGNIFY = 20;

/** 模型の1ページを描く。 */
export function drawModelPage(context, model) {
  drawBorders(context, model);
  for (const cell of model.cells) {
    if (cell.text.trim()) drawCellText(context, model.rectOf(cell), cell);
  }
}

// ============================================================
// 文字
// ============================================================
const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('ja', { granularity: 'grapheme' }) : null;

/** 見た目の1文字ずつに分ける(濁点が別になっている文字や絵文字を、途中で分けないため)。 */
const splitCharacters = (text) => (segmenter ? Array.from(segmenter.segment(text), (part) => part.segment) : Array.from(text));
const cellWidthOf = (character, size) => displayWidth(Array.from(character)[0]) * size;
const lineWidth = (text, size) => splitCharacters(text).reduce((sum, character) => sum + cellWidthOf(character, size), 0);

/** 左端 x から、文字を升目に沿って書く。gap は文字と文字のあいだに足す幅(均等割り用)。 */
function drawText(context, text, x, baseline, size, bold, gap = 0) {
  context.font = `${bold ? 'bold ' : ''}${size * FONT_MAGNIFY}px ${PDF_FONT_FAMILY}`;
  context.textAlign = 'left';
  context.textBaseline = 'alphabetic';
  let left = x;
  for (const character of splitCharacters(text)) {
    const room = cellWidthOf(character, size);
    if (character.trim()) {
      const natural = context.measureText(character).width / FONT_MAGNIFY;
      const squeeze = natural > room ? room / natural : 1; // 升目より広い字(W など)は、横だけ細くする
      context.save();
      context.translate(left + (room - natural * squeeze) / 2, baseline);
      context.scale(squeeze / FONT_MAGNIFY, 1 / FONT_MAGNIFY);
      context.fillText(character, 0, 0);
      context.restore();
    }
    left += room + gap;
  }
}

function drawCellText(context, rect, cell) {
  if (cell.wrap) {
    drawWrapped(context, rect, cell);
    return;
  }
  const left = rect.left + CELL_PADDING_PT;
  const right = rect.left + rect.width - CELL_PADDING_PT;
  const fullWidth = lineWidth(cell.text, cell.size);
  const size = cell.shrink && fullWidth > right - left ? (cell.size * (right - left)) / fullWidth : cell.size;
  const width = lineWidth(cell.text, size);
  const center = rect.top + rect.height / 2 + CENTER_OFFSET_PER_PT * size;
  const baseline = center + size * PDF_BASELINE_FROM_CENTER;
  if (cell.distributed) {
    // 均等割り: 最初の文字を左端、最後の文字を右端にそろえる。1文字だけなら中央
    const gaps = splitCharacters(cell.text).length - 1;
    const rest = right - left - width;
    drawText(context, cell.text, gaps > 0 ? left : left + rest / 2, baseline, size, cell.bold, gaps > 0 ? rest / gaps : 0);
    return;
  }
  const x = { left, center: (left + right - width) / 2, right: right - width }[cell.align];
  drawText(context, cell.text, x, baseline, size, cell.bold);
}

/** 枠の中で折り返して上から書く。行の数で入りきらないときは、最後の行が消えないように文字を少し縮める。 */
function drawWrapped(context, rect, cell) {
  let { size } = cell;
  let lines;
  for (;;) {
    const currentSize = size;
    lines = wrapText(cell.text, rect.width - 2 * CELL_PADDING_PT, (text) => lineWidth(text, currentSize));
    if (lines.length * size * WRAP_LINE_PER_SIZE <= rect.height - PDF_CELL_TOP_PADDING_PT || size < 1) break;
    size *= SHRINK_STEP;
  }
  lines.forEach((line, index) => {
    const center = rect.top + PDF_CELL_TOP_PADDING_PT + (index + 0.5) * size * WRAP_LINE_PER_SIZE;
    drawText(context, line, rect.left + CELL_PADDING_PT, center + size * PDF_BASELINE_FROM_CENTER, size, cell.bold);
  });
}

// ============================================================
// 罫線と斜線
// ============================================================
/**
 * まっすぐ続く線は1本にまとめて引く。
 * なぜ: セルごとに引くと、共有する線や継ぎ目で半透明の縁が重なり、そこだけ濃く見えるため。
 */
function drawBorders(context, model) {
  const horizontal = new Map(); // 高さ → [始まり, 終わり] の一覧
  const vertical = new Map();   // 横の位置 → [始まり, 終わり] の一覧
  const add = (lines, position, from, to) => lines.set(position, [...(lines.get(position) ?? []), [from, to]]);
  const draw = (x1, y1, x2, y2, cap) => {
    context.lineCap = cap;
    context.beginPath();
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
    context.stroke();
  };
  context.save();
  context.lineWidth = BORDER_WIDTH_PT;
  context.translate(BORDER_SHIFT_PT, BORDER_SHIFT_PT);
  for (const border of model.borders.values()) {
    const { columnEdges, rowEdges } = model;
    const [left, right] = [columnEdges[border.column - 1], columnEdges[border.column]];
    const [top, bottom] = [rowEdges[border.row - 1], rowEdges[border.row]];
    if (border.left) add(vertical, left, top, bottom);
    if (border.right) add(vertical, right, top, bottom);
    if (border.top) add(horizontal, top, left, right);
    if (border.bottom) add(horizontal, bottom, left, right);
    if (border.diagonal) draw(left, bottom, right, top, 'butt');
  }
  // 端を四角く延ばして(square)、表の角に切れ目を作らない
  for (const [y, parts] of horizontal) joinParts(parts).forEach(([from, to]) => draw(from, y, to, y, 'square'));
  for (const [x, parts] of vertical) joinParts(parts).forEach(([from, to]) => draw(x, from, x, to, 'square'));
  context.restore();
}

/** 重なる・つながる区間を1つにまとめる。 */
export function joinParts(parts) {
  const joined = [];
  for (const [from, to] of [...parts].sort((a, b) => a[0] - b[0])) {
    const last = joined.at(-1);
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else joined.push([from, to]);
  }
  return joined;
}
