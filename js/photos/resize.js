// 写真を報告書用に縮小する(長辺1280px・JPEG)。向きの情報(Exif)はここで絵そのものに反映する。
// 縮小した写真を90度ずつ回すのもここ。

import { PHOTO_JPEG_QUALITY, PHOTO_LONG_SIDE_PX } from '../config.js';

/** Blob(写真ファイル)から { jpeg: Uint8Array, width, height } を作る。 */
export async function shrinkPhoto(blob) {
  return drawAsJpeg(blob, (image, canvas) => {
    // naturalWidth / drawImage は、向きの情報を反映したあとの縦横になる(iPadOS 13.4 以降)
    const scale = Math.min(1, PHOTO_LONG_SIDE_PX / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff'; // 透明な部分がある画像で、背景が黒くならないように
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
  });
}

/** 写真を開き、draw(写真, canvas) で canvas に描いて、JPEG にする。使ったメモリは失敗しても必ず返す。 */
async function drawAsJpeg(blob, draw) {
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
    draw(image, canvas);
    const shrunk = await canvasToBlob(canvas, 'image/jpeg', PHOTO_JPEG_QUALITY);
    return { jpeg: new Uint8Array(await shrunk.arrayBuffer()), width: canvas.width, height: canvas.height };
  } finally {
    releaseCanvas(canvas);
    image.src = '';
    URL.revokeObjectURL(url);
  }
}

// ============================================================
// 90度の回転
// ============================================================
/**
 * 縮小した写真を右回りに quarterTurns 回(左は -1)だけ90度回した、新しい record を返す。元の record は書き換えない。
 * record: { id, jpeg, width, height } と、回した写真だけ turns(1〜3)・base(回す前の { jpeg, width, height })
 */
export const rotatePhoto = (record, quarterTurns) => rotateFromBase(record, quarterTurns, turnJpeg);

/**
 * 回す回数と、回す前の写真(base)の扱いだけの計算。絵を回す仕事は turn(base, 回数) に任せる(画面なしで試験できるように)。
 * いつも base から回すのは、JPEG は作り直すたびに画質が落ちるため。1周したら base をそのまま使う。
 */
export async function rotateFromBase(record, quarterTurns, turn) {
  if (!Number.isInteger(quarterTurns)) throw new Error('写真を回す向きの指定が正しくありません。');
  const { turns: savedTurns = 0, base: savedBase, ...photo } = record;
  // base が無いのに turns だけある記録は、今の写真を回す前とみなす(壊れた記録でも、見えているとおりに回るように)
  const base = savedBase ?? { jpeg: record.jpeg, width: record.width, height: record.height };
  const turns = ((((savedBase ? savedTurns : 0) + quarterTurns) % 4) + 4) % 4;
  if (turns === 0) return { ...photo, ...base };
  return { ...photo, ...await turn(base, turns), turns, base };
}

/** 右回りに turns 回まわすときの、canvas の大きさと変換の数字(setTransform に渡す6つ)。 */
export function turnTransform(turns, width, height) {
  // 角度(rotate)で指定すると計算のごく小さい誤差で端がにじむことがあるため、0 と 1 だけの数字で指定する
  return {
    1: { width: height, height: width, matrix: [0, 1, -1, 0, height, 0] },
    2: { width, height, matrix: [-1, 0, 0, -1, width, height] },
    3: { width: height, height: width, matrix: [0, -1, 1, 0, 0, width] },
  }[turns];
}

function turnJpeg(base, turns) {
  return drawAsJpeg(new Blob([base.jpeg], { type: 'image/jpeg' }), (image, canvas) => {
    const { width, height, matrix } = turnTransform(turns, image.naturalWidth, image.naturalHeight);
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    context.setTransform(...matrix);
    context.drawImage(image, 0, 0);
  });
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
