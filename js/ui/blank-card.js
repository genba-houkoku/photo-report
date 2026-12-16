// 空欄の枠(写真も説明も無い枠)のカード。写真カードと同じ枠・番号・削除を持ち、入力欄・回転・拡大は出さない。

import { buildNumberMove } from './card-tools.js';
import { element } from './dom.js';

const BLANK_TITLE = '空欄（写真・説明なし）';
const BLANK_NOTE = 'Excelでは枠線だけが入ります。あとで写真を貼ったり手書きしたりできます';

/** 戻り値の形は photo-card.js の buildPhotoCard と同じ。 */
export function buildBlankCard(photo, { onMoved, onDelete }) {
  const { badge, column, row: moveRow } = buildNumberMove(photo, onMoved);
  const box = element('div', { className: 'blank-box', textContent: '空欄' });
  box.setAttribute('aria-hidden', 'true'); // 隣に「空欄(写真・説明なし)」とあるので、読み上げは1回でよい
  const deleteButton = element('button', { type: 'button', className: 'button danger delete-button', textContent: '削除' });
  deleteButton.addEventListener('click', () => onDelete(photo));
  const card = element('article', { className: 'photo-card blank-card' },
    column, box,
    element('div', { className: 'blank-body' },
      element('p', { className: 'blank-title', textContent: BLANK_TITLE }), element('p', { className: 'note', textContent: BLANK_NOTE })),
    deleteButton, moveRow);
  return {
    card,
    refresh: (number) => {
      badge.textContent = String(number);
      badge.setAttribute('aria-label', `${number}番。押すと移動先の番号を入れられます`);
      deleteButton.setAttribute('aria-label', `${number}番の空欄を削除`);
    },
    release: () => {},
  };
}
