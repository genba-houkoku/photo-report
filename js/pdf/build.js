// Excel と同じ見た目の PDF を作る。寸法は layout.js の同じ数字を使う。
// 写真は JPEG のまま貼り、文字と罫線は 300dpi の透明な絵にして重ねる。
// なぜ: 日本語フォントを同梱しなくて済むため。弱い所は、PDF の中の文字を検索・コピーできないこと。

import { PDF_OVERLAY_DPI } from '../config.js';
import { checkSeal } from '../jusuiso/excel-sheets.js';
import { buildJusuisoPages } from '../jusuiso/pages.js';
import { drawModelPage } from '../jusuiso/pdf-pages.js';
import {
  CAPTION_FONT_SIZE_PT, coverLines, COVER_LEFT_PT, COVER_WIDTH_PT, fitInFrame, frameRectOnPaper, FRAMES_PER_PAGE,
  mmToPt, pageCountFor, PAPER_HEIGHT_MM, PAPER_WIDTH_MM, PDF_BASELINE_FROM_CENTER, PDF_BORDER_WIDTH_PT,
  PDF_CAPTION_LINE_HEIGHT_PT, PDF_CELL_PADDING_PT, PDF_CELL_TOP_PADDING_PT, PDF_FONT_FAMILY, PT_PER_INCH,
} from '../layout.js';
import { canvasToBlob, releaseCanvas } from '../photos/resize.js';
import { captionText, coverContent, constructionNameOneLine, REPORT_TITLE } from '../text/caption.js';
import { wrapText } from '../text/width.js';
import { createPreviewMaker } from './preview-page.js';

const PAGE_WIDTH_PT = mmToPt(PAPER_WIDTH_MM);
const PAGE_HEIGHT_PT = mmToPt(PAPER_HEIGHT_MM);
const PIXELS_PER_PT = PDF_OVERLAY_DPI / PT_PER_INCH;

/**
 * 戻り値: { bytes, warnings, previewPages }。onProgress(今のページ, 全ページ) で進み具合を知らせる。
 * previewPages は画面で見直す絵 [{ jpeg: ArrayBuffer, width, height }](1ページ1枚)。絵だけ作れなかったときは [] で、warnings に知らせが入る。
 * report.jusuiso があれば、表紙の次に受水槽の2ページ(報告書・点検結果)を入れる。
 */
export async function buildPdf(PDFLib, report, options) {
  const preview = createPreviewMaker(PAGE_WIDTH_PT, PAGE_HEIGHT_PT);
  try {
    const { bytes, warnings } = await buildPages(PDFLib, report, options, preview);
    const { previewPages, warnings: previewWarnings } = preview.result();
    return { bytes, warnings: [...warnings, ...previewWarnings], previewPages };
  } finally {
    preview.close();
  }
}

/** PDF の全ページを作る。preview には、PDF に貼るのと同じものを同じ順番で渡す。 */
async function buildPages(PDFLib, report, { company, onProgress = () => {} }, preview) {
  if (report.jusuiso) checkSeal(company.sealPng);
  const pdf = await PDFLib.PDFDocument.create();
  pdf.setTitle(`${constructionNameOneLine(report.constructionName)} ${REPORT_TITLE}`);
  pdf.setCreator('写真報告書 iPad版(試作)');
  const warnings = [];
  const photoPages = pageCountFor(report.photos.length);
  const cover = coverContent(report, company);
  const jusuisoPages = report.jusuiso ? buildJusuisoPages(report, company, cover).models : [];
  const firstPhotoPage = 2 + jusuisoPages.length;
  const totalPages = firstPhotoPage - 1 + photoPages;

  onProgress(1, totalPages);
  const coverPage = pdf.addPage([PAGE_WIDTH_PT, PAGE_HEIGHT_PT]);
  await preview.startPage();
  await drawOverlay(pdf, coverPage, preview, (context) => drawCover(context, cover));
  await preview.finishPage();

  for (const [index, model] of jusuisoPages.entries()) {
    onProgress(index + 2, totalPages);
    const page = pdf.addPage([PAGE_WIDTH_PT, PAGE_HEIGHT_PT]);
    await preview.startPage();
    await drawOverlay(pdf, page, preview, (context) => drawModelPage(context, model));
    if (model.seal) await placeSeal(pdf, page, preview, model.seal, company.sealPng);
    await preview.finishPage();
  }

  for (let pageIndex = 0; pageIndex < photoPages; pageIndex += 1) {
    onProgress(firstPhotoPage + pageIndex, totalPages);
    const page = pdf.addPage([PAGE_WIDTH_PT, PAGE_HEIGHT_PT]);
    const first = pageIndex * FRAMES_PER_PAGE;
    const photos = report.photos.slice(first, first + FRAMES_PER_PAGE);
    await preview.startPage();
    for (const [slot, photo] of photos.entries()) {
      if (!photo.blank) await placePhoto(pdf, page, preview, slot, photo, first + slot + 1);
    }
    await drawOverlay(pdf, page, preview, (context) => {
      photos.forEach((photo, slot) => {
        const hiddenLines = drawFrame(context, slot, captionText(photo, report.constructionName));
        if (hiddenLines > 0) {
          warnings.push(`${first + slot + 1}枚目の説明文が枠からあふれ、最後の${hiddenLines}行がPDFに入っていません。`
            + '補足を短くして、作り直してください。');
        }
      });
    });
    await preview.finishPage();
  }
  return { bytes: await pdf.save(), warnings };
}

