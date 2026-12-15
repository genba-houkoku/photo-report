// 紙の上の寸法。Excel と PDF の両方がこのファイルの数字だけを使う(片方だけずれるのを防ぐため)。
//
// 出どころ: PC版 写真報告書アプリのコミット 2b8352f
//   写真ページ … backend\app\excel_report\photo_sheet.py(設定欄・frame_row・page_count_for・fit_in_frame)
//   表紙の位置 … backend\app\excel_report\front_sheets.py(設定欄・cover_line_centers・_build_cover)
//   余白・行の作り方 … backend\app\excel_report\front_layout.py(設定欄・SheetGrid.set_rows・center_band)
//   着工・竣工の2行の位置 … 同じ front_sheets.py(cover_date_left・_build_cover)
// PC版の数字を直したときは、ここも直してコミット番号を書き換える。

import { displayWidth } from './text/width.js';

export const MM_PER_INCH = 25.4;
export const PT_PER_INCH = 72;
export const EMU_PER_MM = 36000;      // EMU = Excel が画像の位置に使う細かい長さの単位
export const EMU_PER_PIXEL = 9525;    // 96dpi の1ピクセル

// ---- 用紙(A4縦) ----
export const PAPER_WIDTH_MM = 210;
export const PAPER_HEIGHT_MM = 297;
export const PAGE_MARGIN_MM = 12.7;   // 上下左右とも(= 36pt = 0.5インチ)

// ---- 写真ページ(photo_sheet.py) ----
export const FRAMES_PER_PAGE = 3;
export const ROWS_PER_FRAME = 2;      // 枠1つ = 枠の行 + すき間の行
export const PHOTO_COLUMN_MM = 109.9;
export const CAPTION_COLUMN_MM = 74.5;
export const FRAME_HEIGHT_MM = 83.3;
export const GAP_HEIGHT_MM = 4.7;
export const TAIL_GAP_HEIGHT_MM = 1.0; // ページ最後のすき間(はみ出さないよう小さくしてある)
export const PHOTO_PADDING_MM = 2.5;   // 写真と枠線のあいだ
export const CAPTION_FONT_SIZE_PT = 10.5;

// ---- 表紙(front_sheets.py)。文字の中心の高さは、用紙の上端からの pt ----
export const COVER_LEFT_PT = 36.0;
export const COVER_WIDTH_PT = 521.4;   // front_layout.SAFE_RIGHT(右端の列が2ページ目に飛ばない幅)
export const COVER_RECIPIENT_CENTERS_PT = [198.0, 234.0];
export const COVER_TITLE_TOP_CENTER_PT = 378.1;
export const COVER_LINE_STEP_PT = 36.0;
export const COVER_MIN_TITLE_LINES = 2;
export const COVER_COMPANY_CENTER_PT = 702.1;
export const COVER_TEL_CENTER_PT = 728.5;
export const COVER_SIZES_PT = { recipient: 24, title: 20, company: 16, tel: 12 };
export const COVER_ROW_HALF_PER_PT = 0.75;     // 行の高さの半分 = 文字の大きさ × これ
export const COVER_MIN_SPACER_PT = 1.5;        // これより細いすき間の行は作らない
export const CENTER_OFFSET_PER_PT = 0.04;      // Excel の上下中央揃えのくせ(PC版の予備の値)

// ---- Excel の書式 ----
export const EXCEL_FONT_NAME = 'ＭＳ 明朝';
// 列幅の単位は「標準フォントの数字1文字の幅」。Calibri 11pt は 96dpi で 7ピクセル。
// なぜ PC版の ＭＳ 明朝 ではないか: 画面の拡大率による数字の幅の変わり方が Calibri のほうが小さいため
export const EXCEL_NORMAL_FONT = { name: 'Calibri', size: 11, digitWidthPx: 7 };
export const SHEET_NAMES = { cover: '表紙', photo: '写真', appData: 'アプリ用データ' }; // 受水槽の2枚の名前は jusuiso/ の各ページにある

// ---- PDF の書式(Excel のセルの見え方に近づけるための値) ----
export const PDF_FONT_FAMILY = '"Hiragino Mincho ProN", "ＭＳ 明朝", "MS Mincho", serif';
export const PDF_CELL_PADDING_PT = 2.4;        // セルの左右の隙間(front_layout.FALLBACK_PAD)
export const PDF_CELL_TOP_PADDING_PT = 1.5;
export const PDF_CAPTION_LINE_HEIGHT_PT = 13.5;
export const PDF_BORDER_WIDTH_PT = 0.5;
export const PDF_BASELINE_FROM_CENTER = 0.36;  // 文字の中心から、文字の下の基準線までの割合

