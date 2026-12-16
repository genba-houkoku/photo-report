// 写真1枚のカード(番号・写真・撮影日・作業区分・状況・補足・削除)。
// カードは写真ごとに1回だけ作って使い回す(作り直すと、写真がちらつき、入力中の欄からカーソルも外れるため)。

import { photoAbove } from '../photos/order.js';
import { draftChanged, session } from '../session.js';
import {
  buildApplyCategoryButton, buildCopyAboveButton, buildNumberMove, buildRotateButtons, moveToNextOnEnter,
} from './card-tools.js';
import { element } from './dom.js';
import { chooseCategory } from './history-picker.js';
import { openPhotoViewer } from './photo-viewer.js';

/**
 * actions: onMoved(写真)・onDelete(写真)・onListChanged()・onRotated(id) と、
 *   onDateInput / onDateFinished / onCategoryFinished(写真)(1枚目の内容を空欄に入れる決まり)、inputOf(写真, 欄の名前)。
 * 戻り値: { card, inputs, refresh(番号) = 今の中身を映す, release() = 写真のメモリを返す }
 */
export function buildPhotoCard(photo, actions) {
  const { badge, column, row: moveRow } = buildNumberMove(photo, actions.onMoved);
  const thumbnail = buildThumbnail(photo, actions.onRotated);
  const inputs = {
    date: element('input', { type: 'date', className: 'date-input' }),
    category: element('input', { type: 'text', autocomplete: 'off', className: 'category-input' }),
    title: element('input', { type: 'text', autocomplete: 'off', className: 'title-input' }),
    details: element('textarea', { rows: 2, className: 'details-input', placeholder: '（補足があれば1行ずつ）' }),
  };
  const autoBadge = element('span', { className: 'auto-badge', textContent: '写真から自動' });
  const dateHint = element('span', { className: 'date-hint', textContent: '撮影日を入れてください' });
  const field = (label, input, className, ...extras) => element('label', { className: `field ${className}` },
    element('span', { className: 'label' }, label, ...extras), input);
  const dateField = field('撮影日', inputs.date, 'date-field', autoBadge);
  dateField.append(dateHint);
  const detailsField = field('補足（1行ずつ・何行でも）', inputs.details, 'details-field');

  const historyButton = element('button', { type: 'button', className: 'chip category-history', textContent: '作業区分の履歴' });
  const copyAboveButton = buildCopyAboveButton(photo, () => refreshFields());
  const detailsToggle = element('button', { type: 'button', className: 'link-button details-toggle' });
  const deleteButton = element('button', { type: 'button', className: 'button danger delete-button', textContent: '削除' });

  const card = element('article', { className: 'photo-card' },
    column, thumbnail.figure,
    element('div', { className: 'photo-fields' },
      element('div', { className: 'field-row' },
        dateField, field('作業区分（【 】は自動）', inputs.category, 'category-field'), field('状況', inputs.title, 'title-field')),
      element('div', { className: 'card-actions' },
        historyButton, copyAboveButton, buildApplyCategoryButton(photo, actions.onListChanged), detailsToggle),
      detailsField),
    deleteButton, moveRow);

  // 補足は空なら畳んで、カードを低くする(多くの写真を見渡せるように)。中身があるときは、隠れないよう開いておく
  let isDetailsOpen = false;
  const refreshDetails = () => {
    const hasText = Boolean(photo.details.trim());
    if (hasText) isDetailsOpen = true; // 打っている途中で全部消しても、欄が急に閉じないように
    detailsField.hidden = !isDetailsOpen;
    detailsToggle.hidden = hasText;
    detailsToggle.textContent = isDetailsOpen ? '補足を閉じる' : '＋ 補足を入れる';
  };
  const refreshDate = () => {
    card.classList.toggle('missing-date', !photo.date); // 入れ忘れに気づけるよう、黄色にする
    dateHint.hidden = Boolean(photo.date);
    autoBadge.hidden = !photo.date || photo.date !== photo.shotDate; // 手で変えたら「自動」は消す
  };
  const refreshFields = () => {
    for (const [key, input] of Object.entries(inputs)) {
      if (input.value !== photo[key]) input.value = photo[key]; // 打ち込み中の欄を邪魔しないよう、違うときだけ
    }
    refreshDate();
    refreshDetails();
  };

  for (const [key, input] of Object.entries(inputs)) {
    input.addEventListener('input', () => {
      photo[key] = input.value;
      if (key === 'date') {
        refreshDate();
        actions.onDateInput(photo);
      }
      if (key === 'details') refreshDetails();
      draftChanged();
    });
  }
  inputs.date.addEventListener('blur', () => actions.onDateFinished(photo));
  inputs.category.addEventListener('change', () => actions.onCategoryFinished(photo));
  moveToNextOnEnter(inputs.category, photo, (next) => actions.inputOf(next, 'category'));
  moveToNextOnEnter(inputs.title, photo, (next) => actions.inputOf(next, 'title'));
  historyButton.addEventListener('click', async () => {
    const category = await chooseCategory();
    if (category === null) return;
    photo.category = category;
    refreshFields();
    draftChanged();
    actions.onCategoryFinished(photo);
  });
  detailsToggle.addEventListener('click', () => {
    isDetailsOpen = !isDetailsOpen;
    refreshDetails();
    if (isDetailsOpen) inputs.details.focus();
  });
  deleteButton.addEventListener('click', () => actions.onDelete(photo));

  return {
    card,
    inputs,
    refresh: (number) => {
      badge.textContent = String(number);
      badge.setAttribute('aria-label', `${number}番。押すと移動先の番号を入れられます`);
      deleteButton.setAttribute('aria-label', `${number}番の写真を削除`);
      copyAboveButton.hidden = !photoAbove(session.draft.photos, photo); // 上に写真が無ければ、写す元が無い
      thumbnail.refresh();
      refreshFields();
    },
    release: thumbnail.release,
  };
}

/** 縮小した写真と回転ボタン。中身(record)が替わったときだけ、絵を入れ替える。 */
function buildThumbnail(photo, onRotated) {
  let url = '';
  let shown = null;
  const image = element('img', { className: 'thumbnail', alt: photo.fileName, draggable: false });
  const imageButton = element('button', { type: 'button', className: 'thumbnail-button' }, image);
  imageButton.setAttribute('aria-label', `${photo.fileName}を大きく表示`);
  imageButton.addEventListener('click', () => openPhotoViewer(photo, session.draft.photos.indexOf(photo) + 1));
  const missing = element('p', { className: 'photo-missing', textContent: '写真が見つかりません。削除して、もう一度選んでください。' });
  const rotateButtons = buildRotateButtons(photo, onRotated);
  const release = () => {
    URL.revokeObjectURL(url);
    image.removeAttribute('src');
    url = '';
    shown = null;
  };
  return {
    figure: element('figure', { className: 'thumb' },
      element('div', { className: 'thumb-frame' }, imageButton, missing, ...rotateButtons),
      element('figcaption', { textContent: photo.fileName })),
    refresh: () => {
      const record = session.photoData.get(photo.id) ?? null;
      [imageButton, ...rotateButtons].forEach((node) => { node.hidden = !record; });
      missing.hidden = Boolean(record);
      if (record === shown) return;
      const previousUrl = url;
      shown = record;
      url = record ? URL.createObjectURL(new Blob([record.jpeg], { type: 'image/jpeg' })) : '';
      if (url) image.src = url;
      URL.revokeObjectURL(previousUrl);
    },
    release,
  };
}
