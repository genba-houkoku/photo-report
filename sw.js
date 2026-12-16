// Service Worker: アプリの部品を iPad に保管し、電波が無くても開けるようにする。
// 部品を1つでも変えたら、ここと js/config.js の APP_VERSION を一緒に上げる(上げないと iPad に届かない)。

const APP_VERSION = '0.3.1';

// 同じ住所(GitHub Pages)に別のアプリや、このアプリの別の写しも置かれることがあるので、
// 置き場所のフォルダまで名前に入れて、自分の保管分だけを片付ける
const CACHE_PREFIX = `photo-report-ipad-parts-${new URL(self.registration.scope).pathname}-`;
const CACHE_NAME = CACHE_PREFIX + APP_VERSION;

// 保管する部品の一覧(ファイルを足したらここにも書く。書き忘れは自動テストで見つかる)
const PARTS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/jusuiso.css',
  './css/photos.css',
  './css/preview.css',
  './css/sort.css',
  './css/style.css',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './js/company.js',
  './js/config.js',
  './js/excel/app-data-sheet.js',
  './js/excel/build.js',
  './js/excel/common.js',
  './js/jusuiso/check-page.js',
  './js/jusuiso/defaults.js',
  './js/jusuiso/excel-sheets.js',
  './js/jusuiso/form-data.js',
  './js/jusuiso/form.js',
  './js/jusuiso/front-content.js',
  './js/jusuiso/input.js',
  './js/jusuiso/pages.js',
  './js/jusuiso/pdf-pages.js',
  './js/jusuiso/report-page.js',
  './js/jusuiso/sheet-model.js',
  './js/layout.js',
  './js/main.js',
  './js/pdf/build.js',
  './js/pdf/preview-page.js',
  './js/photos/board.js',
  './js/photos/jpeg-segments.js',
  './js/photos/metadata.js',
  './js/photos/order.js',
  './js/photos/resize.js',
  './js/photos/sample.js',
  './js/photos/xmp.js',
  './js/report.js',
  './js/session.js',
  './js/share.js',
  './js/store/db.js',
  './js/store/draft.js',
  './js/store/history.js',
  './js/store/outputs-db.js',
  './js/store/outputs.js',
  './js/text/caption.js',
  './js/text/filename.js',
  './js/text/wareki.js',
  './js/text/width.js',
  './js/ui/blank-card.js',
  './js/ui/busy.js',
  './js/ui/card-drag.js',
  './js/ui/card-tools.js',
  './js/ui/check-results.js',
  './js/ui/company-form.js',
  './js/ui/controls.js',
  './js/ui/cover-form.js',
  './js/ui/dom.js',
  './js/ui/drag.js',
  './js/ui/history-picker.js',
  './js/ui/make-report.js',
  './js/ui/messages.js',
  './js/ui/new-report.js',
  './js/ui/outputs.js',
  './js/ui/photo-card.js',
  './js/ui/photo-import.js',
  './js/ui/photo-list.js',
  './js/ui/photo-viewer.js',
  './js/ui/place.js',
  './js/ui/preview.js',
  './js/ui/save-button.js',
  './js/ui/saved-outputs.js',
  './js/ui/sort-dialog.js',
  './js/ui/status.js',
  './js/ui/summary.js',
  './js/ui/undo.js',
  './js/ui/update-notice.js',
  './js/update.js',
  './vendor/exceljs.min.js',
  './vendor/exif-reader.js',
  './vendor/pdf-lib.min.js',
];

self.addEventListener('install', (event) => {
  // cache: 'reload' = ブラウザが一時的に持っている古い部品を使わず、必ず置き場所から取る。
  // 1つでも取れなければ失敗になり、今までの版がそのまま使われる(半分だけ新しい状態にしない)
  event.waitUntil(caches.open(CACHE_NAME)
    .then((cache) => cache.addAll(PARTS.map((path) => new Request(path, { cache: 'reload' })))));
  // ここで skipWaiting はしない。切り替えるのは利用者が「今すぐ更新」を押したときだけ
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    // 消すのは自分のアプリの古い保管分だけ
    await Promise.all(names
      .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
      .map((name) => caches.delete(name)));
    await self.clients.claim(); // 初めて開いた画面も、読み込み直さずに電波なしに備えられるように
  })());
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
  if (event.data?.type === 'GET_STATUS') event.waitUntil(answerStatus(event.ports[0]));
});

async function answerStatus(port) {
  const cache = await caches.open(CACHE_NAME);
  const cached = (await cache.keys()).length;
  port.postMessage({ version: APP_VERSION, cached, total: PARTS.length });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(answerRequest(request));
});

async function answerRequest(request) {
  const cache = await caches.open(CACHE_NAME);
  // 画面を開くときは、住所の書き方(index.html の有無や ? の後ろ)が違っても同じ画面を出す
  const saved = request.mode === 'navigate'
    ? await cache.match('./index.html')
    : await cache.match(request, { ignoreSearch: true });
  return saved ?? fetch(request);
}
