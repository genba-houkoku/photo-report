// Excel の報告書(表紙+写真ページ+隠しシート)を ExcelJS でゼロから組み立てる。
// ExcelJS は引数で受け取る(画面では window.ExcelJS、自動テストでは node の部品を使うため)。

import {
  CAPTION_COLUMN_MM, CAPTION_FONT_SIZE_PT, coverLines, coverRows, COVER_WIDTH_PT, EXCEL_FONT_NAME,
  EXCEL_NORMAL_FONT, FRAME_HEIGHT_MM, frameRow, FRAMES_PER_PAGE, GAP_HEIGHT_MM, lastRowOfPage, MM_PER_INCH,
  mmToColumnWidth, mmToPt, pageCountFor, PAGE_MARGIN_MM, photoAnchor, PHOTO_COLUMN_MM, ptToMm, ROWS_PER_FRAME,
  SHEET_NAMES, TAIL_GAP_HEIGHT_MM,
} from '../layout.js';
import { captionText, coverContent } from '../text/caption.js';
import { appDataCellTexts } from './app-data-sheet.js';

const PAPER_SIZE_A4 = 9;
const THIN = { style: 'thin' };
// Excel は「_x0041_」の形を記号の番号と読むので、その形の文字が本文にあるときだけ目印を付けて守る
const protectText = (text) => text.replace(/_x([0-9A-Fa-f]{4})_/g, '_x005F_x$1_');

/** 報告書から Excel ファイルの中身(Uint8Array)を作る。 */
export async function buildExcel(ExcelJS, report, { company, printScale }) {
  checkJpegs(report.photos);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = '写真報告書 iPad版(試作)';
  workbook.views = [{ x: 0, y: 0, width: 24000, height: 16000, activeTab: 0, firstSheet: 0, visibility: 'visible' }];
  const cover = coverContent(report, company);
  addCoverSheet(workbook, cover, printScale);
  addPhotoSheet(workbook, report, printScale);
  addAppDataSheet(workbook, appDataCellTexts(report, cover));
  fixNormalFont(workbook);
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}

/** 壊れた写真を入れると「開けない Excel」になるので、作る前に止める。 */
function checkJpegs(photos) {
  photos.forEach(({ jpeg }, index) => {
    if (!(jpeg instanceof Uint8Array) || jpeg.length < 4 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) {
      throw new Error(`${index + 1}枚目の写真が壊れています。削除して、もう一度選んでください。`);
    }
  });
}

/**
 * 標準フォントを「Calibri そのもの」に固定する。
 * なぜ: ExcelJS は標準フォントに scheme="minor"(テーマのフォントを使う印)を付ける。日本語版の Excel では
 * これが別のフォントに読み替えられることがあり、そうなると列幅の単位(数字の幅)が変わってしまうため。
 * 部品(vendor)は書き換えず、書き出しの直前に書式の文字だけを直す。
 */
function fixNormalFont(workbook) {
  const writer = workbook.xlsx;
  const marker = '<scheme val="minor"/>';
  writer.addStyles = async (zip, model) => {
    const { xml } = model.styles;
    if (!xml.includes(marker) || !xml.includes(`<name val="${EXCEL_NORMAL_FONT.name}"/>`)) {
      throw new Error('Excelの標準フォントを設定できませんでした(ExcelJSの版が変わっていないか確認してください)。');
    }
    zip.append(xml.replaceAll(marker, ''), { name: 'xl/styles.xml' });
  };
}

/**
 * 印刷の設定。印刷範囲は A列の1行目から。
 * ExcelJS は列の $ だけを付けるので、行の $ はこちらで付ける(付けないと、動く範囲の指定になってしまう)。
 */
function pageSetup(lastColumn, lastRow) {
  const margin = PAGE_MARGIN_MM / MM_PER_INCH; // ExcelJS の余白はインチ
  return {
    paperSize: PAPER_SIZE_A4,
    orientation: 'portrait',
    margins: { left: margin, right: margin, top: margin, bottom: margin, header: 0, footer: 0 },
    // 横は1ページに収める・縦は自動。別のPCで少し広く印刷されても、右の列が別のページに飛ばない
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    printArea: `A$1:${lastColumn}$${lastRow}`,
  };
}

