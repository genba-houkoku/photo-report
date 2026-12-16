// PDF を画面で見直すための絵(1ページ1枚の JPEG)を作る。
// PDF に貼るものと同じ写真・300dpi の絵・社印を、貼るのと同じ順番で白い紙に重ねるだけにする。
// なぜ: 見直すための描き方を別に作ると、「プレビューでは正しいのに PDF は違う」が起きるため。
//
// プレビューは確かめるためのおまけなので、どこで失敗しても PDF 作りは止めない(呼ぶ側に例外を投げない)。

import { PREVIEW_DPI, PREVIEW_JPEG_QUALITY, PREVIEW_TIMEOUT_MS } from '../config.js';
import { PT_PER_INCH } from '../layout.js';
import { canvasToBlob, releaseCanvas } from '../photos/resize.js';

const FAILURE_WARNING = 'プレビューの絵を作れませんでした。PDFはできているので、保存して開き、中身を確かめてください。';

/**
 * 使い方: ページごとに startPage → placeImage / placeOverlay(PDF に貼るのと同じ順) → finishPage。最後に result、必ず close。
 * 位置と大きさは、用紙の左上からの pt。
 */
export function createPreviewMaker(pageWidthPt, pageHeightPt) {
  const pages = [];
  let canvas = null;
  let context = null;
  let failed = false;
  let closeImage = () => {}; // 開いている画像を手放す。返事が来ないままの画像も、あきらめたときにここで手放せる

  /** 1つの仕事を、失敗と時間切れを受け止めながら行う。1度でも失敗したら、あとは何もしない(欠けたプレビューは間違いの元なので)。 */
  async function attempt(work) {
    if (failed) return;
    try {
      await withTimeout(work(), PREVIEW_TIMEOUT_MS);
    } catch (error) {
      console.error(error); // 画面には result() の注意で知らせる
      failed = true;
      pages.length = 0;
      releasePage();
    }
  }

  function releasePage() {
    if (canvas) releaseCanvas(canvas);
    canvas = null;
    context = null;
    closeImage();
  }

  async function drawImageFile(bytes, type, draw) {
    const url = URL.createObjectURL(new Blob([bytes], { type }));
    const image = new Image();
    const close = () => {
      if (closeImage === close) closeImage = () => {}; // 手放した画像を覚え続けない・2度返さない
      image.src = '';
      URL.revokeObjectURL(url);
    };
    closeImage = close;
    try {
      image.src = url;
      await image.decode();
      draw(image);
    } finally {
      if (closeImage === close) close(); // 時間切れのほうで、先に手放していることがある
    }
  }

  return {
    startPage: () => attempt(async () => {
      canvas = document.createElement('canvas');
      canvas.width = Math.round((pageWidthPt * PREVIEW_DPI) / PT_PER_INCH);
      canvas.height = Math.round((pageHeightPt * PREVIEW_DPI) / PT_PER_INCH);
      context = canvas.getContext('2d');
      context.scale(canvas.width / pageWidthPt, canvas.height / pageHeightPt); // 以後は pt で描ける
      context.imageSmoothingQuality = 'high'; // 細い罫線が、縮めたときに途切れないように
      context.fillStyle = '#ffffff'; // JPEG には透明が無く、塗らないと黒い紙になる
      context.fillRect(0, 0, pageWidthPt, pageHeightPt);
    }),

    /** 写真や社印(画像ファイルの中身)を重ねる。 */
    placeImage: (bytes, type, { left, top, width, height }) => attempt(async () => {
      const target = context; // 開くのを待つあいだに時間切れになっても、次のページに描いてしまわないように
      await drawImageFile(bytes, type, (image) => target.drawImage(image, left, top, width, height));
    }),

    /** PDF に貼る、用紙1枚分の透明な絵(canvas)を重ねる。 */
    placeOverlay: (overlay) => attempt(async () => {
      context.drawImage(overlay, 0, 0, pageWidthPt, pageHeightPt);
    }),

    finishPage: () => attempt(async () => {
      const { width, height } = canvas;
      const blob = await canvasToBlob(canvas, 'image/jpeg', PREVIEW_JPEG_QUALITY);
      releasePage(); // 次のページの前にメモリを返す(1枚で約15MB)
      const jpeg = await blob.arrayBuffer();
      if (!failed) pages.push({ jpeg, width, height });
    }),

    result: () => ({ previewPages: failed ? [] : pages, warnings: failed ? [FAILURE_WARNING] : [] }),

    /** PDF 作りが途中で止まったときも、メモリを返す。 */
    close: releasePage,
  };
}

/** 絵の返事が来ないまま、できるはずの PDF まで待ち続けるのを防ぐ。 */
function withTimeout(promise, milliseconds) {
  let timer;
  const timeout = new Promise((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('プレビューの絵づくりが時間内に終わりませんでした。')), milliseconds);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
