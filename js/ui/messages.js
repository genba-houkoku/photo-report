// お知らせ・注意・誤りの表示と、「はい/やめる」の確認の小窓。
// 上の帯のすぐ下に1つずつ出す(画面を消さないのは、入力した内容が消えたと思わせないため)。

import { byId, element } from './dom.js';

const INFO_VISIBLE_MS = 6000;

let infoTimer = null;

/** 「一覧で並べ替え」の小窓が開いているあいだは、小窓の中に出す(裏に出しても、小窓に隠れて見えないため)。 */
const areaOf = (name) => byId(byId('sort-dialog').open ? `sort-${name}` : name);
const allAreas = (name) => [byId(name), byId(`sort-${name}`)];

/**
 * kind: 'error'(誤り)・'warning'(注意)= × を押すまで残る / 'info'(お知らせ)= 自然に消える / 'progress'(途中のようす)= 次の知らせまで出す。
 * お知らせと途中のようすは、読み終えていない誤りや注意を消さない。
 */
export function showMessage(text, kind = 'info') {
  const stays = kind === 'error' || kind === 'warning';
  if (stays) clearMessages();
  else clearPassing();
  const close = element('button', { type: 'button', className: 'message-close', textContent: '×' });
  close.setAttribute('aria-label', 'お知らせを閉じる');
  const box = element('div', { className: `message ${kind}`, role: kind === 'error' ? 'alert' : 'status' },
    element('div', { className: 'message-text', textContent: text }), kind === 'progress' ? '' : close);
  close.addEventListener('click', () => box.remove());
  areaOf(stays ? 'message-area' : 'passing-area').append(box);
  if (kind === 'info') infoTimer = setTimeout(() => box.remove(), INFO_VISIBLE_MS);
}

export function clearMessages() {
  allAreas('message-area').forEach((area) => area.replaceChildren());
  clearPassing();
}

function clearPassing() {
  clearTimeout(infoTimer);
  allAreas('passing-area').forEach((area) => area.replaceChildren());
}

/** 途中のようすだけを消す(作業が終わったのに「作っています」が残らないように)。 */
export function clearProgress() {
  allAreas('passing-area').forEach((area) => area.querySelectorAll('.progress').forEach((box) => box.remove()));
}

/** 「一覧で並べ替え」を閉じたとき、まだ読み終えていないかもしれないお知らせを、元の場所へ移す。 */
export function bringMessagesBack() {
  for (const name of ['message-area', 'passing-area']) byId(name).append(...byId(`sort-${name}`).childNodes);
}

// ============================================================
// 確認の小窓
// ============================================================
/** はい = true / やめる・閉じた = false */
export function askConfirm(text, okLabel = 'はい') {
  const dialog = byId('confirm-dialog');
  if (dialog.open) return Promise.resolve(false); // 前の確認に答える前に重ねない
  byId('confirm-message').textContent = text;
  byId('confirm-ok').textContent = okLabel;
  return new Promise((resolve) => {
    let answer = false;
    byId('confirm-ok').onclick = () => {
      answer = true;
      dialog.close();
    };
    byId('confirm-cancel').onclick = () => dialog.close();
    // Esc で閉じたときもここに来るので、「やめる」になる
    dialog.addEventListener('close', () => resolve(answer), { once: true });
    dialog.showModal();
    byId('confirm-cancel').focus(); // うっかり改行キーで実行されないよう、はじめは「やめる」を選んでおく
  });
}

/** 確認のほかの小窓の「×」をつなぐ(開いたときに1回だけ)。閉じる前に確かめたい小窓は、Esc と同じ cancel を止める。 */
export function connectDialogs() {
  document.querySelectorAll('dialog').forEach((dialog) => {
    dialog.querySelector('.dialog-close')?.addEventListener('click', () => {
      if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
    });
  });
}
