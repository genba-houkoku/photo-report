// 写真1枚ごとの入力欄(撮影日・作業区分・状況・補足)。

import { element } from './dom.js';

const thumbnailUrls = [];

/** photos の順にカードを並べ直す。onEdit(写真) は入力のたび、onDelete(写真, 番号) は削除ボタンで呼ぶ。 */
export function renderPhotoCards(container, photos, photoData, { onEdit, onDelete }) {
  thumbnailUrls.splice(0).forEach((url) => URL.revokeObjectURL(url)); // 前の一覧の分のメモリを返す
  container.replaceChildren(...photos.map((photo, index) => {
    const number = index + 1;
    const field = (label, key, control) => {
      control.value = photo[key];
      control.addEventListener('input', () => {
        photo[key] = control.value;
        if (key === 'date') dateNote.hidden = Boolean(control.value);
        onEdit(photo);
      });
      return element('label', { className: 'field' }, label, control);
    };
    const dateNote = element('p', {
      className: 'notice warning', hidden: Boolean(photo.date),
      textContent: '撮影日を写真から読めませんでした。入力してください。',
    });
    const deleteButton = element('button', { type: 'button', className: 'danger', textContent: `${number}枚目を消す` });
    deleteButton.addEventListener('click', () => onDelete(photo, number));
    return element('article', { className: 'card' },
      element('h3', { textContent: `${number}枚目: ${photo.fileName}` }),
      thumbnail(photoData.get(photo.id), number),
      dateNote,
      field('撮影日', 'date', element('input', { type: 'date' })),
      field('作業区分(空欄でもよい)', 'category', element('input', { type: 'text', autocomplete: 'off' })),
      field('状況', 'title', element('input', { type: 'text', autocomplete: 'off' })),
      field('補足(改行できます)', 'details', element('textarea', { rows: 3 })),
      element('div', { className: 'delete-row' }, deleteButton));
  }));
}

function thumbnail(data, number) {
  if (!data) {
    return element('p', { className: 'notice error', textContent: '写真が見つかりません。消して、もう一度選んでください。' });
  }
  const url = URL.createObjectURL(new Blob([data.jpeg], { type: 'image/jpeg' }));
  thumbnailUrls.push(url);
  return element('img', { src: url, alt: `${number}枚目の写真`, className: 'thumbnail' });
}
