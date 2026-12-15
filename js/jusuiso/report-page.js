// 「貯水槽清掃作業報告書」のページの配置。
// 出どころ: PC版 backend\app\excel_report\front_report.py のコミット 2b8352f。位置の数字は、もとの Word 見本から
// 読み取った用紙の左上からの距離(pt)。PC版を直したときはここも直し、tools\make-pc-fixtures.py で比べ直す。
//
// PC版と同じく、細い列を100本並べた方眼に、書き始めがいちばん近い列へ1項目ずつ置く。
// PC版と変えた所は2つ(どちらも、PC版では文字が重なったり紙の右で切れたりするため):
//   1. 数字が前の見出し(「有効容量」など)に重なるときは、見出しを左へ、足りなければ数字を右へずらす
//   2. 行が紙の右端を越えるときは、いちばん長い文字を小さくして収める

import { BODY_SIZE_PT, CELL_PADDING_PT, PAPER_MARGIN_PT, SAFE_WIDTH_PT, SheetModel, textWidth } from './sheet-model.js';

// ---- 設定欄 ----
export const REPORT_PAGE_NAME = '報告書';
const GRID_COLUMNS = 100;
const LINE_HALF = 8.7;             // 本文1行の帯の半分の高さ
const BLANK_LINE = '━━━━';         // 空欄を表す線
const BLANK_TIME = '　 時　　分';   // 断水時間が空のときの型
const CHECKED = '☑';
const UNCHECKED = '☐';
const SUPERVISOR_LABEL = '貯水槽清掃作業監督者';
export const SEAL_BOX = { left: 508.8, top: 151.3, width: 49.7, height: 49.5 }; // 社印の位置と大きさ
const X_NUMBER = 36.1;             // 項目番号 1〜7
const X_LABEL = 53.3;              // 項目名
const X_VALUE = 157.3;             // 値の書き始め
const X_ADDRESS = 370.4;           // 自社の住所の欄
const X_RECIPIENT_END = 559.7;     // 宛先の右端の限界
const RECIPIENT_MIN_SIZE = 8;
const ALLOWED_OVERLAP = 1;         // 数字と見出しの枠がこの幅(pt)まで重なっても、字の左右の空きに隠れて見えない
const SHRINK_STEP = 0.95;
const SMALLEST_SIZE = 1;           // ここまで縮めても入らないことは無い(1つの欄は80文字まで)ので、繰り返しの止めどころ

/** 報告書ページの模型を作る。content は toFrontContent の戻り値。 */
export function buildReportPage(content, { hasSeal }) {
  const model = new SheetModel(REPORT_PAGE_NAME);
  model.setColumns(Array.from({ length: GRID_COLUMNS + 1 }, (_, index) => PAPER_MARGIN_PT + (SAFE_WIDTH_PT / GRID_COLUMNS) * index));
  const lines = reportLines(content);
  const bands = [];
  const bandsOfLine = lines.map((line) => {
    const added = bandsFor(line);
    bands.push(...added);
    return added.length;
  });
  const bandRows = model.setRows(withoutOverlap(bands));
  let used = 0;
  lines.forEach((line, index) => {
    const rows = bandRows.slice(used, used + bandsOfLine[index]);
    used += bandsOfLine[index];
    placeLine(model, rows.at(-1), line, rows[0]);
  });
  if (hasSeal) model.seal = { ...SEAL_BOX };
  return model;
}

// ============================================================
// 行の高さ
// ============================================================
function bandsFor(line) {
  const size = line.size ?? BODY_SIZE_PT;
  let band;
  if (line.underlineY !== undefined) {
    // 下線の行は「行の下端 = 下線の位置」に固定し、文字の中心が合うように上端を決める
    const [center] = SheetModel.centerBand(line.center, 0, size);
    band = [2 * center - line.underlineY, line.underlineY];
  } else {
    band = SheetModel.centerBand(line.center, line.half ?? LINE_HALF, size);
  }
  // 大きい文字と小さい文字が並ぶ行は上下2段に分け、小さい文字だけを下の段に置く
  return line.splitAt === undefined ? [band] : [[band[0], line.splitAt], [line.splitAt, band[1]]];
}

/** 帯が前の帯と重なったら、上端を前の帯の下端までずらす(行は重ねられないため)。 */
function withoutOverlap(bands) {
  let previousBottom = PAPER_MARGIN_PT;
  return bands.map(([top, bottom]) => {
    const fixed = [Math.max(top, previousBottom), bottom];
    previousBottom = bottom;
    return fixed;
  });
}

