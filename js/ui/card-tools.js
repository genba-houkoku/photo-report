// 写真カードの便利ボタンとキー操作(番号で移動・上の写真と同じ・全部に反映・回転・改行キーで次の写真へ)。
// 一覧の描き直しは photo-list.js が受け持つので、終わったことだけを渡された関数で知らせる。

import { movePhoto, parseTargetNumber, photoAbove, photoBelow, photosWithDifferentCategory } from '../photos/order.js';
import { rotatePhoto } from '../photos/resize.js';
import { draftChanged, putPhoto, session } from '../session.js';
import { changeRotatingCount } from './busy.js';
import { element } from './dom.js';
import { buildDragHandle } from './drag.js';
import { askConfirm, showMessage } from './messages.js';
import { rememberOrder } from './undo.js';

const numberOf = (photo) => session.draft.photos.indexOf(photo) + 1;

function chip(textContent, className, onClick) {
  const button = element('button', { type: 'button', className: `chip ${className}`, textContent });
  button.addEventListener('click', onClick);
  return button;
}

// ============================================================
// 番号で移動・つかむ所
// ============================================================
/**
 * 番号のボタンと、押すと開く「移動先の番号」の欄、その下の「つかむ所」(動きは card-drag.js)。写真カードと空欄カードで同じものを使う。
 * iPhone の数字キーボードには改行キーが無いので「移動」「やめる」を付け、欄から離れても閉じない。
 */
export function buildNumberMove(photo, onMoved) {
  const badge = element('button', { type: 'button', className: 'number-badge' });
  const input = element('input', { type: 'text', inputMode: 'numeric', enterKeyHint: 'go', autocomplete: 'off', className: 'number-input' });
  const problem = element('p', { className: 'number-error', role: 'alert', hidden: true });
  const moveButton = element('button', { type: 'button', className: 'button primary', textContent: '移動' });
  const cancelButton = element('button', { type: 'button', className: 'button outline', textContent: 'やめる' });
  const row = element('div', { className: 'move-row', hidden: true },
    element('label', {}, element('span', { className: 'label', textContent: '移動先の番号' }), input), moveButton, cancelButton, problem);

  const showProblem = (text) => {
    problem.textContent = text;
    problem.hidden = !text;
    input.setAttribute('aria-invalid', String(Boolean(text)));
  };
  const close = () => {
    row.hidden = true;
    showProblem('');
  };
  const move = () => {
    const { photos } = session.draft;
    const target = parseTargetNumber(input.value, photos.length);
    if (target === null) {
      showProblem(`1〜${photos.length}の番号を入れてください`);
      input.focus();
      return;
    }
    const from = photos.indexOf(photo);
    close();
    if (from < 0 || from === target - 1) return;
    rememberOrder(photo.id);
    session.draft.photos = movePhoto(photos, from, target - 1);
    draftChanged();
    onMoved(photo);
  };

  badge.addEventListener('click', () => {
    if (!row.hidden) {
      close();
      return;
    }
    row.hidden = false;
    input.value = String(numberOf(photo));
    input.focus();
    input.select();
  });
  moveButton.addEventListener('click', move);
  cancelButton.addEventListener('click', close);
  input.addEventListener('keydown', (event) => {
    if (event.isComposing) return; // 日本語入力の確定を、移動と取り違えないため
    if (event.key === 'Escape') close();
    if (event.key === 'Enter') {
      event.preventDefault();
      move();
    }
  });
  const handle = buildDragHandle('つかんで上下に動かすと順番が変わります。番号のボタンでも移動できます', 'つかんで', '移動');
  return { badge, column: element('div', { className: 'handle-column' }, badge, handle), row };
}

