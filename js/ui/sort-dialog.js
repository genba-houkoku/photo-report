// 「一覧で並べ替え」の小窓。3枚ずつのページ枠で全体を見ながら、順番を変える。
// 「この順番にする」を押すまで元の並びを変えないよう、ここでは写真の id の順番だけを持つ。
// 写真・空欄の追加と「×」は、入れた説明を巻き込んで失わないよう、すぐ報告書に入れる(「やめる」で捨てるのは順番だけ)。

import { dropIndex, isUndoKey, movePhoto, orderByIds, PHOTOS_PER_PAGE } from '../photos/order.js';
import { draftChanged, saveNow, session } from '../session.js';
import { isWorking, onWorkChanged } from './busy.js';
import { byId, element } from './dom.js';
import { buildDragHandle, cancelDrag, enableDrag, isInside, itemAt } from './drag.js';
import { askConfirm, bringMessagesBack, showMessage } from './messages.js';
import { appendBlank, onPhotoListRendered, removePhoto, renderPhotoList } from './photo-list.js';
import { rememberOrder, undoLatest } from './undo.js';

const SCROLL_SPEED = 0.6; // PC版の小窓と同じ速さ(px/ミリ秒)。コマは小さいので、カードより遅くする

let ids = [];          // 小窓の中の順番
let steps = [];        // 小窓の中の「元に戻す」。{ ids: 1つ前の順番, movedId: 動かした写真, changedPhotos: 写真の増減も戻すか }
let isAsking = false;  // 確認に答えてもらっている最中か
const tiles = new Map(); // 写真の id → buildTile が返したもの

const isOpen = () => byId('sort-dialog').open;
const currentOrder = () => orderByIds(session.draft.photos, ids);
/** 「動かしたか」ではなく「今の並びと違うか」で見る(動かして元に戻したときに、無用な確認を出さないため)。 */
const orderDiffers = () => currentOrder().some((photo, index) => photo !== session.draft.photos[index]);

export function connectSortDialog() {
  const dialog = byId('sort-dialog');
  byId('open-sort-dialog').addEventListener('click', open);
  byId('sort-add-blank').addEventListener('click', addBlank);
  byId('sort-undo').addEventListener('click', undoStep);
  byId('sort-apply').addEventListener('click', apply);
  byId('sort-cancel').addEventListener('click', requestClose);
  dialog.addEventListener('cancel', (event) => { // 右上の「×」
    event.preventDefault();
    requestClose();
  });
  dialog.addEventListener('close', cleanUp);
  // 欄を離れたあとのキーは小窓に届かないので、ページ全体で受け取る
  document.addEventListener('keydown', handleKey);
  onPhotoListRendered(followPhotos);
  onWorkChanged(() => {
    followPhotos(); // 取り込みが終わって、足した写真の並びが決まった
    refreshButtons();
  });
  enableDrag(byId('sort-pages'), {
    scrollSpeed: SCROLL_SPEED, itemOf: grabbedTile, scrollArea, findTarget, onDrop: moveTile,
  });
}

function open() {
  if (isWorking() || session.draft.photos.length < 2) return;
  document.activeElement?.blur(); // 打ちかけの状況を、コマの文字に出せるように確定させる
  ids = session.draft.photos.map((photo) => photo.id);
  steps = [];
  render();
  refreshButtons();
  byId('sort-dialog').showModal();
  byId('sort-scroll').scrollTop = 0;
}

/** 小窓の写真のメモリを全部返す。写真が多いとき、開くたびに増え続けて iPad が落ちないように。 */
function cleanUp() {
  if (isOpen()) return; // 閉じた知らせは少し遅れて届く。すぐ開き直したときに、新しい中身を片付けないように
  cancelDrag();
  tiles.forEach((entry) => entry.release());
  tiles.clear();
  byId('sort-pages').replaceChildren();
  ids = [];
  steps = [];
  bringMessagesBack();
}

/** 取り込み中は、写真の並びが決まっていないので、並べ替えと確定を止める。 */
function refreshButtons() {
  const isLocked = isWorking();
  byId('sort-pages').inert = isLocked;
  for (const id of ['sort-add-blank', 'sort-apply']) byId(id).disabled = isLocked;
  byId('sort-undo').disabled = isLocked || steps.length === 0;
}

