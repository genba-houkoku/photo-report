// 写真を押したときの拡大。小さい絵では見分けにくい現場写真を、確かめながら説明を書けるようにする。

import { session } from '../session.js';
import { byId } from './dom.js';

let url = '';

export function openPhotoViewer(photo, number) {
  const record = session.photoData.get(photo.id);
  const dialog = byId('photo-viewer');
  if (!record || dialog.open) return;
  url = URL.createObjectURL(new Blob([record.jpeg], { type: 'image/jpeg' }));
  byId('photo-viewer-image').src = url;
  byId('photo-viewer-image').alt = photo.fileName;
  byId('photo-viewer-caption').textContent = `${number}番　${photo.fileName}`;
  dialog.showModal();
}

export function connectPhotoViewer() {
  const dialog = byId('photo-viewer');
  // どこを押しても閉じる(小さな × を狙わなくて済むように)
  dialog.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { // 大きい絵をメモリに残さない
    byId('photo-viewer-image').removeAttribute('src');
    URL.revokeObjectURL(url);
  });
}
