// 今の報告書の入力(下書きと写真の中身)を1か所で持ち、自動保存と読み戻しを受け持つ。
// 画面の部品は、入力を変えたら draftChanged() を呼ぶだけでよい。画面で触るのは、保存の状態と、読み戻せないときの案内だけ。

import { RESTORE_TIMEOUT_MS, SAVE_DELAY_MS } from './config.js';
import { loadDraft, saveDraft, saveErrorMessage } from './store/db.js';
import { blankDraft, readDraft } from './store/draft.js';
import { byId, showNotice } from './ui/dom.js';

const NOT_SAVING_MESSAGE = '保存していません(閉じると、今の入力は消えます)';

/** 今の入力。draft は読み戻しと新規作成で入れ替わるので、変数に覚えておかず、毎回 session.draft と書く。 */
export const session = {
  draft: blankDraft(),
  photoData: new Map(), // 写真の id → { id, jpeg, width, height }。書き換えは putPhoto と removePhotoData で行う
  // 'loading' = 前回の入力を戻している / 'ready' = 保存できる / 'off' = 保存しないで使う
  // 戻せていないうちに保存すると、前回の入力を空の内容で上書きしてしまうため、'ready' のときだけ保存する
  storageMode: 'loading',
  revision: 0,          // 入力が変わるたびに増える番号(作っている途中の変更に気づくため)
};

// まだ保管庫に伝えていない写真の変更。id → { kind: 'put', record } か { kind: 'delete' }。
// 写真1枚につき最後の変更だけを持つ。失敗したら残るので、次の保存でもう一度試す
const pendingPhotoChanges = new Map();
const draftListeners = [];
const copiesDroppedListeners = [];
let saveTimer = null;
// 新規作成で保管庫を入れ替えているあいだは true。このあいだに保存すると、前の報告書が新しい報告書の後に書かれてしまう
let isReplacing = false;

// ============================================================
// 入力の変更
// ============================================================
/** 入力が変わるたびに呼ぶ関数を足す(できたファイルを消すなど、ほかの部品の後始末に使う)。 */
export function onDraftChanged(listener) {
  draftListeners.push(listener);
}

/** 下書きを保存する空きを作るために、前に作った報告書の控えを消したとき、消した数を渡して呼ぶ関数を足す。 */
export function onCopiesDropped(listener) {
  copiesDroppedListeners.push(listener);
}

/** 入力を変えたら必ず呼ぶ。入力の手が止まってから保存する。 */
export function draftChanged() {
  session.revision += 1;
  draftListeners.forEach((listener) => listener());
  byId('save-state').textContent = '保存しています…';
  clearTimeout(saveTimer);
  if (!isReplacing) saveTimer = setTimeout(saveNow, SAVE_DELAY_MS);
}

// crypto.randomUUID は https でしか使えないので、無いときの代わりも用意する
/** 写真と空欄の枠を見分けるための、重ならない id を作る。 */
export const newId = () => globalThis.crypto?.randomUUID?.() ?? `photo-${Date.now()}-${Math.random().toString(16).slice(2)}`;

/** 写真の中身を入れる(新しい写真・中身を差し替えた写真)。次の保存で保管庫へ入る。 */
export function putPhoto(record) {
  session.photoData.set(record.id, record);
  pendingPhotoChanges.set(record.id, { kind: 'put', record });
}

/** 写真の中身を消す。次の保存で保管庫からも消える。 */
export function removePhotoData(id) {
  session.photoData.delete(id);
  pendingPhotoChanges.set(id, { kind: 'delete' });
}

// ============================================================
// 保存
// ============================================================
/** まだ保存していない入力が、保存の順番を待っているか。 */
export const hasUnsavedTimer = () => saveTimer !== null;

function stopSaveTimer() {
  clearTimeout(saveTimer);
  saveTimer = null;
}

/** 今すぐ保存する。保存できたら true。 */
export async function saveNow() {
  stopSaveTimer();
  if (isReplacing) return false;
  if (session.storageMode !== 'ready') {
    byId('save-state').textContent = NOT_SAVING_MESSAGE;
    return false;
  }
  const sentChanges = [...pendingPhotoChanges];
  const records = sentChanges.filter(([, change]) => change.kind === 'put').map(([, change]) => change.record);
  const deletedIds = sentChanges.filter(([, change]) => change.kind === 'delete').map(([id]) => id);
  return reportSave(saveAndTell(session.draft, records, deletedIds).then(() => {
    for (const [id, change] of sentChanges) {
      // 保存しているあいだに同じ写真がまた変わっていたら、新しい変更はまだ伝えていないので残す
      if (pendingPhotoChanges.get(id) === change) pendingPhotoChanges.delete(id);
    }
  }));
}

