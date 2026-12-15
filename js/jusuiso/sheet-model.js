// 「紙の模型」: 受水槽の2ページの、どこに何を書くかを紙の上の位置(用紙の左上からの pt)で持つ。
// Excel(excel-sheets.js)と PDF(pdf-pages.js)の両方がこの模型だけを見て描く。片方だけ位置がずれるのを防ぐため。
//
// 出どころ: PC版 backend\app\excel_report\front_layout.py(SheetGrid・put・underline・box)のコミット 2b8352f。
// PC版は「Excel の列と行」に書きながら位置を測るが、iPad では Excel に測らせられないので、狙いの位置だけを持つ。

import { CENTER_OFFSET_PER_PT, COVER_LEFT_PT, COVER_WIDTH_PT, PDF_CELL_PADDING_PT } from '../layout.js';
import { displayWidth } from '../text/width.js';

// ---- 設定欄 ----
export const PAPER_MARGIN_PT = COVER_LEFT_PT;   // 余白 12.7mm = 36pt(上下左右とも)
export const SAFE_WIDTH_PT = COVER_WIDTH_PT;    // 列の合計はこの幅まで(PC版の SAFE_RIGHT)
export const CELL_PADDING_PT = PDF_CELL_PADDING_PT; // セルの端から文字までのすき間
export const BODY_SIZE_PT = 10.5;
const MIN_SPACER_PT = 1.5;                      // これより細い、すき間だけの行は作らない
const MIN_ROW_HEIGHT_PT = 0.3;

/** ＭＳ 明朝で書いたときの文字の幅(全角 = 文字の大きさ、半角 = その半分の等幅)。 */
export const textWidth = (text, size) => displayWidth(text) * size;

/** 値がいちばん小さくなる番号。同じ値のときは前のほう(PC版の min と同じ選び方にするため)。 */
function indexOfNearest(values, target) {
  let best = 0;
  values.forEach((value, index) => {
    if (Math.abs(value - target) < Math.abs(values[best] - target)) best = index;
  });
  return best;
}

export class SheetModel {
  constructor(name) {
    this.name = name;
    this.columnEdges = [PAPER_MARGIN_PT]; // 列の境目。n列目は columnEdges[n-1]〜columnEdges[n]
    this.rowEdges = [PAPER_MARGIN_PT];
    this.cells = [];                      // 文字を書くセル(空欄も含む)
    this.borders = new Map();             // "行,列" → { left, top, right, bottom, diagonal }
    this.seal = null;                     // 社印を貼る位置 { left, top, width, height }
    this.shrunkTexts = [];                // 紙の幅に入らず、文字を小さくした項目(利用者に知らせるため)
  }

  // ---- 列
  setColumns(edges) {
    this.columnEdges = [...edges];
  }

  get lastColumn() {
    return this.columnEdges.length - 1;
  }

  get rightEdge() {
    return this.columnEdges.at(-1);
  }

  /** 文字の書き始めが x にいちばん近くなる列番号(1〜)。 */
  columnAt(x) {
    return indexOfNearest(this.columnEdges.slice(0, -1), x - CELL_PADDING_PT) + 1;
  }

  /** 右揃えの文字の終わりが x にいちばん近くなる列番号。 */
  columnEndingAt(x) {
    return indexOfNearest(this.columnEdges.slice(1), x + CELL_PADDING_PT) + 1;
  }

  /** x より右で、最初に始まる列番号(前の文字と重ねないため)。 */
  columnAfter(x) {
    const index = this.columnEdges.slice(0, -1).findIndex((edge) => edge >= x - 0.3);
    return index >= 0 ? index + 1 : this.lastColumn;
  }

  textStart(column) {
    return this.columnEdges[column - 1] + CELL_PADDING_PT;
  }

  textEnd(column) {
    return this.columnEdges[column] - CELL_PADDING_PT;
  }

  // ---- 行
  /** 行の帯 [上端, 下端] の並びから行を作る。帯のあいだには、すき間の行をはさむ。戻り値は各帯の行番号(1〜)。 */
  setRows(bands) {
    const rows = [];
    this.rowEdges = [PAPER_MARGIN_PT];
    const addRow = (bottom) => this.rowEdges.push(Math.max(bottom, this.rowEdges.at(-1) + MIN_ROW_HEIGHT_PT));
    for (const [top, bottom] of bands) {
      const gap = top - this.rowEdges.at(-1);
      if (gap >= MIN_SPACER_PT) {
        addRow(top);
      } else if (gap > 0.05 && rows.length > 0) {
        this.rowEdges.pop(); // ごく細い行は作らず、前の行を伸ばす
        addRow(top);
      }
      addRow(bottom);
      rows.push(this.rowEdges.length - 1);
    }
    return rows;
  }

  get lastRow() {
    return this.rowEdges.length - 1;
  }

  /** 文字の中心を center に置くための行の帯。Excel の上下中央揃えのくせ(少し下に寄る)を差し引く。 */
  static centerBand(center, half, size) {
    const shifted = center - CENTER_OFFSET_PER_PT * size;
    return [shifted - half, shifted + half];
  }

  // ---- 書く
  put(row, column, text, options = {}) {
    const cell = {
      row, column, rowEnd: row, columnEnd: column, text, size: BODY_SIZE_PT, bold: false,
      align: 'left', valign: 'center', distributed: false, shrink: false, wrap: false, choices: null, ...options,
    };
    this.cells.push(cell);
    return cell;
  }

  border(row, column) {
    const key = `${row},${column}`;
    if (!this.borders.has(key)) {
      this.borders.set(key, { row, column, left: false, top: false, right: false, bottom: false, diagonal: false });
    }
    return this.borders.get(key);
  }

  /** 下線(セルの下の罫線)。Word の文字の下線の代わり。 */
  underline(row, columnStart, columnEnd) {
    for (let column = columnStart; column <= columnEnd; column += 1) this.border(row, column).bottom = true;
  }

  /** 範囲の外枠。inside を付けると内側の線も引く(結合したセルの中は除く)。文字を置いたあとに呼ぶ。 */
  box(rowStart, columnStart, rowEnd, columnEnd, { inside = false } = {}) {
    for (let row = rowStart; row <= rowEnd; row += 1) {
      for (let column = columnStart; column <= columnEnd; column += 1) {
        const border = this.border(row, column);
        const merged = this.cells.find((cell) => cell.row <= row && row <= cell.rowEnd && cell.column <= column && column <= cell.columnEnd);
        border.left ||= column === columnStart || (inside && !(merged && merged.column < column));
        border.right ||= column === columnEnd || (inside && !(merged && column < merged.columnEnd));
        border.top ||= row === rowStart || (inside && !(merged && merged.row < row));
        border.bottom ||= row === rowEnd || (inside && !(merged && row < merged.rowEnd));
      }
    }
  }

  // ---- 読む側の道具
  /** セル(結合の範囲)の紙の上の四角。 */
  rectOf({ row, column, rowEnd = row, columnEnd = column }) {
    const left = this.columnEdges[column - 1];
    const top = this.rowEdges[row - 1];
    return { left, top, width: this.columnEdges[columnEnd] - left, height: this.rowEdges[rowEnd] - top };
  }
}
