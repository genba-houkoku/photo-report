// 写真カードの並べ替え: 番号の下の「つかむ所」を持って上下に動かす。
// つかむ所を限るのは、入力欄で文字を選ぶつもりや、画面を流すつもりの指で、カードが動いてしまわないように。

import { dropIndex, movePhoto } from '../photos/order.js';
import { draftChanged, session } from '../session.js';
import { byId } from './dom.js';
import { enableDrag, isInside, itemAt } from './drag.js';
import { highlightCard, renderPhotoList } from './photo-list.js';
import { rememberOrder } from './undo.js';

const SCROLL_SPEED = 0.9; // PC版の写真カードと同じ速さ(px/ミリ秒)

export function connectCardDrag() {
  enableDrag(byId('photo-list'), {
    scrollSpeed: SCROLL_SPEED,
    itemOf: (event) => event.target.closest('.drag-handle')?.closest('.photo-card'),
    onStart: () => document.activeElement?.blur(), // 打ちかけの欄を先に確定させる
    scrollArea,
    findTarget,
    onDrop: moveCard,
  });
}

/** 2列のときは右の列だけが、1列のときはページが流れる。ページのときは、上の帯の下を「上の端」とする。 */
function scrollArea() {
  const column = byId('main-column');
  if (getComputedStyle(column).overflowY === 'auto') {
    const { top, bottom, left, right } = column.getBoundingClientRect();
    return { top, bottom, left, right, scrollBy: (distance) => column.scrollBy(0, distance) };
  }
  return {
    top: byId('top-bar').getBoundingClientRect().bottom, bottom: window.innerHeight, left: 0, right: window.innerWidth,
    scrollBy: (distance) => window.scrollBy(0, distance),
  };
}

/** 一覧の外(上の帯・左の列・受水槽など)で離したときは、動かさない。 */
function findTarget(pointer, card) {
  const list = byId('photo-list').getBoundingClientRect();
  if (!isInside(pointer, scrollArea()) || pointer.y < list.top || pointer.y > list.bottom) return null;
  const target = itemAt(pointer, document.querySelectorAll('#photo-list > .photo-card'));
  if (!target || target === card) return null;
  const { top, bottom } = target.getBoundingClientRect();
  return { item: target, after: pointer.y > (top + bottom) / 2 }; // 下半分なら、その後ろへ
}

function moveCard(id, targetId, after) {
  const { photos } = session.draft;
  const ids = photos.map((photo) => photo.id);
  const to = dropIndex(ids, id, targetId, after);
  if (to === null) return;
  rememberOrder(id);
  session.draft.photos = movePhoto(photos, ids.indexOf(id), to);
  draftChanged();
  renderPhotoList();
  highlightCard(id, 'nearest'); // 指を離した所に見えているので、画面はなるべく動かさない
}