/** 保存する。空きを作るために控えを消したら、保存できてもできなくても知らせる(黙って減らさない)。 */
async function saveAndTell(draft, newPhotos, deletedIds) {
  let count = 0;
  try {
    count = await saveDraft(draft, newPhotos, deletedIds);
  } catch (error) {
    count = error.droppedCount ?? 0;
    throw error;
  } finally {
    if (count > 0) copiesDroppedListeners.forEach((listener) => listener(count));
  }
}

/** 保存の失敗の赤い帯。「一覧で並べ替え」とプレビューを開いていると上の帯は隠れるので、その中にも同じものを出す。 */
function showSaveError(text) {
  for (const id of ['save-error', 'sort-save-error', 'preview-save-error']) showNotice(byId(id), text);
}

/** 保存の結果を画面に出す。失敗は赤い帯で出し、次に保存できるまで消さない。 */
async function reportSave(saving) {
  try {
    await saving;
    if (!hasUnsavedTimer()) byId('save-state').textContent = `保存しました(${new Date().toLocaleTimeString('ja-JP')})`;
    showSaveError('');
    return true;
  } catch (error) {
    console.error(error);
    byId('save-state').textContent = '保存できていません';
    showSaveError(saveErrorMessage(error));
    return false;
  }
}

/**
 * 下書きを丸ごと入れ替え、写真を全部消す(新規作成)。保管庫を入れ替えられたときだけ、画面側の入力も入れ替える。
 * 失敗したら今の入力を残したままエラーを投げる。止めた自動保存の分は、呼ぶ側が saveNow() でやり直す。
 * 利用者の入力ではないので onDraftChanged の関数は呼ばない。入力欄や一覧を映し直すのも呼ぶ側。
 */
export async function replaceDraft(next) {
  stopSaveTimer();
  // 保存しないで使っているときは、保管庫に残してある前回の入力に触らない
  if (session.storageMode === 'ready') {
    isReplacing = true;
    try {
      await saveAndTell(next, [], [...new Set([...session.photoData.keys(), ...pendingPhotoChanges.keys()])]);
    } finally {
      isReplacing = false;
    }
  }
  session.draft = next;
  session.photoData.clear();
  pendingPhotoChanges.clear(); // 残すと、前の報告書の写真が次の保存で保管庫に戻ってしまう
  session.revision += 1;
  byId('save-state').textContent = session.storageMode === 'ready' ? 'まだ何も入力されていません' : NOT_SAVING_MESSAGE;
  showSaveError('');
}

// ============================================================
// 読み戻し
// ============================================================
/** 前回の入力を戻す。戻せないときは、利用者が次にどうするかを選ぶまで待つ。 */
export async function restoreDraft() {
  try {
    const saved = await withTimeout(loadDraft(), RESTORE_TIMEOUT_MS);
    if (saved.draft) session.draft = readDraft(saved.draft);
    saved.photos.forEach((photo) => session.photoData.set(photo.id, photo));
    session.storageMode = 'ready';
    byId('save-state').textContent = saved.draft ? '前回の入力を戻しました' : 'まだ何も入力されていません';
  } catch (error) {
    console.error(error);
    byId('save-state').textContent = '前回の入力を戻せていません';
    await askHowToStart(error);
    session.storageMode = 'off';
    byId('save-state').textContent = NOT_SAVING_MESSAGE;
  }
}

/** 保管庫が返事をしないまま、起動が終わらなくなるのを防ぐ。遅れて届いた返事は使わない。 */
function withTimeout(promise, milliseconds) {
  let timer;
  const timeout = new Promise((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('iPadの中の保管庫から返事がありません')), milliseconds);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function askHowToStart(error) {
  byId('recovery-message').textContent = `前回の入力を読み出せませんでした(${error.message})。まず「もう一度開く」を押してください。`
    + '何度押しても直らないときだけ「保存しないで使う」を選びます。前回の入力は消さずに残しますが、今回の入力は閉じると消えます。';
  byId('recovery').hidden = false;
  byId('retry-restore').onclick = () => window.location.reload();
  return new Promise((resolve) => {
    byId('start-without-saving').onclick = () => {
      byId('recovery').hidden = true;
      resolve();
    };
  });
}
