// 紙の模型から Excel のシート「報告書」「点検結果」を作る。
//
// 列の幅の決め方(ここがくずれると全部の文字がずれる):
//   報告書の模型は細い列が100本ある。そのまま Excel の列にすると、1本ごとの画面の点(ピクセル)への丸めが
//   100回積もって全体の幅がくずれる。そこで、
//   1. 文字の始まり・終わりに使っていない境目を捨てて、列の数を減らす
//   2. どの拡大率(100%・125%・150%)で開いても、丸めた幅の「左端からの合計」が狙いからずれないように、
//      1本ずつ幅を選ぶ。印刷の幅も、画面の点に丸めた幅から決まる(2026-12-15 Excel で実測)

import { pageSetup, protectText } from '../excel/common.js';
import { EMU_PER_PIXEL, EXCEL_FONT_NAME, mmToColumnWidth, ptToEmu, ptToMm } from '../layout.js';

const WIDTH_STEP = 1 / 256;            // Excel が列の幅を覚える細かさ
const WIDTH_SEARCH = 0.15;             // 狙いの幅から前後に探す範囲(数字の幅が1。画面の1点より少し広い)
// 標準フォント(Calibri 11)の数字1文字の幅を、画面の点の数で表したもの。拡大率100%・125%・150% の順。
// 125% は実測で確かめた。100%・150% は Excel の計算のしかたからの値で、実物では未確認
const DIGIT_WIDTHS_PX = [7, 9, 11];
// 行は、入れた高さより少し高く印刷される(この Excel の実測で約1.004〜1.006倍)。1行では見えない差でも、
// このページは行が多く、下の端で4pt ほどになるので、ここで割り戻す
const ROW_PRINT_STRETCH = 1.004;
const THIN = { style: 'thin' };
const VERTICAL = { top: 'top', center: 'middle' };
const CHOICE_NOTE_STYLE = 'information';
const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const SEAL_BROKEN = '社印の画像(PNG)が読めませんでした。「会社の設定」で、社印の画像をもう一度選んでください。';

/** 壊れた画像を入れると「開けない Excel」になるので、作る前に止める。社印が無いのは間違いではない。 */
export function checkSeal(sealPng) {
  if (!sealPng) return;
  if (!(sealPng instanceof Uint8Array) || PNG_HEAD.some((byte, index) => sealPng[index] !== byte)) throw new Error(SEAL_BROKEN);
}

/** 2ページを足す。戻り値は hideNumberWarnings に渡す [シートの番号, 数字だけの文字が入ったセルの一覧]。 */
export function addJusuisoSheets(workbook, models, { sealPng, printScale }) {
  return models.map((model) => addModelSheet(workbook, model, sealPng, printScale));
}

function addModelSheet(workbook, model, sealPng, printScale) {
  const edges = usedEdges(model);
  const columnFrom = (column) => edges.indexOf(model.columnEdges[column - 1]) + 1; // 模型の列の左端から始まる列
  const columnTo = (column) => edges.indexOf(model.columnEdges[column]);           // 模型の列の右端で終わる列
  const sheet = workbook.addWorksheet(model.name, {
    views: [{ showGridLines: false }], // 表示の設定は省かない(無いと Excel で行の高さが縮む。decision-log 2026-12-15)
  });
  columnWidths(edges, printScale.x).forEach((width, index) => { sheet.getColumn(index + 1).width = width; });
  model.rowEdges.slice(1).forEach((bottom, index) => {
    sheet.getRow(index + 1).height = (bottom - model.rowEdges[index]) / printScale.y / ROW_PRINT_STRETCH;
  });
  const lastColumnLetter = sheet.getColumn(edges.length - 1).letter;
  Object.assign(sheet.pageSetup, pageSetup(lastColumnLetter, model.lastRow, { onePage: true }));

  const numberCells = [];
  for (const cell of model.cells) {
    const column = columnFrom(cell.column);
    // 左揃えの文字は、自分の列からはみ出して右の空いた列に続く。1列だけのセルは結合しない
    const columnEnd = cell.columnEnd > cell.column ? columnTo(cell.columnEnd) : column;
    if (columnEnd > column || cell.rowEnd > cell.row) sheet.mergeCells(cell.row, column, cell.rowEnd, columnEnd);
    const target = sheet.getCell(cell.row, column);
    writeCell(target, cell);
    if (/^\d+(\.\d+)?$/.test(cell.text)) numberCells.push(target.address);
  }
  for (const border of model.borders.values()) {
    // 下線の途中の列は境目を捨ててあるので、その列を含む Excel の列に引く
    const left = model.columnEdges[border.column - 1];
    const right = model.columnEdges[border.column];
    const index = edges.findLastIndex((edge) => edge <= left);
    drawBorder(sheet.getCell(border.row, index + 1), border, { isFirst: edges[index] === left, isLast: edges[index + 1] === right });
  }
  if (model.seal && sealPng) addSeal(workbook, sheet, model, edges, sealPng);
  return [sheet.id, numberCells];
}

