// 「元に戻す」: 並べ替え・削除・空欄の追加を、新しいものから1つずつ戻す(ボタンと Ctrl/Cmd+Z)。
// 削除した写真は保管庫からすぐ消し、中身はここで覚えておく。閉じて開き直すと戻せない。

import { UndoHistory, isUndoKey } from '../photos/order.js';
import { draftChanged, putPhoto, saveNow, session } from '../session.js';
import { isWorking } from './busy.js';
import { byId } from './dom.js';
import { showMessage } from './messages.js';

const history = new UndoHistory();
const removedRecords = new Map(); // 外した写真の id → 中身(回した写真は turns と base も持つ)

export const canUndo = () => history.canUndo(session.draft.photos);

// 覚えるのは、どれも一覧を書き換えて draftChanged() を呼ぶ前(ボタンを押せるかは draftChanged のときに決まるため)
export function rememberOrder(movedId = null) {
  history.rememberOrder(session.draft.photos, movedId);
  forgetLostRecords();
}

/** 写真の中身(record)は、呼ぶ側が removePhotoData で手放す前に渡す。空欄には中身が無い。 */
export function rememberRemoval(photo, index, record) {
  history.rememberRemoval(photo, index);
  if (record) removedRecords.set(photo.id, record);
  forgetLostRecords();
}

export function rememberAddition(photo) {
  history.rememberAddition(photo);
  forgetLostRecords();
}

/** もう戻せない写真の中身は忘れる(写真は大きいので、持ち続けるとメモリが足りなくなるため)。 */
function forgetLostRecords() {
  const ids = new Set(history.removedIds());
  for (const id of removedRecords.keys()) {
    if (!ids.has(id)) removedRecords.delete(id);
  }
}

export function clearUndo() {
  history.clear();
  removedRecords.clear();
}

/** onUndone(動いた写真の id か null) は、戻したあとの一覧の描き直し。 */
export function connectUndo(onUndone) {
  byId('undo').addEventListener('click', () => undoOnce(onUndone));
  document.addEventListener('keydown', (event) => {
    if (!isUndoKey(event)) return;
    event.preventDefault();
    undoOnce(onUndone);
  });
}

/** いちばん新しい記録を1つ戻す。戻り値は UndoHistory.undo と同じ(戻せなければ null)。描き直しと保存は呼ぶ側。 */
export function undoLatest() {
  const undone = history.undo(session.draft.photos);
  if (!undone) return null;
  session.draft.photos = undone.photos;
  const record = undone.restored && removedRecords.get(undone.restored.id);
  if (record) putPhoto(record);
  forgetLostRecords();
  draftChanged();
  return undone;
}

async function undoOnce(onUndone) {
  // 小窓の裏や作業中に並びが変わると、見えている内容と食い違うので受け付けない(「一覧で並べ替え」の中は sort-dialog.js が受け持つ)
  if (isWorking() || document.querySelector('dialog[open]')) return;
  document.activeElement?.blur(); // 打ちかけの欄を先に確定させる
  const undone = undoLatest();
  if (!undone) {
    showMessage('これ以上は戻せません。');
    return;
  }
  onUndone(undone.movedId);
  if (undone.message) showMessage(undone.message);
  await saveNow(); // 写真の中身も戻るので、待たずに保存する
}