// ============================================================
// 1行分を置く
// ============================================================
function placeLine(model, row, line, upperRow) {
  const items = [...line.items]
    .map((item) => ({ ...item, size: item.size ?? line.size ?? BODY_SIZE_PT }))
    .sort((a, b) => (a.x ?? a.xEnd ?? 0) - (b.x ?? b.xEnd ?? 0));
  let plan = planLine(model, items, row, upperRow);
  const shrunk = new Set();
  while (plan.end > model.rightEdge) {
    // 見出しまで小さくすると読みにくいので、いちばん長い文字だけを少しずつ縮める
    const widest = items.filter((item) => item.size * SHRINK_STEP >= SMALLEST_SIZE && !item.spanRows)
      .reduce((best, item) => (!best || textWidth(item.text, item.size) > textWidth(best.text, best.size) ? item : best), null);
    if (!widest) break;
    widest.size *= SHRINK_STEP;
    shrunk.add(widest.text);
    plan = planLine(model, items, row, upperRow);
  }
  model.shrunkTexts.push(...shrunk);
  for (const { options, ...cell } of plan.cells) model.put(cell.row, cell.column, cell.text, options);
  for (const [first, last] of plan.underlines) model.underline(row, first, last);
}

/** 項目を左から順に置く計画。前の文字に重なりそうなら右へずらす。end は文字のいちばん右の端(pt)。 */
function planLine(model, items, row, upperRow) {
  const cells = [];
  const underlines = [];
  let nextFree = 1;
  let end = 0;
  const add = (column, item, options, textEnd, atRow = row) => {
    cells.push({ row: atRow, column, text: item.text, textEnd, options: { size: item.size, bold: item.bold ?? false, ...options } });
    if (item.text) end = Math.max(end, textEnd);
  };
  for (const item of items) {
    const width = textWidth(item.text, item.size);
    if (item.kind === 'centerPage') {
      add(1, item, { align: 'center', columnEnd: model.lastColumn }, 0);
    } else if (item.kind === 'right') {
      const { column, fits } = rightColumn(model, cells, Math.min(Math.max(model.columnEndingAt(item.xEnd), nextFree), model.lastColumn), width);
      add(column, item, { align: 'right' }, model.textEnd(column));
      if (!fits) end = Infinity; // 紙の右端まで寄せても重なる。文字を縮めて置き直す
      nextFree = column + 1;
    } else if (item.kind === 'distributed') {
      const first = Math.max(model.columnAt(item.x), nextFree);
      const last = model.columnEndingAt(item.xEnd);
      const room = model.textEnd(last) - model.textStart(first);
      // 均等割りは、入らないと折り返して下の行が隠れるので、その前に文字を小さくする
      const size = width > room ? (item.size * room) / width : item.size;
      add(first, { ...item, size }, { columnEnd: last, distributed: true }, model.textEnd(last));
      nextFree = last + 1;
    } else {
      if (nextFree > model.lastColumn) end = Infinity; // もう置ける列が無い
      const column = Math.min(Math.max(model.columnAt(item.x), nextFree), model.lastColumn);
      const textEnd = model.textStart(column) + width;
      if (item.spanRows) {
        // 結合したセルの文字ははみ出せないので、下線の右端まで横にも結合し、それでも長ければ縮める
        const last = model.columnEndingAt(Math.max(item.underline[1], textEnd) - CELL_PADDING_PT);
        add(column, item, { columnEnd: last, rowEnd: row, shrink: true }, 0, upperRow);
        underlines.push([model.columnAt(item.underline[0] + CELL_PADDING_PT), last]);
        nextFree = last + 1;
        continue;
      }
      add(column, item, { choices: item.choices ?? null }, textEnd);
      nextFree = model.columnAfter(textEnd + 0.5);
      if (item.underline) {
        underlines.push([model.columnAt(item.underline[0] + CELL_PADDING_PT),
          model.columnEndingAt(Math.max(item.underline[1], textEnd) - CELL_PADDING_PT)]);
      }
    }
  }
  return { cells, underlines, end };
}

/**
 * 右揃えの数字の列を決める。左の見出しに重なるときは、見出しを左へ、それで足りなければ数字を右へずらす。
 * 見出しを先に動かすのは、数字より右にある単位や寸法の位置を、なるべく見本のままにするため。
 */
