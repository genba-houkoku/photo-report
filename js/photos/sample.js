// 写真が無くても試せるように、架空の見本写真と見本の入力(受水槽の報告書・社印も)を作る。
// 横・縦・4:3以外を混ぜ、円と外枠を描く(印刷したとき、円がつぶれていないか・端が切れていないかを見るため)。

import { SAMPLE_COMPANY } from '../config.js';
import { JUSUISO_DEFAULTS } from '../jusuiso/defaults.js';
import { isFreeTextItem } from '../jusuiso/form-data.js';
import { canvasToBlob, releaseCanvas, shrinkPhoto } from './resize.js';

const SAMPLES = [
  { label: '見本1 横 4:3', width: 1600, height: 1200, color: '#2f6690', category: '漏水緊急対応', title: '着工前', details: ['・周辺の状況を確認'] },
  { label: '見本2 縦 3:4', width: 1200, height: 1600, color: '#3a7d44', category: '漏水緊急対応', title: '掘削状況', details: ['・配管接続', '　VP65→VP40'] },
  { label: '見本3 横 16:9', width: 1920, height: 1080, color: '#8a5a00', category: '', title: '作業区分が空欄の例', details: [] },
  { label: '見本4 正方形', width: 1200, height: 1200, color: '#7a3b69', category: '復旧', title: '埋戻し状況', details: ['・砕石 t=100', '・転圧 2回'] },
  { label: '見本5 横長 3:1', width: 1800, height: 600, color: '#9b2226', category: '復旧', title: '完成', details: [] },
];

/** withJusuiso なら、受水槽の「報告書」「点検結果」の2ページが付く見本にする。 */
export async function makeSampleReport(withJusuiso = false) {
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
    jusuiso: withJusuiso ? sampleJusuisoValues() : null,
  };
}

/** 受水槽の見本の入力(架空)。印刷の具合を見るため、判定は全部の種類を混ぜ、4つ目の水槽は使わない例にする。 */
export function sampleJusuisoValues() {
  const values = structuredClone(JUSUISO_DEFAULTS);
  Object.assign(values, {
    建築名称: 'サンプル病院　本館（市水道）', 実施日: '2026-08-08', 開始: '09:00', 終了: '16:15', 管理技術者: '見本　太郎',
    断水: [{ 開始: '10:00', 終了: '14:30' }, { 開始: '', 終了: '' }],
    補助者: ['見本　次郎', '見本　花子', '', ''],
  });
  values.使用機器.forEach((row, index) => { row[1] = index < 3; row[3] = index === 0; });
  const tank = (名称, 番号, 容量, 有効容量, L, W, H, 補足, 材質, 水源, 場所) => ({ 名称, 番号, 容量, 有効容量, L, W, H, 補足, 材質, 水源, 場所 });
  values.作業槽 = [
    tank('受水槽', '№1', '36', '28', '3', '4', '3', '', 'FRP', '上水道', '屋外'),
    tank('受水槽', '№2', '36', '28', '3', '4', '3', '', 'FRP', '上水道', '屋外'),
    tank('高置水槽', '№1', '12.5', '10', '2', '2.5', '2.5', '（屋上）', 'SUS', '受水槽', '屋上'),
    tank('', '', '', '', '', '', '', '', '', '', ''),
  ];
  const results = values.点検結果;
  results.列見出し = ['受水槽№1', '受水槽№2', '高置水槽№1', '━━'];
  results.水槽.forEach((row, index) => {
    if (isFreeTextItem(row.項目)) row.結果 = ['0.4ppm', '0.4ppm', '0.3ppm', '━━'];
    else row.結果 = ['〇', index === 9 ? '△' : '〇', index === 5 ? '×' : '〇', '━━'];
  });
  results.ポンプ.forEach((row, index) => { row[1] = '〇'; row[3] = index === 1 ? '／' : '〇'; });
  results.特記事項 = ['・受水槽№2の底に、少量の砂がたまっていました（清掃済み）。', '・高置水槽№1の防虫網が破れています。交換をお勧めします。', ''];
  return values;
}

/** 見本の会社。社印は、本物と間違えないよう「見本」と書いた架空のものをその場で描く(背景は透明)。 */
export async function makeSampleCompany() {
  const size = 300;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  context.strokeStyle = '#c81e1e';
  context.fillStyle = '#c81e1e';
  context.lineWidth = 12;
  context.strokeRect(12, 12, size - 24, size - 24);
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.font = 'bold 110px serif';
  context.fillText('見本', size / 2, size * 0.32);
  context.fillText('之印', size / 2, size * 0.7);
  try {
    const png = await canvasToBlob(canvas, 'image/png');
    return { ...SAMPLE_COMPANY, sealPng: new Uint8Array(await png.arrayBuffer()) };
  } finally {
    releaseCanvas(canvas);
  }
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
