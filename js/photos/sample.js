// 写真が無くても試せるように、架空の見本写真と見本の入力を作る。
// 横・縦・4:3以外を混ぜ、円と外枠を描く(印刷したとき、円がつぶれていないか・端が切れていないかを見るため)。

import { canvasToBlob, releaseCanvas, shrinkPhoto } from './resize.js';

const SAMPLES = [
  { label: '見本1 横 4:3', width: 1600, height: 1200, color: '#2f6690', category: '漏水緊急対応', title: '着工前', details: ['・周辺の状況を確認'] },
  { label: '見本2 縦 3:4', width: 1200, height: 1600, color: '#3a7d44', category: '漏水緊急対応', title: '掘削状況', details: ['・配管接続', '　VP65→VP40'] },
  { label: '見本3 横 16:9', width: 1920, height: 1080, color: '#8a5a00', category: '', title: '作業区分が空欄の例', details: [] },
  { label: '見本4 正方形', width: 1200, height: 1200, color: '#7a3b69', category: '復旧', title: '埋戻し状況', details: ['・砕石 t=100', '・転圧 2回'] },
  { label: '見本5 横長 3:1', width: 1800, height: 600, color: '#9b2226', category: '復旧', title: '完成', details: [] },
];

export async function makeSampleReport() {
  const photos = [];
  for (const [index, sample] of SAMPLES.entries()) { // メモリを抑えるため1枚ずつ
    const shrunk = await shrinkPhoto(await drawSample(sample));
    photos.push({
      date: `2026-08-${String(index + 8).padStart(2, '0')}`,
      category: sample.category, title: sample.title, details: sample.details, ...shrunk,
    });
  }
  return {
    recipientLines: ['一般社団法人　サンプル振興協会', '盛岡サンプルセンター　御中'],
    constructionName: 'サンプル棟\n給水管漏水工事',
    reportDate: '2026-09-02',
    photos,
  };
}

async function drawSample({ label, width, height, color }) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  context.fillStyle = color;
  context.fillRect(0, 0, width, height);
  context.strokeStyle = '#ffffff';
  context.lineWidth = 20;
  context.strokeRect(10, 10, width - 20, height - 20);
  context.beginPath();
  context.arc(width / 2, height / 2, Math.min(width, height) * 0.36, 0, Math.PI * 2);
  context.stroke();
  context.fillStyle = '#ffffff';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.font = `bold ${Math.round(Math.min(width, height) * 0.09)}px sans-serif`;
  context.fillText(label, width / 2, height / 2);
  try {
    return await canvasToBlob(canvas, 'image/jpeg', 0.9);
  } finally {
    releaseCanvas(canvas);
  }
}