function addCoverSheet(workbook, cover, printScale) {
  const lines = coverLines(cover);
  const { heights, textRows } = coverRows(lines, printScale.y);
  const sheet = workbook.addWorksheet(SHEET_NAMES.cover, {
    views: [{ showGridLines: false }], // 画面でも印刷に近い見た目にする
    pageSetup: pageSetup('A', heights.length),
  });
  sheet.getColumn(1).width = mmToColumnWidth(ptToMm(COVER_WIDTH_PT) / printScale.x);
  heights.forEach((height, index) => { sheet.getRow(index + 1).height = height; });
  lines.forEach((line, index) => {
    const cell = sheet.getCell(textRows[index], 1);
    cell.value = protectText(line.text);
    cell.numFmt = '@'; // 「10/10」などが日付に化けないように
    cell.font = { name: EXCEL_FONT_NAME, size: line.size, bold: line.bold };
    // 長い宛先・工事名は、入りきらないときだけ自動で文字を縮める
    cell.alignment = { horizontal: line.align, vertical: 'middle', shrinkToFit: true };
  });
}

function addPhotoSheet(workbook, report, printScale) {
  const pageCount = pageCountFor(report.photos.length);
  const sheet = workbook.addWorksheet(SHEET_NAMES.photo, {
    // 表示の設定は省かない。無いと、拡大率125%のパソコンの Excel で行の高さが8割に縮み、
    // 写真が枠からはみ出す(2026-12-15 実測)
    views: [{ showGridLines: true }],
    pageSetup: pageSetup('B', lastRowOfPage(pageCount)),
  });
  sheet.getColumn(1).width = mmToColumnWidth(PHOTO_COLUMN_MM / printScale.x);
  sheet.getColumn(2).width = mmToColumnWidth(CAPTION_COLUMN_MM / printScale.x);

  for (let frameNumber = 1; frameNumber <= pageCount * FRAMES_PER_PAGE; frameNumber += 1) {
    const row = frameRow(frameNumber);
    const isLastInPage = frameNumber % FRAMES_PER_PAGE === 0;
    sheet.getRow(row).height = mmToPt(FRAME_HEIGHT_MM) / printScale.y;
    sheet.getRow(row + 1).height = mmToPt(isLastInPage ? TAIL_GAP_HEIGHT_MM : GAP_HEIGHT_MM) / printScale.y;
    // ExcelJS の改ページは「この行の下で区切る」。自動に任せると枠が途中で割れることがある
    if (isLastInPage && frameNumber < pageCount * FRAMES_PER_PAGE) {
      sheet.getRow(frameNumber * ROWS_PER_FRAME).addPageBreak();
    }
  }
  // 罫線は写真のある枠だけ。最後のページの余った枠は、PC版と同じく線も出さない
  report.photos.forEach((photo, index) => {
    const frameNumber = index + 1;
    const photoCell = sheet.getCell(frameRow(frameNumber), 1);
    const captionCell = sheet.getCell(frameRow(frameNumber), 2);
    for (const cell of [photoCell, captionCell]) {
      cell.border = { left: THIN, right: THIN, top: THIN, bottom: THIN };
      cell.font = { name: EXCEL_FONT_NAME, size: CAPTION_FONT_SIZE_PT };
    }
    captionCell.value = protectText(captionText(photo, report.constructionName));
    captionCell.alignment = { horizontal: 'left', vertical: 'top', wrapText: true };
    const imageId = workbook.addImage({ buffer: photo.jpeg, extension: 'jpeg' });
    sheet.addImage(imageId, photoAnchor(frameNumber, photo.width, photo.height, printScale));
  });
}

function addAppDataSheet(workbook, texts) {
  const sheet = workbook.addWorksheet(SHEET_NAMES.appData, {
    state: 'veryHidden', views: [{ showGridLines: true }],
  });
  texts.forEach((text, index) => {
    const cell = sheet.getCell(index + 1, 1);
    cell.numFmt = '@'; // "1" が数字の 1 に化けないように
    cell.value = protectText(text);
  });
}
