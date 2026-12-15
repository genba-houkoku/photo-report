// 写真を報告書用に縮小する(長辺1280px・JPEG)。向きの情報(Exif)はここで絵そのものに反映する。

import { PHOTO_JPEG_QUALITY, PHOTO_LONG_SIDE_PX } from '../config.js';

/** Blob(写真ファイル)から { jpeg: Uint8Array, width, height } を作る。 */
export async function shrinkPhoto(blob) {
  const url = URL.createObjectURL(blob);
  const image = new Image();
  const canvas = document.createElement('canvas');
  try {
    image.src = url;
    try {
      await image.decode();
    } catch (error) {
      throw new Error(`写真として開けませんでした。壊れているか、対応していない種類です(${error.name})。`);
    }
    // naturalWidth / drawImage は、向きの情報を反映したあとの縦横になる(iPadOS 13.4 以降)
    const scale = Math.min(1, PHOTO_LONG_SIDE_PX / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff'; // 透明な部分がある画像で、背景が黒くならないように
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const shrunk = await canvasToBlob(canvas, 'image/jpeg', PHOTO_JPEG_QUALITY);
    return { jpeg: new Uint8Array(await shrunk.arrayBuffer()), width: canvas.width, height: canvas.height };
  } finally {
    releaseCanvas(canvas);
    image.src = '';
    URL.revokeObjectURL(url);
  }
}

export function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      // メモリが足りないと null になる。黙って進むと空の写真が入るので止める
      if (blob) resolve(blob);
      else reject(new Error('画像を作れませんでした。iPadのメモリが足りない可能性があります。ほかのアプリを閉じて、もう一度試してください。'));
    }, type, quality);
  });
}

/** 使い終わった canvas のメモリをすぐ返す(Safari は捨てた canvas をしばらく持ち続けるため)。 */
export function releaseCanvas(canvas) {
  canvas.width = 0;
  canvas.height = 0;
}
