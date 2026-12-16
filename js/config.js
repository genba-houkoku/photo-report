// 設定欄: アプリ全体の設定値をここにまとめる(寸法の数字は layout.js)。
// 注意: このファイルは公開される。本物の会社名・お客様名・社印は絶対に書かない。

// アプリの版。部品を1つでも変えたら、sw.js の APP_VERSION と一緒に上げる
// (2つがずれると、iPad に古い部品と新しい部品が混ざる。自動テストでもそろっているか確かめている)
export const APP_VERSION = '0.3.2';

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

// 見本の表紙に入る架空の会社。本物は、画面の「会社の設定」で入れたものを使う
// (社印は sample.js が、その場で架空のものを描く)
export const SAMPLE_COMPANY = {
  name: '株式会社サンプル',
  tel: '℡000-000-0000',
  report: {
    登録番号: 'サンプル県 00 貯 第 0 号', 住所: 'サンプル県サンプル市見本町1-1', 社名前置き: '株式会社', 社名: 'サンプル',
    代表者肩書: '代表取締役', 代表者: '見本　太郎', 電話: '電話（000）000-0000', FAX: 'FAX（000）000-0001',
  },
  sealPng: null,
};

// 会社設定ファイルの上限。関係のない大きなファイルを選んだとき、アプリが固まらないように止める
export const COMPANY_FILE_MAX_BYTES = 2 * 1024 * 1024;
export const COMPANY_TEXT_MAX_LENGTH = 80;
// 社印の画像の上限(tools/make-company-setting.py は長い辺500ドット以下に縮めるので、ふつうは届かない)
export const SEAL_MAX_BYTES = 1024 * 1024;
export const SEAL_MAX_PIXELS = 2000;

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

// プレビュー(PDFを画面で見直す絵)の細かさと画質。2倍に拡大しても文字が読め、控えが重くなりすぎない値
export const PREVIEW_DPI = 200;
export const PREVIEW_JPEG_QUALITY = 0.85;
// プレビューの絵づくり1つを待つ時間。過ぎたらプレビューをあきらめ、PDF だけを渡す
export const PREVIEW_TIMEOUT_MS = 10000;

// 控えを保存するとき、読み込みがこれより長くかかったら、共有シートは開かずにもう一度押してもらう。
// 押してから時間がたつと、iPad が共有シートを開かせないため(その決まりの長さは iPad の版で変わりうるので、短めにしておく)
export const SHARE_READY_LIMIT_MS = 1000;

// iPad の中の保管庫の名前。変えると保存済みの下書きが見えなくなるので変えない
export const DATABASE_NAME = 'photo-report-ipad';
export const DATABASE_VERSION = 1;

// 作ったファイルの控えの保管庫。下書きとは別にする。名前を変えると前の控えが見えなくなるので変えない
export const OUTPUTS_DATABASE_NAME = 'photo-report-ipad-outputs';
export const OUTPUTS_DATABASE_VERSION = 1;
// 控えを残す決まり。どちらかを超えたら、古い順に消す(大きさはファイルとプレビューの絵の合計)
export const OUTPUTS_MAX_COUNT = 10;
export const OUTPUTS_MAX_BYTES = 200 * 1024 * 1024;
// 控えの保管庫の返事を待つ時間。大きなPDFを書き込む分、下書きより長くする
export const OUTPUTS_TIMEOUT_MS = 15000;

// 入力の手が止まってから保存するまでの時間(1文字ごとに保存すると重いため)
export const SAVE_DELAY_MS = 400;
// 保管庫の返事を待つ時間。これを過ぎたら待ち続けず、開き直す方法を画面に出す
export const RESTORE_TIMEOUT_MS = 10000;
// 「今すぐ更新」を押してから、切り替わらないときに操作を戻すまでの時間
export const UPDATE_TIMEOUT_MS = 10000;