// ============================================================
// コマを並べる
// ============================================================
function render() {
  cancelDrag(); // つかんだまま並べ直すと、線や薄い表示が別のコマに残るため
  const photos = currentOrder();
  const aliveIds = new Set(photos.map((photo) => photo.id));
  for (const [id, entry] of tiles) {
    if (aliveIds.has(id)) continue;
    entry.release();
    tiles.delete(id);
  }
  const nodes = photos.map((photo, index) => {
    if (!tiles.has(photo.id)) tiles.set(photo.id, buildTile(photo));
    const { tile, refresh } = tiles.get(photo.id);
    refresh(index + 1);
    return tile;
  });
  const pages = [];
  for (let start = 0; start < nodes.length; start += PHOTOS_PER_PAGE) {
    pages.push(element('section', { className: 'sort-page' },
      element('h3', { textContent: `${start / PHOTOS_PER_PAGE + 1}ページ目` }),
      element('div', { className: 'sort-page-photos' }, ...nodes.slice(start, start + PHOTOS_PER_PAGE))));
  }
  if (pages.length === 0) pages.push(element('p', { className: 'note', textContent: '写真がありません。' }));
  byId('sort-pages').replaceChildren(...pages);
}

/** コマは写真ごとに1回だけ作って使い回す(動かすたびに作ると、60枚の写真が毎回読み直しになってちらつくため)。 */
function buildTile(photo) {
  let url = '';
  let shown; // 今出している中身。まだ何も出していないときは undefined
  const picture = element('div', { className: 'sort-picture' });
  const number = element('span', { className: 'sort-number' });
  const caption = element('div', { className: 'sort-caption' });
  const removeButton = element('button', { type: 'button', className: 'sort-delete' }, element('span', { textContent: '×' }));
  removeButton.addEventListener('click', () => removeTile(photo));
  const tile = element('div', { className: 'sort-tile' },
    picture, number, removeButton, caption, buildDragHandle('指でつかんで、入れたい所へ動かします', 'つかむ'));
  tile.dataset.id = photo.id;
  tile.classList.toggle('blank-tile', photo.blank);
  const release = () => {
    URL.revokeObjectURL(url);
    url = '';
  };
  const refreshPicture = () => {
    const record = session.photoData.get(photo.id) ?? null;
    if (record === shown) return;
    release();
    shown = record;
    if (record) url = URL.createObjectURL(new Blob([record.jpeg], { type: 'image/jpeg' }));
    // 見えている分だけ読むように lazy にする(大きな写真を60枚いちどに広げると、メモリが足りなくなるため)
    picture.replaceChildren(record
      ? element('img', { loading: 'lazy', decoding: 'async', draggable: false, alt: photo.fileName, src: url })
      : element('span', { textContent: photo.blank ? '空欄' : '写真なし' }));
  };
  return {
    tile,
    refresh: (position) => {
      number.textContent = String(position);
      removeButton.setAttribute('aria-label', `${position}番の${photo.blank ? '空欄' : '写真'}を外す`);
      caption.textContent = photo.title.trim() || photo.fileName;
      tile.classList.toggle('missing-date', !photo.blank && !photo.date);
      refreshPicture();
    },
    release,
  };
}

/** 指定のコマを見える所まで動かして光らせる。 */
function flashTile(id) {
  const tile = tiles.get(id)?.tile;
  if (!tile) return;
  tile.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  tile.classList.remove('flash');
  void tile.offsetWidth; // 続けて呼ばれても、光らせる動きを最初からやり直すため(一度描かせる)
  tile.classList.add('flash');
}

/** 報告書の写真が増減したとき、動かした途中の順番を保ったまま合わせる。足した写真は最後に入れて、そこを見せる。 */
function followPhotos() {
  if (!isOpen() || isWorking()) return; // 取り込みの途中は並びがまだ決まっていないので、終わってからまとめて合わせる
  const known = new Set(ids);
  ids = currentOrder().map((photo) => photo.id);
  render();
  const added = ids.find((id) => !known.has(id));
  if (added) flashTile(added);
}