// ============================================================
// 列
// ============================================================
/** 模型の列の境目のうち、Excel でも要るものだけを左から順に返す。 */
function usedEdges(model) {
  const used = new Set([model.columnEdges[0], model.rightEdge]);
  const rowsWithRight = new Map(); // 右揃えの数字の、すぐ左にあるセルを探すため
  for (const cell of model.cells) {
    used.add(model.columnEdges[cell.column - 1]);
    // 右揃え・結合は、終わりの位置にも意味がある
    if (cell.align === 'right' || cell.columnEnd > cell.column) used.add(model.columnEdges[cell.columnEnd]);
    const left = rowsWithRight.get(cell.row);
    // 右揃えの数字は左へはみ出して表示される。左の見出しのセルが広いと、そこで数字が切れるので細くしておく
    if (cell.align === 'right' && left) used.add(model.columnEdges[left.column]);
    rowsWithRight.set(cell.row, cell);
  }
  for (const { row, column, left, right, bottom } of model.borders.values()) {
    const sameLine = (other) => model.borders.get(`${row},${other}`)?.bottom === bottom;
    if (left || !sameLine(column - 1)) used.add(model.columnEdges[column - 1]);
    if (right || !sameLine(column + 1)) used.add(model.columnEdges[column]);
  }
  if (model.seal) used.add(model.seal.left); // 社印の左端を列の境目に合わせると、列の幅の補正の影響を受けない
  return [...used].sort((a, b) => a - b);
}

/** Excel が画面に出すときの列の幅(点の数)。digitWidth は数字1文字の幅。 */
export function screenPixels(width, digitWidth) {
  return Math.floor((Math.floor(256 * width + Math.floor(128 / digitWidth)) / 256) * digitWidth);
}

/** 列の幅(標準フォントの数字の文字数)を左から順に決める。どの拡大率でも、左端からの合計が狙いに近い幅を選ぶ。 */
export function columnWidths(edges, scaleX) {
  const toCharacters = (points) => mmToColumnWidth(ptToMm(points) / scaleX);
  const totals = DIGIT_WIDTHS_PX.map(() => 0);
  return edges.slice(1).map((edge, index) => {
    const target = toCharacters(edge - edges[0]);
    const wanted = toCharacters(edge - edges[index]);
    let best = null;
    for (let step = Math.ceil((wanted - WIDTH_SEARCH) / WIDTH_STEP); step * WIDTH_STEP <= wanted + WIDTH_SEARCH; step += 1) {
      const width = step * WIDTH_STEP;
      const pixels = DIGIT_WIDTHS_PX.map((digit) => screenPixels(width, digit));
      if (pixels.some((count) => count < 1)) continue; // 幅0の列は隠れてしまう
      const worst = Math.max(...DIGIT_WIDTHS_PX.map((digit, i) => Math.abs(totals[i] + pixels[i] / digit - target)));
      const score = worst + Math.abs(width - wanted) / 1000; // 同じ良さなら、狙いの幅に近いほう
      if (!best || score < best.score) best = { width, pixels, score };
    }
    DIGIT_WIDTHS_PX.forEach((digit, i) => { totals[i] += best.pixels[i] / digit; });
    return best.width;
  });
}

