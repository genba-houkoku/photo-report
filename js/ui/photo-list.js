// 写真と空欄の一覧: 描き直し・ページの区切り・削除・撮影順・空欄の追加と、1枚目の内容を空欄に入れる決まり。

import {
  PHOTOS_PER_PAGE, fillEmptyCategories, fillEmptyDates, firstRealPhoto, newBlank, sortByShotDatetime,
} from '../photos/order.js';
import { draftChanged, newId, onDraftChanged, removePhotoData, saveNow, session } from '../session.js';
import { buildBlankCard } from './blank-card.js';
import { isWorking } from './busy.js';
import { byId, element } from './dom.js';
import { askConfirm, showMessage } from './messages.js';
import { buildPhotoCard } from './photo-card.js';
import { clearUndo, connectUndo, rememberAddition, rememberOrder, rememberRemoval } from './undo.js';

const JUSUISO_PAGE_COUNT = 2; // 受水槽の「報告書」「点検結果」。付けると、写真の紙が2枚うしろへずれる

const cards = new Map(); // 写真の id → buildPhotoCard / buildBlankCard が返したもの
let dividers = [];
const renderListeners = [];

export function connectPhotoList() {
  // どこに入ったか分かるように、足した空欄まで動かして光らせる
  for (const id of ['add-blank', 'add-blank-empty']) byId(id).addEventListener('click', () => highlightCard(appendBlank().id));
  byId('sort-by-shot').addEventListener('click', sortByShot);
  connectUndo((movedId) => {
    renderPhotoList();
    if (movedId) highlightCard(movedId);
  });
  onDraftChanged(refreshDividers); // 受水槽のスイッチで、何枚目の紙かが変わるため
  startNewList();
}

/** 一覧を描き直すたびに呼ぶ関数を足す(開いている「一覧で並べ替え」の小窓を、同じ写真に合わせるため)。 */
export function onPhotoListRendered(listener) {
  renderListeners.push(listener);
}

/** 報告書が入れ替わったとき(開いたとき・新規作成)に呼ぶ。前の報告書の写真の中身は、ここで全部手放す。 */
export function startNewList() {
  clearUndo();
  dateCopyTargets = null;
  // 1枚目に日付がある下書きは「初回は済んだ」扱いにする。開き直して1枚目を直しただけで、ほかの写真の日付が埋まらないように
  isFirstDateCopied = Boolean(firstRealPhoto(session.draft.photos)?.date);
  renderPhotoList();
}

// ============================================================
// 描き直し
// ============================================================
const cardActions = {
  onMoved: (photo) => {
    renderPhotoList();
    highlightCard(photo.id);
  },
  onDelete: (photo) => removePhoto(photo),
  onListChanged: renderPhotoList,
  onRotated: () => renderPhotoList(),
  onDateInput: copyFirstDateOnce,
  onDateFinished: finishFirstDateCopy,
  onCategoryFinished: copyFirstCategoryToEmpty,
  inputOf: (photo, key) => cards.get(photo.id)?.inputs?.[key],
};

export function renderPhotoList() {
  const { photos } = session.draft;
  const aliveIds = new Set(photos.map((photo) => photo.id));
  for (const [id, entry] of cards) {
    if (aliveIds.has(id)) continue;
    entry.release();
    entry.card.remove();
    cards.delete(id);
  }
  dividers = [];
  const nodes = photos.flatMap((photo, index) => {
    if (!cards.has(photo.id)) {
      const entry = (photo.blank ? buildBlankCard : buildPhotoCard)(photo, cardActions);
      entry.card.dataset.id = photo.id; // つかんで動かすときの見分け
      cards.set(photo.id, entry);
    }
    const { card, refresh } = cards.get(photo.id);
    refresh(index + 1);
    if (index % PHOTOS_PER_PAGE !== 0) return [card];
    const divider = element('div', { className: 'page-divider' });
    dividers.push(divider);
    return [divider, card];
  });
  placeNodes(byId('photo-list'), nodes);
  refreshDividers();
  byId('empty-drop').hidden = photos.length > 0;
  byId('photo-tools').hidden = photos.length === 0;
  renderListeners.forEach((listener) => listener());
}

/** 場所の変わらないカードには触らない(外して入れ直すと、入力中の欄からカーソルが外れるため)。 */
function placeNodes(container, nodes) {
  const keep = new Set(nodes);
  [...container.children].forEach((node) => { if (!keep.has(node)) node.remove(); });
  nodes.forEach((node, index) => {
    if (container.children[index] !== node) container.insertBefore(node, container.children[index] ?? null);
  });
}

/** 「1ページ目(2枚目の紙)」。表紙と受水槽の2ページの後ろに写真が入る。 */
function refreshDividers() {
  const papersBefore = 1 + (session.draft.jusuiso.enabled ? JUSUISO_PAGE_COUNT : 0);
  dividers.forEach((divider, index) => {
    divider.textContent = `${index + 1}ページ目（${index + 1 + papersBefore}枚目の紙）`;
  });
}