function rightColumn(model, cells, wanted, width) {
  if (width === 0) return { column: wanted, fits: true };
  const label = cells.at(-1) ?? { column: 1, textEnd: PAPER_MARGIN_PT }; // 行の先頭なら、紙の左端を越えないかを見る
  const overlaps = (column) => label.textEnd - (model.textEnd(column) - width) > ALLOWED_OVERLAP;
  const beforeLabel = cells.at(-2);
  const leftLimit = beforeLabel ? model.columnAfter(beforeLabel.textEnd + 0.5) : 1;
  while (overlaps(wanted) && label.column > leftLimit) {
    label.textEnd -= model.columnEdges[label.column - 1] - model.columnEdges[label.column - 2];
    label.column -= 1;
  }
  let column = wanted;
  while (overlaps(column) && column < model.lastColumn) column += 1;
  return { column, fits: !overlaps(column) };
}

// ============================================================
// 各行の中身(PC版の _lines と同じ並び)
// ============================================================
const orBlank = (value, blank = '') => (String(value ?? '').trim() ? String(value) : blank);

/** 幅 room(pt)に入りきらない宛先は、入る大きさまで小さくする。 */
function fitSize(text, size, room) {
  const width = textWidth(text, size);
  return width <= room ? size : Math.max(RECIPIENT_MIN_SIZE, (size * room) / width);
}

function reportLines(content) {
  const { 会社: company, 作業: work, 作業槽: tanks } = content;
  const [stop1, stop2] = work['断水'];
  const helpers = work['補助者'];
  const period = (stop) => [orBlank(stop['開始'], BLANK_TIME), orBlank(stop['終了'], BLANK_TIME)];
  const recipient = content['宛先'];
  return [
    { center: 64.25, size: 24, half: 12.5, items: [{ kind: 'centerPage', text: '貯水槽清掃作業報告書' }] },
    { center: 93.4, items: [{ kind: 'right', xEnd: 559.7, text: content['報告日'] }] },
    { center: 115.55, size: 16, underlineY: 125.5, items: [
      { x: 84.1, text: recipient, underline: [68.0, 195.9], size: fitSize(recipient, 16, X_RECIPIENT_END - 84.1) }] },
    { center: 137.75, items: [{ x: 369.2, text: company['登録番号'] }] },
    { center: 155.3, items: [{ x: X_ADDRESS, text: company['住所'] }] },
    { center: 172.8, items: [
      { x: 382.4, text: company['社名前置き'] },
      { kind: 'distributed', x: 434.7, xEnd: 501.6, text: company['社名'], bold: true }] },
    { center: 190.55, items: [{ x: X_ADDRESS, text: company['代表者肩書'] }, { x: 459.9, text: company['代表者'] }] },
    { center: 208.1, items: [{ x: 372.5, text: company['電話'] }] },
    { center: 225.6, items: [{ x: 373.2, text: company['FAX'] }] },
    { center: 268.35, size: 20, underlineY: 280.5, splitAt: 263.8, items: [
      { x: X_NUMBER, text: '1', size: BODY_SIZE_PT },
      { x: X_LABEL, text: '建築名称', size: BODY_SIZE_PT },
      { x: 199.0, text: work['建築名称'], underline: [159.2, 448.8], spanRows: true }] },
    { center: 294.3, items: [
      { x: X_NUMBER, text: '2' }, { x: X_LABEL, text: '実施年月日' }, { x: 159.2, text: work['実施日'] },
      { x: 276.8, text: work['開始'] }, { x: 333.4, text: '～' }, { x: 354.3, text: work['終了'] }] },
    { center: 311.8, items: [
      { x: X_NUMBER, text: '3' }, { x: X_LABEL, text: '断水時間' }, { x: 152.2, text: '（1）' },
      { x: 184.1, text: period(stop1)[0] }, { x: 246.3, text: '～' }, { x: 267.2, text: period(stop1)[1] }] },
    { center: 329.3, items: [
      { x: 151.7, text: '（2）' },
      { x: 184.1, text: period(stop2)[0] }, { x: 252.0, text: '～' }, { x: 267.2, text: period(stop2)[1] }] },
    { center: 346.85, items: [
      { x: X_NUMBER, text: '4' }, { x: X_LABEL, text: '作業実施' }, { x: X_VALUE, text: SUPERVISOR_LABEL },
      { x: 272.7, text: orBlank(work['管理技術者'], BLANK_LINE) }] },
    { center: 364.35, items: [
      { x: 62.4, text: '担当者' }, { x: X_VALUE, text: '補助者' },
      { x: 188.4, text: '（1）' }, { x: 215.2, text: orBlank(helpers[0], BLANK_LINE) },
      { x: 278.0, text: '（2）' }, { x: 305.0, text: orBlank(helpers[1], BLANK_LINE) }] },
    { center: 382.1, items: [
      { x: 188.4, text: '（3）' }, { x: 215.2, text: orBlank(helpers[2], BLANK_LINE) },
      { x: 278.0, text: '（4）' }, { x: 305.0, text: orBlank(helpers[3], BLANK_LINE) }] },
    { center: 399.6, items: [
      { x: X_NUMBER, text: '5' }, { x: X_LABEL, text: '使用消毒剤' },
      { x: X_VALUE, text: work['消毒剤'] }, { x: 412.1, text: work['希釈'] }] },
    { center: 417.2, items: [
      { x: X_VALUE, text: '最終濃度' }, { x: 293.3, text: work['最終濃度'] }, { x: 355.5, text: work['散布'] }] },
    ...machineLines(work['使用機器']),
    ...tankLines(tanks),
  ];
}