// ============================================================
// セル
// ============================================================
function writeCell(target, cell) {
  // 空の文字("")を入れると「空でないセル」になり、隣の文字がそこで切れる。空欄は値なしにする
  if (cell.text) target.value = protectText(cell.text);
  // 全部「文字列」の書式にする。「10/10」が日付に化けないためと、PC版の読み込みがこの書式のセルを
  // 「アプリが値を書いたセル」とみなすため(空欄のセルにも要る)
  target.numFmt = '@';
  target.font = { name: EXCEL_FONT_NAME, size: cell.size, bold: cell.bold };
  target.alignment = {
    horizontal: cell.distributed ? 'distributed' : cell.align,
    vertical: VERTICAL[cell.valign],
    shrinkToFit: cell.shrink,
    wrapText: cell.wrap,
  };
  if (cell.choices) {
    target.dataValidation = {
      type: 'list', allowBlank: true, formulae: [`"${cell.choices.join(',')}"`],
      errorStyle: CHOICE_NOTE_STYLE, showErrorMessage: false, // 一覧に無い文字も入力できるようにしておく
    };
  }
}

function drawBorder(target, border, { isFirst, isLast }) {
  const lines = { ...target.border };
  if (border.left && isFirst) lines.left = THIN;
  if (border.right && isLast) lines.right = THIN;
  if (border.top) lines.top = THIN;
  if (border.bottom) lines.bottom = THIN;
  if (border.diagonal) lines.diagonal = { ...THIN, up: true };
  // 結合したセルどうしは書式の入れ物を共有しているので、写しを作ってから変える(隣のセルの線まで変わるため)
  target.style = { ...target.style, border: lines };
}

// ============================================================
// 社印・画面の印
// ============================================================
/** 社印を貼る。写真と同じく実寸で印刷されるので、大きさは補正しない。 */
function addSeal(workbook, sheet, model, edges, sealPng) {
  const { left, top, width, height } = model.seal;
  const column = edges.findLastIndex((edge) => edge <= left);
  const row = model.rowEdges.findLastIndex((edge) => edge <= top);
  const imageId = workbook.addImage({ buffer: sealPng, extension: 'png' });
  sheet.addImage(imageId, {
    tl: { nativeCol: column, nativeColOff: ptToEmu(left - edges[column]), nativeRow: row, nativeRowOff: ptToEmu(top - model.rowEdges[row]) },
    ext: { width: ptToEmu(width) / EMU_PER_PIXEL, height: ptToEmu(height) / EMU_PER_PIXEL },
    editAs: 'oneCell',
  });
}

/**
 * 「数値が文字列として保存されています」の緑の三角を、数字だけのセルで出さないようにする(PC版と同じ)。
 * ExcelJS にはこの設定が無いので、書き出しの直前にシートの中身へ1行足す。部品(vendor)は書き換えない。
 */
export function hideNumberWarnings(workbook, numberCellsOfSheets) {
  const writer = workbook.xlsx;
  const original = writer.addWorksheets;
  const cellsByFile = new Map(numberCellsOfSheets.map(([id, cells]) => [`xl/worksheets/sheet${id}.xml`, cells]));
  writer.addWorksheets = (zip, model) => original.call(writer, {
    append: (data, options) => {
      const cells = cellsByFile.get(options.name) ?? [];
      zip.append(cells.length > 0 ? withIgnoredErrors(data, cells) : data, options);
    },
  }, model);
}

function withIgnoredErrors(xml, cells) {
  const element = `<ignoredErrors><ignoredError sqref="${cells.join(' ')}" numberStoredAsText="1"/></ignoredErrors>`;
  // 決まった順番(印刷の設定のあと・図の前)でないと「壊れたファイル」になる
  const next = xml.includes('<drawing ') ? '<drawing ' : '</worksheet>';
  return xml.replace(next, () => element + next);
}
