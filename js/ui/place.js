// 全画面のプレビューを開く前に見ていた所を覚え、閉じたときにそこへ戻す。

import { byId } from './dom.js';

/**
 * 今見えている所を覚え、そこへ戻す関数を返す。
 * 流した量ではなく「上端に見えていた枠」で覚えるのは、そのあいだに上の枠が増える(できたファイルなど)と、同じ量では別の所になるため。
 */
export function rememberPlace() {
  const top = byId('top-bar').getBoundingClientRect().bottom;
  const places = new Map(); // 流れる箱 → { block, offset }。広い画面では、左右の列が別々に流れる
  for (const block of document.querySelectorAll('.side > *, #main-column > *, #photo-list > *')) {
    const box = scrollBoxOf(block);
    const rect = block.getBoundingClientRect();
    // 「写真」の枠はカード全部を含むので、中のカードが見えていればカードのほうで覚える(後から見るほうが優先)
    const isInner = places.has(box) && places.get(box).block.contains(block);
    if (rect.bottom > top && (!places.has(box) || isInner)) places.set(box, { block, offset: rect.top });
  }
  return () => places.forEach(({ block, offset }, box) => {
    if (block.isConnected) box.scrollTop += block.getBoundingClientRect().top - offset;
  });
}

function scrollBoxOf(block) {
  const column = block.closest('.side, #main-column');
  return getComputedStyle(column).overflowY === 'auto' ? column : document.scrollingElement;
}