/** 6 使用機器: 左右2列 × 4行。☑/☐ は Excel で▼から選べるようにする。 */
function machineLines(machines) {
  const mark = (x, isOn) => ({ x, text: isOn ? CHECKED : UNCHECKED, choices: [CHECKED, UNCHECKED] });
  return [434.7, 452.2, 470.0, 487.5].map((center, index) => {
    const [leftName, leftOn, rightName, rightOn] = machines[index];
    const items = [mark(157.2, leftOn), { x: 177.5, text: orBlank(leftName) }, mark(292.8, rightOn), { x: 313.5, text: orBlank(rightName) }];
    if (index === 0) items.unshift({ x: X_NUMBER, text: '6' }, { x: X_LABEL, text: '使用機器' });
    return { center, items };
  });
}

// 作業槽1槽ぶん(4行)の文字の中心の高さ
const TANK_CENTERS = [
  [505.0, 522.5, 540.05, 557.8],
  [575.35, 592.85, 610.4, 627.9],
  [645.4, 663.2, 680.7, 698.25],
  [715.75, 733.25, 751.05, 768.55],
];
// 見本では、数字の入った槽と空欄の槽で文字の位置が違う。[書き始め, 見出し, 数字の欄, 数字の右端] の並び。
// L だけ PC版の 390.3 から 0.1 ずらした: 2つの列のちょうど中間で、PC版が実際に作った Excel と違う列になるため
const FILLED_TANK = [
  [236.5, '容量', '容量', 279.3], [281.8, '㎥'], [302.9, '有効容量', '有効容量', 358.8], [361.5, '㎥（'],
  [390.4, 'L', 'L', 413.0], [413.2, 'm・W', 'W', 456.2], [456.4, 'm・H', 'H', 498.0], [498.2, 'm）'],
];
const BLANK_TANK = [
  [236.0, '容量', '容量', 275.0], [278.0, '㎥'], [299.1, '有効容量', '有効容量', 348.5], [351.4, '㎥（'],
  [378.8, 'L', 'L', 403.5], [406.4, 'm・W', 'W', 450.0], [452.9, 'm・H', 'H', 495.0], [497.8, 'm）'],
];
const TANK_NUMBER_KEYS = ['容量', '有効容量', 'L', 'W', 'H'];

/** 7 作業槽: 1槽につき 容量・材質・水源・場所 の4行。数字は単位の手前に右揃え。 */
function tankLines(tanks) {
  return TANK_CENTERS.flatMap((centers, index) => {
    const tank = tanks[index];
    const template = TANK_NUMBER_KEYS.some((key) => orBlank(tank[key])) ? FILLED_TANK : BLANK_TANK;
    const first = [
      { kind: 'right', xEnd: 188.6, text: orBlank(tank['名称']) }, { x: 199.0, text: orBlank(tank['番号']) },
      ...template.flatMap(([x, label, key, xEnd]) => [
        { x, text: label }, ...(key ? [{ kind: 'right', xEnd, text: orBlank(tank[key]) }] : [])]),
    ];
    if (index === 0) first.unshift({ x: X_NUMBER, text: '7' }, { x: X_LABEL, text: '作業槽' });
    return [
      { center: centers[0], items: first },
      { center: centers[1], items: [
        { x: 151.7, text: orBlank(tank['補足']) }, { x: 236.5, text: '材質' },
        { x: 267.8, text: orBlank(tank['材質'], BLANK_LINE) }] },
      ...[[centers[2], '水源'], [centers[3], '場所']].map(([center, key]) => ({ center, items: [
        { x: 235.7, text: key }, { x: 267.2, text: orBlank(tank[key], BLANK_LINE) }] })),
    ];
  });
}
