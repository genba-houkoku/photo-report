// 今の状態から、押せるボタンと触れる欄を決める。ここ以外では、これらの disabled と inert を書き換えない
// (「一覧で並べ替え」の小窓の中は、写真を足す2つのボタンだけがここで、ほかは sort-dialog.js が決める)。

import { onDraftChanged, session } from '../session.js';
import { onWorkChanged, workState } from './busy.js';
import { byId } from './dom.js';
import { canUndo } from './undo.js';

export function connectControls() {
  onWorkChanged(refreshControls);
  onDraftChanged(refreshControls);
  refreshControls();
}

export function refreshControls() {
  const { kind, isUpdating, rotatingCount } = workState();
  const { photos } = session.draft;
  const isLocked = kind !== '' || isUpdating;
  const isRotating = rotatingCount > 0;
  document.querySelectorAll('[data-busy-lock], [data-entrance], #new-report').forEach((button) => { button.disabled = isLocked; });
  byId('undo').disabled = isLocked || !canUndo();
  // 回し終わる前に新規作成や更新へ進むと、回した結果の行き先が無くなるので待ってもらう
  if (isRotating) byId('new-report').disabled = true;
  // 空欄だけの報告書も作れる。回している途中で作ると、回す前の向きで入ってしまうので待ってもらう
  for (const id of ['make-excel', 'make-pdf']) byId(id).disabled = isLocked || isRotating || photos.length === 0;
  byId('sort-by-shot').disabled = isLocked || photos.length < 2;
  byId('open-sort-dialog').disabled = isLocked || isRotating || photos.length < 2;
  // 始まらない不具合があっても直した版を受け取れるように、「今すぐ更新」は始まる前でも押せる
  byId('apply-update').disabled = isUpdating || isRotating || !['', 'start'].includes(kind);

  // 作成中・新規作成中・更新中は、書いた文字が反映されずに失われるので、欄を全部止める
  byId('workspace').inert = isUpdating || ['start', 'make', 'new'].includes(kind);
  // 取り込み中は、並びが途中で変わらないように写真だけ止める。表紙は入力できる
  for (const id of ['photo-tools', 'photos-area']) byId(id).inert = kind === 'import';
}