// ============================================================
// つかんで動かす
// ============================================================
/** 指とペンは下の帯だけ(写真の上の指は、一覧を流すのに使うため)。マウスはコマのどこでもつかめる。 */
function grabbedTile(event) {
  const tile = event.target.closest('.sort-tile');
  if (!tile || isAsking || event.target.closest('.sort-delete')) return null;
  return event.pointerType === 'mouse' || event.target.closest('.drag-handle') ? tile : null;
}

function scrollArea() {
  const box = byId('sort-scroll');
  const { top, bottom, left, right } = box.getBoundingClientRect();
  return { top, bottom, left, right, scrollBy: (distance) => box.scrollBy(0, distance) };
}

function findTarget(pointer, tile) {
  if (!isInside(pointer, scrollArea())) return null;
  const pages = byId('sort-pages');
  // ページ枠の中のすき間なら、そのページの中で探す(となりのページの写真に吸い寄せられないように)
  const page = [...pages.querySelectorAll('.sort-page')].find((node) => isInside(pointer, node.getBoundingClientRect()));
  const target = itemAt(pointer, (page ?? pages).querySelectorAll('.sort-tile'));
  if (!target || target === tile) return null;
  const { left, right } = target.getBoundingClientRect();
  return { item: target, after: pointer.x >= (left + right) / 2 };
}

function moveTile(id, targetId, after) {
  const to = dropIndex(ids, id, targetId, after);
  if (to === null) return;
  steps.push({ ids, movedId: id, changedPhotos: false });
  ids = movePhoto(ids, ids.indexOf(id), to);
  render();
  refreshButtons();
  flashTile(id);
}

// ============================================================
// 空欄の追加・外す・元に戻す
// ============================================================
function addBlank() {
  if (isWorking() || isAsking) return;
  steps.push({ ids, movedId: null, changedPhotos: true });
  const blank = appendBlank(); // 一覧の描き直しの知らせを受けて、小窓の最後にも入る
  refreshButtons();
  showMessage(`${ids.indexOf(blank.id) + 1}番に空欄を足しました（「元に戻す」で取り消せます）。`);
}

async function removeTile(photo) {
  if (isWorking() || isAsking) return;
  const step = { ids, movedId: photo.id, changedPhotos: true };
  isAsking = true;
  try {
    if (await removePhoto(photo, ids.indexOf(photo.id) + 1)) steps.push(step);
  } finally {
    isAsking = false;
    refreshButtons();
  }
}

function undoStep() {
  if (isWorking() || isAsking || steps.length === 0) return;
  const step = steps.pop();
  // 写真の増減は報告書の記録から戻す。小窓を開いているあいだに積まれるのは増減だけなので、いちばん新しい記録がこれに当たる
  const undone = step.changedPhotos ? undoLatest() : null;
  if (step.changedPhotos && !undone) showMessage('これ以上は戻せません。');
  if (undone?.message) showMessage(undone.message);
  ids = orderByIds(session.draft.photos, step.ids).map((photo) => photo.id); // そのあいだに写真が増えていても落とさない
  if (undone) {
    renderPhotoList(); // 後ろの一覧にも戻す。知らせを受けて、小窓も描き直される
    saveNow();
  } else {
    render();
  }
  refreshButtons();
  if (step.movedId) flashTile(step.movedId);
}

function handleKey(event) {
  if (!isOpen() || byId('confirm-dialog').open) return;
  if (event.key === 'Escape') {
    // 標準の動きに任せると、続けて押したときに確認なしで閉じることがある
    event.preventDefault();
    if (!event.repeat) requestClose();
  } else if (isUndoKey(event)) {
    event.preventDefault();
    undoStep();
  }
}

// ============================================================
// 確定・やめる
// ============================================================
function apply() {
  if (isWorking() || isAsking) return;
  const isChanged = orderDiffers();
  if (isChanged) {
    rememberOrder(); // 何回動かしても記録は1つ。上の帯の「元に戻す」1回で、開く前の順番に戻る
    session.draft.photos = currentOrder();
    draftChanged();
  }
  byId('sort-dialog').close();
  if (isChanged) renderPhotoList();
}

async function requestClose() {
  if (isAsking) return;
  cancelDrag();
  isAsking = true;
  try {
    if (!orderDiffers() || await askConfirm('並べ替えた順番を捨てて閉じますか？', '捨てて閉じる')) byId('sort-dialog').close();
  } finally {
    isAsking = false;
  }
}
