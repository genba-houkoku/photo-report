// Excel の報告書(表紙+写真ページ+隠しシート)を ExcelJS でゼロから組み立てる。
// ExcelJS は引数で受け取る(画面では window.ExcelJS、自動テストでは node の部品を使うため)。

import {
  CAPTION_COLUMN_MM, CAPTION_FONT_SIZE_PT, coverColumnWidths, coverLines, coverRows, EXCEL_FONT_NAME,
  EXCEL_NORMAL_FONT, FRAME_HEIGHT_MM, frameRow, FRAMES_PER_PAGE, GAP_HEIGHT_MM, lastRowOfPage,
  mmToColumnWidth, mmToPt, pageCountFor, photoAnchor, PHOTO_COLUMN_MM, ptToMm, ROWS_PER_FRAME,
  SHEET_NAMES, TAIL_GAP_HEIGHT_MM,
} from '../layout.js';
import { captionText, coverContent } from '../text/caption.js';
import { addJusuisoSheets, checkSeal, hideNumberWarnings } from '../jusuiso/excel-sheets.js';
import { buildJusuisoPages } from '../jusuiso/pages.js';
import { appDataCellTexts } from './app-data-sheet.js';
import { pageSetup, protectText } from './common.js';

const THIN = { style: 'thin' };

/** 報告書から Excel ファイルの中身(Uint8Array)を作る。report.jusuiso があれば、表紙の次に受水槽の2ページを入れる。 */
export async function buildExcel(ExcelJS, report, { company, printScale }) {
  checkJpegs(report.photos);
  if (report.jusuiso) checkSeal(company.sealPng);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = '写真報告書 iPad版(試作)';
  workbook.views = [{ x: 0, y: 0, width: 24000, height: 16000, activeTab: 0, firstSheet: 0, visibility: 'visible' }];
  const cover = coverContent(report, company);
  addCoverSheet(workbook, cover, printScale);
  let front = null;
  if (report.jusuiso) {
    const pages = buildJusuisoPages(report, company, cover);
    front = pages.front;
    hideNumberWarnings(workbook, addJusuisoSheets(workbook, pages.models, { sealPng: company.sealPng, printScale }));
  }
  addPhotoSheet(workbook, report, printScale);
  addAppDataSheet(workbook, appDataCellTexts(report, cover, front));
  fixNormalFont(workbook);
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}

/** 壊れた写真を入れると「開けない Excel」になるので、作る前に止める。 */
function checkJpegs(photos) {
  photos.forEach(({ blank, jpeg }, index) => {
    if (blank) return; // 空欄の枠には写真が無い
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

function addCoverSheet(workbook, cover, printScale) {
  const lines = coverLines(cover);
  const { heights, textRows } = coverRows(lines, printScale.y);
  const widths = coverColumnWidths(lines); // ふだんは1列。日付が2行のときだけ、書き始めをそろえるために2列
  const sheet = workbook.addWorksheet(SHEET_NAMES.cover, {
    views: [{ showGridLines: false }], // 画面でも印刷に近い見た目にする
    pageSetup: pageSetup(widths.length === 1 ? 'A' : 'B', heights.length),
  });
  widths.forEach((width, index) => { sheet.getColumn(index + 1).width = mmToColumnWidth(ptToMm(width) / printScale.x); });
  heights.forEach((height, index) => { sheet.getRow(index + 1).height = height; });
  lines.forEach((line, index) => {
    const row = textRows[index];
    // 日付2行のときの日付だけは2列目に左揃えで書く。1列目には何も置かない(PC版の読み込みが、行の1つ目の文字を読むため)
    const isDateLeft = line.align === 'left';
    if (!isDateLeft && widths.length > 1) sheet.mergeCells(row, 1, row, widths.length);
    const cell = sheet.getCell(row, isDateLeft ? 2 : 1);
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
  // 罫線は写真と空欄の枠だけ。最後のページの余った枠は、PC版と同じく線も出さない
  report.photos.forEach((photo, index) => {
    const frameNumber = index + 1;
    const photoCell = sheet.getCell(frameRow(frameNumber), 1);
    const captionCell = sheet.getCell(frameRow(frameNumber), 2);
    for (const cell of [photoCell, captionCell]) {
      cell.border = { left: THIN, right: THIN, top: THIN, bottom: THIN };
      cell.font = { name: EXCEL_FONT_NAME, size: CAPTION_FONT_SIZE_PT };
    }
    captionCell.alignment = { horizontal: 'left', vertical: 'top', wrapText: true };
    if (photo.blank) return; // 空欄は枠線と書式だけ(あとで Excel で書き込んだとき、ほかの説明と同じ字になる)
    captionCell.value = protectText(captionText(photo, report.constructionName));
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
