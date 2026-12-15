// 「8 点検結果」のページの配置。
// 出どころ: PC版 backend\app\excel_report\front_check.py のコミット 2b8352f。
// 5列の表(項目・槽4つ)。もとの Word 見本は右の余白の外まではみ出していたので、列幅だけを余白の内側に詰めてある。

import {
  BODY_SIZE_PT, CELL_PADDING_PT, PAPER_MARGIN_PT, SAFE_WIDTH_PT, SheetModel, textWidth,
} from './sheet-model.js';

// ---- 設定欄 ----
export const CHECK_PAGE_NAME = '点検結果';
const PUMP_SIZE = 11;      // ポンプ・特記事項の文字の大きさ(見本でここだけ少し大きい)
const SMALL_SIZE = 8;      // 長い項目名の文字の大きさ
const SLASH = '／';        // 結果がこれのマスには、文字の代わりに斜線を引く
const JUDGE_CHOICES = ['〇', '△', '×', '━━', SLASH];
const COLUMN_COUNT = 5;
const SOURCE_COLUMNS = [37.1, 148.6, 258.6, 368.6, 478.6, 588.6]; // 見本の表の列の境目
const HEADING_CENTERS = [67.65, 85.2]; // 表の上の2行(文字の中心)
const HEADING_HALF = 8;
// 行の境目(見本の罫線の位置)
const TANK_EDGES = [94.3, 112.6, 130.8, 149.0, 167.3, 185.5, 203.8, 222.0, 240.2, 258.5, 276.7,
  294.9, 313.2, 331.4, 349.6, 367.9, 386.1, 404.3, 422.6, 440.8];
const PUMP_EDGES = [477.3, 495.5, 513.7, 532.0];         // 「(2)ポンプ」の行 + 3行 の下端
const NOTE_EDGES = [568.4, 586.7, 604.9, 623.1, 769.0];  // 「(3)特記事項」+ 3行 + 下の大きい枠 の下端
const TANK_ROW_COUNT = TANK_EDGES.length - 1;            // 見出し1行 + 項目18行

/** 点検結果ページの模型を作る。content は toFrontContent の戻り値。 */
export function buildCheckPage(content) {
  const data = content['点検結果'];
  const model = new SheetModel(CHECK_PAGE_NAME);
  const sourceWidth = SOURCE_COLUMNS.at(-1) - SOURCE_COLUMNS[0];
  model.setColumns(SOURCE_COLUMNS.map((x) => PAPER_MARGIN_PT + ((x - SOURCE_COLUMNS[0]) * SAFE_WIDTH_PT) / sourceWidth));
  const edges = [...TANK_EDGES, ...PUMP_EDGES, ...NOTE_EDGES];
  const [titleRow, legendRow, ...tableRows] = model.setRows([
    ...HEADING_CENTERS.map((center) => SheetModel.centerBand(center, HEADING_HALF, BODY_SIZE_PT)),
    ...edges.slice(1).map((bottom, index) => [edges[index], bottom]),
  ]);
  model.put(titleRow, 1, '8　点検結果');
  model.put(legendRow, 1, '　（1） 水　　槽');
  model.put(legendRow, COLUMN_COUNT, '判定　〇：良好・異常無し　△：少・要経過観察　×：多・処置が必要', { align: 'right' });

  putTankTable(model, tableRows.slice(0, TANK_ROW_COUNT), data);
  putPumpTable(model, tableRows.slice(TANK_ROW_COUNT, TANK_ROW_COUNT + PUMP_EDGES.length), data);
  putNotes(model, tableRows.slice(TANK_ROW_COUNT + PUMP_EDGES.length), data);
  return model;
}

/** (1) 水槽の表。見出し行 + 項目の行。 */
function putTankTable(model, rows, data) {
  data['列見出し'].forEach((heading, index) => model.put(rows[0], index + 2, heading, { align: 'center', shrink: true }));
  const labelWidth = model.columnEdges[1] - model.columnEdges[0] - 2 * CELL_PADDING_PT;
  data['水槽'].forEach((item, index) => {
    const row = rows[index + 1];
    const label = item['項目'];
    // 長い項目名は見本と同じく小さい文字に。少しだけはみ出すものは自動の縮小で収める
    const size = textWidth(label, BODY_SIZE_PT) > labelWidth * 1.1 ? SMALL_SIZE : BODY_SIZE_PT;
    model.put(row, 1, label, { size, shrink: true });
    item['結果'].forEach((result, column) => putResult(model, row, column + 2, result));
  });
  model.box(rows[0], 1, rows.at(-1), COLUMN_COUNT, { inside: true });
}

function putResult(model, row, column, result) {
  const isSlash = result === SLASH;
  // 残留塩素の「0.4ppm」は自由な文字なので、選択肢(▼)を付けない
  const choices = result.includes('ppm') ? null : JUDGE_CHOICES;
  model.put(row, column, isSlash ? '' : result, { align: 'center', shrink: true, choices });
  if (isSlash) model.border(row, column).diagonal = true;
}

/** (2) ポンプ。見出しの行は5列を結合し、項目の行は3・4列目を結合して長い項目名を入れる。 */
function putPumpTable(model, rows, data) {
  const [headingRow, ...itemRows] = rows;
  model.put(headingRow, 1, '（2）ポンプ', { size: PUMP_SIZE, columnEnd: COLUMN_COUNT });
  model.box(headingRow, 1, headingRow, COLUMN_COUNT);
  const choices = JUDGE_CHOICES.slice(0, 4);
  data['ポンプ'].forEach(([leftName, leftResult, rightName, rightResult], index) => {
    const row = itemRows[index];
    model.put(row, 1, leftName, { size: PUMP_SIZE, shrink: true });
    model.put(row, 2, leftResult, { size: PUMP_SIZE, align: 'center', choices });
    model.put(row, 3, rightName, { size: PUMP_SIZE, columnEnd: 4, shrink: true });
    model.put(row, 5, rightResult, { size: PUMP_SIZE, align: 'center', choices });
  });
  model.box(itemRows[0], 1, itemRows.at(-1), COLUMN_COUNT, { inside: true });
}

/** (3) 特記事項。見出し + 3行 + 下の大きい枠(折り返して上から書く)。 */
function putNotes(model, rows, data) {
  const [headingRow, ...noteRows] = rows;
  const tailRow = noteRows.pop();
  model.put(headingRow, 1, '（3）特記事項', { size: PUMP_SIZE, columnEnd: COLUMN_COUNT });
  noteRows.forEach((row, index) => {
    model.put(row, 1, data['特記事項'][index], { size: PUMP_SIZE, columnEnd: COLUMN_COUNT, shrink: true });
  });
  model.put(tailRow, 1, data['特記事項の続き'], { size: PUMP_SIZE, columnEnd: COLUMN_COUNT, valign: 'top', wrap: true });
  for (const row of rows) model.box(row, 1, row, COLUMN_COUNT);
}