// ---- 文字量の目安(report_layout.py。PC版と同じ注意を出すため) ----
export const CAPTION_CHARS_PER_LINE = 19;
export const CAPTION_MAX_LINES = 13;
export const COVER_RECIPIENT_CHARS_PER_LINE = 21;
export const COVER_TITLE_CHARS_PER_LINE = 26;

// ============================================================
// 単位の変換
// ============================================================
export const mmToPt = (millimeters) => (millimeters * PT_PER_INCH) / MM_PER_INCH;
export const ptToMm = (points) => (points * MM_PER_INCH) / PT_PER_INCH;
export const mmToEmu = (millimeters) => Math.round(millimeters * EMU_PER_MM);

/** pt を、Excel に渡す図の位置の単位(EMU)に直す。 */
export const ptToEmu = (points) => mmToEmu(ptToMm(points));

/** mm を Excel の列幅(標準フォントの文字数)に直す。 */
export function mmToColumnWidth(millimeters) {
  const pixels = (millimeters / MM_PER_INCH) * 96;
  return pixels / EXCEL_NORMAL_FONT.digitWidthPx;
}

// ============================================================
// 写真ページ
// ============================================================
/** 枠の数から写真ページの数を出す(最低1ページ)。 */
export function pageCountFor(frameCount) {
  return Math.max(1, Math.ceil(frameCount / FRAMES_PER_PAGE));
}

/** 枠番号(1〜)から Excel の行番号を出す。PC版の「Excelから読み込む」もこの決まりで枠を探す。 */
export function frameRow(frameNumber) {
  return 1 + (frameNumber - 1) * ROWS_PER_FRAME;
}

/** 写真ページの最後の行番号。 */
export function lastRowOfPage(pageCount) {
  return pageCount * FRAMES_PER_PAGE * ROWS_PER_FRAME;
}

/**
 * 写真を縦横比を保ったまま枠の内側に収め、中央に置く(photo_sheet.fit_in_frame と同じ計算)。
 * 枠の寸法と戻り値は「シート上」の mm。scale は印刷の倍率で、印刷したときに縦横比が正しくなるよう割り戻す。
 */
export function fitInFrame(frameWidth, frameHeight, photoWidth, photoHeight, scale = { x: 1, y: 1 }) {
  if (!(photoWidth > 0) || !(photoHeight > 0)) {
    throw new Error('写真の大きさが読み取れませんでした。別の写真で試してください。');
  }
  const boxWidth = Math.max(frameWidth * scale.x - 2 * PHOTO_PADDING_MM, 1);
  const boxHeight = Math.max(frameHeight * scale.y - 2 * PHOTO_PADDING_MM, 1);
  const fit = Math.min(boxWidth / photoWidth, boxHeight / photoHeight);
  const width = (photoWidth * fit) / scale.x;
  const height = (photoHeight * fit) / scale.y;
  return { left: (frameWidth - width) / 2, top: (frameHeight - height) / 2, width, height };
}

/**
 * Excel に渡す写真の位置。セル番号+EMU で直接指定する。
 * なぜ小数のセル位置(col: 0.5 など)を使わないか: ExcelJS 4.4.0 は小数の位置を、実際の列幅と違う
 * 換算で計算するため、列幅や行の高さを変えたシートでは写真がずれる(設計.md 5章)。
 */
export function photoAnchor(frameNumber, photoWidth, photoHeight, scale) {
  // 補正するのは列と行だけ。写真は実寸のまま印刷される(2026-12-15 会社用パソコンの Excel で実測)ので、
  // 写真まで割り戻すと縦横比がくずれる。
  // 列の伸び方はパソコンによって違うため、伸びる前と後の小さいほうの枠に入れ、どちらで開いてもはみ出さないようにする
  const sheetWidth = PHOTO_COLUMN_MM / scale.x;
  const sheetHeight = FRAME_HEIGHT_MM / scale.y;
  const rect = fitInFrame(
    Math.min(sheetWidth, PHOTO_COLUMN_MM), Math.min(sheetHeight, FRAME_HEIGHT_MM), photoWidth, photoHeight);
  return {
    tl: {
      nativeCol: 0,
      nativeColOff: mmToEmu(rect.left),
      nativeRow: frameRow(frameNumber) - 1, // ExcelJS の中では行を 0 から数える
      nativeRowOff: mmToEmu(rect.top),
    },
    ext: {
      width: (rect.width * EMU_PER_MM) / EMU_PER_PIXEL,
      height: (rect.height * EMU_PER_MM) / EMU_PER_PIXEL,
    },
    editAs: 'oneCell', // 枠と一緒に動くが、大きさは変わらない(PC版の XL_MOVE と同じ)
  };
}

