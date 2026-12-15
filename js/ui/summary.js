// 「仕上がり」の枚数・ページ数と、撮影日の入っていない写真の知らせ。

import { missingDateNumbers, pageSummary, photoPageCount, realPhotos } from '../photos/order.js';
import { onDraftChanged, session } from '../session.js';
import { byId, element } from './dom.js';
import { focusPhotoDate } from './photo-list.js';

export function connectSummary() {
  onDraftChanged(refreshSummary);
  refreshSummary();
}

export function refreshSummary() {
  const { photos, jusuiso } = session.draft;
  const photoCount = realPhotos(photos).length;
  const blankCount = photos.length - photoCount; // 空欄も1枠としてページに数える(Excelでも枠線を残すため)
  const { pages, label } = pageSummary(photoPageCount(photos.length), jusuiso.enabled);
  byId('stat-photos').textContent = blankCount > 0 ? `${photoCount}枚＋空欄${blankCount}` : `${photoCount}枚`;
  byId('stat-pages-label').textContent = label;
  byId('stat-pages').textContent = `${pages}ページ`;

  const missing = missingDateNumbers(photos);
  byId('missing-dates').hidden = missing.length === 0;
  byId('missing-dates-text').textContent = `撮影日のない写真が${missing.length}枚あります。番号を押して、日付を入れてください`;
  byId('missing-dates-buttons').replaceChildren(...missing.map((number) => {
    const button = element('button', { type: 'button', className: 'button outline', textContent: `${number}番` });
    button.addEventListener('click', () => focusPhotoDate(number));
    return button;
  }));
}