// ============================================================
// 上の写真と同じ・全部に反映
// ============================================================
/** 1つ上の写真の状況・補足を写す。撮影日と作業区分は、別に自動で入るので写さない。 */
export function buildCopyAboveButton(photo, onChanged) {
  return chip('上の写真と同じ', 'copy-above', async () => {
    const above = photoAbove(session.draft.photos, photo);
    if (!above) return;
    if (!above.title.trim() && !above.details.trim()) {
      showMessage('上の写真の状況・補足が空欄です。');
      return;
    }
    // 打ち込んだ内容を黙って消さないよう、中身が違うときだけ確かめる
    const hasOwnText = photo.title.trim() || photo.details.trim();
    const differs = photo.title !== above.title || photo.details !== above.details;
    if (hasOwnText && differs
      && !await askConfirm('今入っている状況・補足を、上の写真と同じ内容に置き換えますか？', '置き換える')) return;
    photo.title = above.title;
    photo.details = above.details;
    draftChanged();
    onChanged();
  });
}

/** 途中で区分を変えたときに、ほかの写真も一度に書き換える(自動入力は、空欄にしか入れないため)。 */
export function buildApplyCategoryButton(photo, onChanged) {
  return chip('この作業区分を全部に反映', 'apply-category', async () => {
    const category = photo.category.trim();
    if (!category) {
      showMessage('先に、この写真の作業区分を入れてください。');
      return;
    }
    const targets = photosWithDifferentCategory(session.draft.photos, category);
    if (targets.length === 0) {
      showMessage('すべての写真が同じ作業区分になっています。');
      return;
    }
    // 手で入れた区分も消える操作なので、何枚変わるかを見せて確かめる
    if (!await askConfirm(`${targets.length}枚の写真の作業区分を「${category}」に書き換えますか？`, '書き換える')) return;
    targets.forEach((target) => { target.category = category; });
    draftChanged();
    onChanged();
  });
}

// ============================================================
// 回転
// ============================================================
// 回している写真の id。カードは削除→元に戻すで作り直されるので、カードでなくここで覚える
const rotatingIds = new Set();

/** 左右に90度回すボタン。保管庫の写真を回したものに入れ替える(撮影した元の写真は変えない)。 */
export function buildRotateButtons(photo, onRotated) {
  const button = (textContent, label, quarterTurns) => {
    const node = element('button', { type: 'button', className: 'rotate-button', textContent });
    node.setAttribute('aria-label', label);
    node.addEventListener('click', () => rotate(photo, quarterTurns, onRotated));
    return node;
  };
  return [button('⟲', '左に90度回す', -1), button('⟳', '右に90度回す', 1)];
}

async function rotate(photo, quarterTurns, onRotated) {
  const record = session.photoData.get(photo.id);
  // 続けて押しても1回ずつ回す(同じ写真から2つ作ると、片方の回転が消えるため)
  if (!record || rotatingIds.has(photo.id)) return;
  rotatingIds.add(photo.id);
  changeRotatingCount(1); // 回し終わるまで、Excel・PDF を押せなくする
  try {
    const rotated = await rotatePhoto(record, quarterTurns);
    // 回しているあいだに外された写真や、新規作成で消えた写真を、保管庫に戻してしまわないように
    if (!session.photoData.has(photo.id)) return;
    putPhoto(rotated);
    draftChanged();
    onRotated(photo.id);
  } catch (error) {
    console.error(error);
    if (session.photoData.has(photo.id)) showMessage(`写真を回せませんでした。もう一度試してください。\n${error.message}`, 'error');
  } finally {
    rotatingIds.delete(photo.id);
    changeRotatingCount(-1);
  }
}

// ============================================================
// 改行キーで次の写真の同じ欄へ
// ============================================================
/** 上から下へ打ち続けられるようにする。空欄の枠は飛ばす。inputOf(次の写真) は行き先の欄を返す。 */
export function moveToNextOnEnter(input, photo, inputOf) {
  input.enterKeyHint = 'next';
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.isComposing || event.keyCode === 229) return; // 日本語入力の確定で、次の写真へ飛ばないため
    event.preventDefault();
    const next = photoBelow(session.draft.photos, photo);
    const nextInput = next && inputOf(next);
    if (!nextInput) {
      input.blur(); // 最後の写真。欄を離れて入力を確定させる
      return;
    }
    nextInput.focus({ preventScroll: true });
    nextInput.select();
    nextInput.closest('.photo-card').scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
}