/** PDF 用: ページの中の何番目(0〜2)の枠かから、用紙の左上を原点にした枠の位置(mm)を出す。 */
export function frameRectOnPaper(slot) {
  const top = PAGE_MARGIN_MM + slot * (FRAME_HEIGHT_MM + GAP_HEIGHT_MM);
  return {
    photo: { left: PAGE_MARGIN_MM, top, width: PHOTO_COLUMN_MM, height: FRAME_HEIGHT_MM },
    caption: { left: PAGE_MARGIN_MM + PHOTO_COLUMN_MM, top, width: CAPTION_COLUMN_MM, height: FRAME_HEIGHT_MM },
  };
}

// ============================================================
// 表紙
// ============================================================
/** 【着工】【竣工】の2行の書き始め(用紙の左端からの pt)。長いほうの行が中央に来る位置で、2行ともそろえる。 */
function coverDateLeft(dates) {
  const longest = Math.max(...dates.map((text) => displayWidth(text) * COVER_SIZES_PT.title));
  return COVER_LEFT_PT + Math.max(0, (COVER_WIDTH_PT - longest) / 2);
}

/** 表紙の文字を、上から順に { center, text, size, bold, align } の一覧にする。日付が2行のときの日付だけ left も持つ。 */
export function coverLines(cover) {
  const recipients = [...cover['宛先'], '', ''].slice(0, 2);
  const titles = [...cover['件名']];
  while (titles.length < COVER_MIN_TITLE_LINES) titles.push('');
  // 工事名が2行のときは日付を1行分下げる(上へ詰めると、見本の表紙と印象が変わるため)
  const dates = cover['日付'].filter(Boolean).slice(0, 2);
  // 日付が2行(着工・竣工)のときは、中央揃えにしない。日付の長さが違うと、2行の【】の位置がずれて見苦しいため
  const dateStyle = dates.length === 2 ? { align: 'left', left: coverDateLeft(dates) } : { align: 'center' };
  const below = [...titles.map((text) => ({ text, align: 'center' })),
    ...(dates.length > 0 ? dates : ['']).map((text) => ({ text, ...dateStyle }))];
  return [
    ...recipients.map((text, index) => ({
      center: COVER_RECIPIENT_CENTERS_PT[index], text, size: COVER_SIZES_PT.recipient, bold: true, align: 'center',
    })),
    ...below.map((line, index) => ({
      center: COVER_TITLE_TOP_CENTER_PT + COVER_LINE_STEP_PT * index, size: COVER_SIZES_PT.title, bold: true, ...line,
    })),
    { center: COVER_COMPANY_CENTER_PT, text: cover['社名'], size: COVER_SIZES_PT.company, bold: true, align: 'right' },
    { center: COVER_TEL_CENTER_PT, text: cover['電話'], size: COVER_SIZES_PT.tel, bold: false, align: 'right' },
  ];
}

/** 表紙の Excel の列の幅(pt)。日付が2行のときだけ、2列目の文字が書き始めの位置に来るように2列に分ける。 */
export function coverColumnWidths(lines) {
  const left = lines.find((line) => line.align === 'left')?.left;
  if (left === undefined) return [COVER_WIDTH_PT];
  const first = left - PDF_CELL_PADDING_PT - COVER_LEFT_PT; // セルの端と文字のあいだのすき間の分、手前で区切る
  return [first, COVER_WIDTH_PT - first];
}

/**
 * 表紙の行の高さ(Excel に入れる pt)を決める。文字の行のあいだに、すき間の行をはさむ。
 * 戻り値: { heights: 全部の行の高さ, textRows: coverLines の各行が入る行番号(1〜) }
 */
export function coverRows(lines, scaleY) {
  const printedHeights = [];
  const textRows = [];
  let bottomSoFar = COVER_LEFT_PT; // 上の余白も左と同じ 36pt
  for (const line of lines) {
    const center = line.center - CENTER_OFFSET_PER_PT * line.size;
    const half = line.size * COVER_ROW_HALF_PER_PT;
    const gap = center - half - bottomSoFar;
    if (gap >= COVER_MIN_SPACER_PT) {
      printedHeights.push(gap);
    } else if (gap > 0 && printedHeights.length > 0) {
      printedHeights[printedHeights.length - 1] += gap; // ごく細い行は作らず、前の行を伸ばす
    }
    printedHeights.push(2 * half);
    textRows.push(printedHeights.length);
    bottomSoFar = center + half;
  }
  return { heights: printedHeights.map((height) => height / scaleY), textRows };
}