/** 社印を文字の上に重ねる。背景が透明な画像なので、下の文字は透けて見える。 */
async function placeSeal(pdf, page, preview, seal, sealPng) {
  let image;
  try {
    image = await pdf.embedPng(sealPng);
  } catch (error) {
    throw new Error(`社印の画像をPDFに入れられませんでした。「会社の設定」で選び直してください(${error.message})。`);
  }
  page.drawImage(image, {
    x: seal.left, y: PAGE_HEIGHT_PT - seal.top - seal.height, width: seal.width, height: seal.height,
  });
  await image.embed();
  await preview.placeImage(sealPng, 'image/png', seal);
}

async function placePhoto(pdf, page, preview, slot, photo, number) {
  const { photo: frame } = frameRectOnPaper(slot);
  const rect = fitInFrame(frame.width, frame.height, photo.width, photo.height);
  let image;
  try {
    image = await pdf.embedJpg(photo.jpeg);
  } catch (error) {
    throw new Error(`${number}枚目の写真をPDFに入れられませんでした。削除して、もう一度選んでください(${error.message})。`);
  }
  page.drawImage(image, {
    x: mmToPt(frame.left + rect.left),
    y: PAGE_HEIGHT_PT - mmToPt(frame.top + rect.top + rect.height), // PDF は下の端から測る
    width: mmToPt(rect.width),
    height: mmToPt(rect.height),
  });
  await image.embed();
  await preview.placeImage(photo.jpeg, 'image/jpeg', {
    left: mmToPt(frame.left + rect.left), top: mmToPt(frame.top + rect.top), width: mmToPt(rect.width), height: mmToPt(rect.height),
  });
}

/** 用紙1枚分の透明な絵に draw で描き、ページ全体に重ねる。プレビューにも同じ絵を重ねる。 */
async function drawOverlay(pdf, page, preview, draw) {
  const canvas = document.createElement('canvas');
  try {
    canvas.width = Math.round(PAGE_WIDTH_PT * PIXELS_PER_PT);
    canvas.height = Math.round(PAGE_HEIGHT_PT * PIXELS_PER_PT);
    const context = canvas.getContext('2d');
    context.scale(canvas.width / PAGE_WIDTH_PT, canvas.height / PAGE_HEIGHT_PT); // 以後は pt で描ける
    context.fillStyle = '#000000';
    context.strokeStyle = '#000000';
    draw(context);
    await preview.placeOverlay(canvas); // PNG を開き直さず、メモリを返す前の同じ絵をそのまま使う
    const png = await canvasToBlob(canvas, 'image/png');
    releaseCanvas(canvas); // 次の重い処理の前にメモリを返す
    const image = await pdf.embedPng(await png.arrayBuffer());
    page.drawImage(image, { x: 0, y: 0, width: PAGE_WIDTH_PT, height: PAGE_HEIGHT_PT });
    // ここで確定させないと、伸ばした絵(1ページ約35MB)を最後の保存まで全ページ分持ち続けてしまう
    await image.embed();
  } finally {
    releaseCanvas(canvas);
  }
}

const setFont = (context, sizePt, bold) => {
  context.font = `${bold ? 'bold ' : ''}${sizePt}px ${PDF_FONT_FAMILY}`;
};

function drawCover(context, cover) {
  const left = COVER_LEFT_PT + PDF_CELL_PADDING_PT;
  const right = COVER_LEFT_PT + COVER_WIDTH_PT - PDF_CELL_PADDING_PT;
  context.textBaseline = 'alphabetic';
  for (const line of coverLines(cover)) {
    const start = line.align === 'left' ? line.left : left; // 日付2行のときだけ、書き始めが決まっている
    setFont(context, line.size, line.bold);
    // Excel の「縮小して全体を表示」と同じく、入りきらないときだけ文字を小さくする
    const size = line.size * Math.min(1, (right - start) / Math.max(context.measureText(line.text).width, 1));
    setFont(context, size, line.bold);
    context.textAlign = line.align;
    const x = { left: start, right, center: (left + right) / 2 }[line.align];
    context.fillText(line.text, x, line.center + size * PDF_BASELINE_FROM_CENTER);
  }
}

/** 枠線と説明文を描く(空欄の枠は説明が空なので、枠線だけになる)。枠に入らなかった行の数を返す(隣の枠に重ねて描かないため、入らない行は描かない)。 */
function drawFrame(context, slot, caption) {
  const rects = frameRectOnPaper(slot);
  context.lineWidth = PDF_BORDER_WIDTH_PT;
  for (const rect of [rects.photo, rects.caption]) {
    context.strokeRect(mmToPt(rect.left), mmToPt(rect.top), mmToPt(rect.width), mmToPt(rect.height));
  }
  setFont(context, CAPTION_FONT_SIZE_PT, false);
  context.textAlign = 'left';
  context.textBaseline = 'alphabetic';
  const { left, top, width, height } = rects.caption;
  const lines = wrapText(caption, mmToPt(width) - 2 * PDF_CELL_PADDING_PT,
    (text) => context.measureText(text).width);
  const capacity = Math.floor((mmToPt(height) - PDF_CELL_TOP_PADDING_PT) / PDF_CAPTION_LINE_HEIGHT_PT);
  lines.slice(0, capacity).forEach((line, index) => {
    const center = mmToPt(top) + PDF_CELL_TOP_PADDING_PT + (index + 0.5) * PDF_CAPTION_LINE_HEIGHT_PT;
    context.fillText(line, mmToPt(left) + PDF_CELL_PADDING_PT, center + CAPTION_FONT_SIZE_PT * PDF_BASELINE_FROM_CENTER);
  });
  return Math.max(0, lines.length - capacity);
}
