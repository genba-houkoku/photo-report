// 始まりとつなぎだけ。中身は、入力と保存 = session.js、画面の部品 = ui/ が受け持つ。

import { APP_VERSION } from './config.js';
import { hasUnsavedTimer, restoreDraft, saveNow, session } from './session.js';
import { isHomeScreenApp } from './share.js';
import { finishStart } from './ui/busy.js';
import { connectCardDrag } from './ui/card-drag.js';
import { copyCheckResults } from './ui/check-results.js';
import { connectControls } from './ui/controls.js';
import { connectForm, setTodayIfUntouched } from './ui/cover-form.js';
import { byId, showNotice } from './ui/dom.js';
import { startHistory } from './ui/history-picker.js';
import { connectMakers } from './ui/make-report.js';
import { connectDialogs } from './ui/messages.js';
import { connectNewReport } from './ui/new-report.js';
import { connectPhotoEntrances } from './ui/photo-import.js';
import { connectPhotoList } from './ui/photo-list.js';
import { connectPhotoViewer } from './ui/photo-viewer.js';
import { connectPreview } from './ui/preview.js';
import { connectSavedOutputs } from './ui/saved-outputs.js';
import { connectSortDialog } from './ui/sort-dialog.js';
import { renderStatus } from './ui/status.js';
import { connectSummary } from './ui/summary.js';
import { connectUpdate } from './ui/update-notice.js';

function connectSettings() {
  byId('go-settings').addEventListener('click', () => {
    byId('settings').open = true;
    byId('settings').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  byId('copy-results').addEventListener('click', async () => {
    try {
      await copyCheckResults();
      showNotice(byId('copy-message'), 'コピーしました。メモやメールに貼り付けられます。');
    } catch (error) {
      showNotice(byId('copy-message'), `コピーできませんでした。文字を長押しして選んでください(${error.message})。`);
    }
  });
  byId('refresh-status').addEventListener('click', () => renderStatus(byId('status')));
}

function watchConnection() {
  const show = () => { byId('offline').hidden = navigator.onLine; };
  for (const eventName of ['online', 'offline']) {
    window.addEventListener(eventName, () => {
      show();
      renderStatus(byId('status'));
    });
  }
  show();
}

/** 上の帯の高さは、幅やお知らせで変わる。帯の下に見出しを残したり、帯に隠れない所まで動かしたりするため、CSS に渡す。 */
function watchTopBar() {
  const topBar = byId('top-bar');
  const measure = () => document.documentElement.style.setProperty('--top-bar-height', `${topBar.offsetHeight}px`);
  new ResizeObserver(measure).observe(topBar);
  measure();
}

async function start() {
  byId('boot-help').hidden = true; // ここまで来れば部品は全部読み込めている
  byId('version').textContent = `版 ${APP_VERSION}(試作)`;
  byId('install-guide').hidden = isHomeScreenApp();
  watchConnection();
  watchTopBar();
  connectDialogs();
  connectControls();
  // 更新の準備は先に始める。前回の入力を戻せない不具合が出ても、直した版を受け取れるように
  const updateReady = connectUpdate({
    isUnsaved: () => session.storageMode === 'off',
    saveBeforeUpdate: () => (session.storageMode === 'ready' ? saveNow() : true),
  });
  await restoreDraft();
  setTodayIfUntouched();
  connectForm();
  connectPhotoList();
  connectCardDrag();
  connectSortDialog();
  connectPhotoViewer();
  connectPreview();
  connectPhotoEntrances();
  connectSummary();
  connectMakers();
  connectNewReport();
  connectSettings();
  startHistory();
  connectSavedOutputs();
  // 画面を離れる直前に、まだ保存していない入力を急いで保存する(iPadは裏に回ったアプリを止めることがある)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && hasUnsavedTimer()) saveNow();
  });
  finishStart();
  document.body.dataset.ready = 'true';
  await updateReady;
  await renderStatus(byId('status'));
}

start().catch((error) => {
  console.error(error);
  showNotice(byId('save-error'), `アプリを始められませんでした。閉じて開き直してください(${error.message})。`);
});
