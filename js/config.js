// 設定欄: アプリ全体の設定値をここにまとめる(寸法の数字は layout.js)。
// 注意: このファイルは公開される。本物の会社名・お客様名・社印は絶対に書かない。

// アプリの版。部品を1つでも変えたら、sw.js の APP_VERSION と一緒に上げる
// (2つがずれると、iPad に古い部品と新しい部品が混ざる。自動テストでもそろっているか確かめている)
export const APP_VERSION = '0.0.5';

// 報告書用に縮小する写真の大きさと画質(PC版の config.json と同じ値)
export const PHOTO_LONG_SIDE_PX = 1280;
export const PHOTO_JPEG_QUALITY = 0.85;

// 印刷補正値 = 実際に印刷された長さ ÷ 狙いの長さ(列と行だけに使う。写真は実寸で印刷される)。
// 2026-12-15 に 会社のパソコン(拡大率125%)の Excel で出したPDFの実測: 列 約1.073・行 約1.00。
// 列は、184.6mm を超えて全体が縮められないよう少し大きめの値にしてある。画面から変えられる
export const DEFAULT_PRINT_SCALE = { x: 1.075, y: 1.0 };
// これを外れる値は測り間違いとみなす(PC版 photo_print_scale.py の SCALE_MIN / SCALE_MAX と同じ)
export const PRINT_SCALE_MIN = 0.8;
export const PRINT_SCALE_MAX = 1.25;

// 表紙の下に入る会社名と電話。試作なので架空のもの(本番は「会社設定ファイル」から読む予定)
export const COMPANY = { name: '株式会社サンプル', tel: '℡000-000-0000' };

// 写真を選ぶ部品の accept(受け付ける種類の指定)。
// 書き方で iPad が写真を作り直すかどうかが変わる報告があるため、画面で切り替えて比べる
export const ACCEPT_CHOICES = {
  photoApp: [
    { label: 'A: image/*(写真全般)', accept: 'image/*' },
    { label: 'B: image/jpeg だけ', accept: 'image/jpeg' },
    { label: 'C: image/jpeg と image/heic', accept: 'image/jpeg,image/heic,image/heif' },
  ],
  files: [
    { label: 'A: 指定なし(どのファイルでも)', accept: '' },
    { label: 'B: 拡張子で指定(.jpg .heic など)', accept: '.jpg,.jpeg,.heic,.heif,.png' },
    { label: 'C: image/*(写真全般)', accept: 'image/*' },
  ],
};

// PDF の文字と罫線を描く細かさ(1インチあたりの点の数)
export const PDF_OVERLAY_DPI = 300;

// iPad の中の保管庫の名前。変えると保存済みの下書きが見えなくなるので変えない
export const DATABASE_NAME = 'photo-report-ipad';
export const DATABASE_VERSION = 1;

// 入力の手が止まってから保存するまでの時間(1文字ごとに保存すると重いため)
export const SAVE_DELAY_MS = 400;
// 保管庫の返事を待つ時間。これを過ぎたら待ち続けず、開き直す方法を画面に出す
export const RESTORE_TIMEOUT_MS = 10000;
// 「今すぐ更新」を押してから、切り替わらないときに操作を戻すまでの時間
export const UPDATE_TIMEOUT_MS = 10000;