/** 指定の写真まで画面を動かし、カードを光らせて場所を知らせる。block が 'nearest' なら、もう見えているときは動かさない。 */
export function highlightCard(id, block = 'center') {
  const card = cards.get(id)?.card;
  if (!card) return;
  card.scrollIntoView({ behavior: 'smooth', block });
  card.classList.remove('flash');
  void card.offsetWidth; // 続けて呼ばれても光らせる動きを最初からやり直すため(一度描かせる)
  card.classList.add('flash');
}

/** 撮影日の無い写真へ移って、日付の欄を選ぶ。 */
export function focusPhotoDate(number) {
  const photo = session.draft.photos[number - 1];
  const input = photo && cards.get(photo.id)?.inputs?.date;
  if (!input) return;
  highlightCard(photo.id);
  input.focus({ preventScroll: true });
}

// ============================================================
// 1枚目の内容を、空欄の写真に入れる(「1枚目」は、空欄の枠を飛ばした最初の写真)
// ============================================================
let isFirstDateCopied = false; // 1枚目の撮影日を全体へ入れ終わったか
let dateCopyTargets = null;    // 入れた写真。日付の欄を離れるまでは、打ち直しに追従させる

/** 1枚目の作業区分を、まだ空の写真にも入れる。入力済み(黒板から入ったものも)は変えない。 */
function copyFirstCategoryToEmpty(changed) {
  const { photos } = session.draft;
  if (firstRealPhoto(photos) !== changed) return;
  if (fillEmptyCategories(photos, changed.category).length === 0) return;
  draftChanged();
  renderPhotoList();
}

/** 後から足した写真にも、1枚目の作業区分を入れる。 */
export function copyFirstCategoryToAdded(added) {
  return fillEmptyCategories(added, firstRealPhoto(session.draft.photos)?.category);
}

/**
 * 1枚目の撮影日を初めて入れたら、日付が空の写真すべてに同じ日付を入れる。
 * 初回だけなのは、後で1枚目だけ直したときに、ほかの写真の日付まで変わらないようにするため。
 * 日付は選んでいる途中の値も届くので、欄を離れるまでは打ち直しに追従させる。
 */
function copyFirstDateOnce(changed) {
  const { photos } = session.draft;
  if (firstRealPhoto(photos) !== changed) return;
  if (dateCopyTargets) {
    dateCopyTargets.forEach((photo) => { photo.date = changed.date; });
  } else {
    if (isFirstDateCopied || !changed.date) return;
    dateCopyTargets = fillEmptyDates(photos.filter((photo) => photo !== changed), changed.date);
    isFirstDateCopied = true;
  }
  renderPhotoList();
}

function finishFirstDateCopy(photo) {
  if (!dateCopyTargets) return;
  if (!photo.date) isFirstDateCopied = false; // 消して離れたときは、入れ直せるように「初回」へ戻す
  dateCopyTargets = null;
}

// ============================================================
// 削除・空欄の追加・撮影順
// ============================================================
/** 確かめてから外す。外したら true。number は、小窓の中だけで並べ替えた途中の番号を見せたいときに渡す。 */
export async function removePhoto(photo, number = session.draft.photos.indexOf(photo) + 1) {
  const noun = photo.blank ? '空欄' : '写真';
  const isAgreed = await askConfirm(
    `${number}番の${noun}を報告書から外しますか？${photo.blank ? '' : '\n（撮影した元の写真は消えません）'}`, '外す');
  const index = session.draft.photos.indexOf(photo);
  if (!isAgreed || index < 0 || isWorking()) return false;
  rememberRemoval(photo, index, session.photoData.get(photo.id));
  session.draft.photos = session.draft.photos.filter((other) => other !== photo);
  if (!photo.blank) removePhotoData(photo.id);
  if (!firstRealPhoto(session.draft.photos)) isFirstDateCopied = false; // 写真を全部外したら、最初からやり直しと同じ扱い
  draftChanged();
  renderPhotoList();
  showMessage(`${number}番の${noun}を外しました（間違えたときは「元に戻す」で戻せます）。`);
  saveNow(); // 終わりは待たない(外したことを、呼んだ側がすぐ「元に戻す」の記録に入れられるように)
  return true;
}

/** 空欄の枠を一覧の最後に足して返す。 */
export function appendBlank() {
  const blank = newBlank(newId());
  session.draft.photos = [...session.draft.photos, blank];
  rememberAddition(blank);
  draftChanged();
  renderPhotoList();
  return blank;
}

async function sortByShot() {
  const isAgreed = await askConfirm('撮影した日時の順に並べ直します。\n手で入れ替えた順番は元に戻ります'
    + '（撮影日時の記録が無い写真は最後、空欄はさらにその後ろになります）。\nよろしいですか？', '並べ替える');
  if (!isAgreed || isWorking()) return;
  rememberOrder();
  session.draft.photos = sortByShotDatetime(session.draft.photos);
  draftChanged();
  renderPhotoList();
  showMessage('撮影した順に並べ直しました（「元に戻す」で戻せます）。');
}
