// 前に使った宛先・作業区分を、小窓から選んで入れる。履歴は入力を楽にするおまけなので、失敗しても作業は止めない。

import { categoryCandidates } from '../photos/order.js';
import { session } from '../session.js';
import { loadHistory, saveHistory } from '../store/db.js';
import { blankHistory, rememberUsed } from '../store/history.js';
import { byId, element } from './dom.js';

let history = blankHistory();
let loading = Promise.resolve();

/** 保管庫から読む(開いたときに1回だけ)。終わるのを待たずに使い始めてよい。 */
export function startHistory() {
  byId('history-cancel').addEventListener('click', () => byId('history-dialog').close());
  if (session.storageMode !== 'ready') return; // 保存しないで使うときは、保管庫に触らない
  loading = loadHistory().then((saved) => { history = saved; })
    .catch((error) => console.warn('宛先・作業区分の履歴を読めませんでした', error));
}

/** 報告書ができたときだけ呼ぶ(打ち間違えた途中の宛先まで候補に残さないため)。 */
export async function rememberReport({ recipientLines, photos }) {
  await loading; // 読み終わる前に書くと、前の履歴を消してしまう
  const categories = photos.filter((photo) => !photo.blank).map((photo) => photo.category);
  history = rememberUsed(history, { recipientLines, categories });
  if (session.storageMode !== 'ready') return;
  try {
    await saveHistory(history);
  } catch (error) {
    console.warn('宛先・作業区分の履歴を保存できませんでした(報告書はできています)', error);
  }
}

/** 選んだら [1行目, 2行目]、やめたら null */
export const chooseRecipient = () => choose('宛先の履歴', history.recipients,
  ([first, second]) => [element('strong', { textContent: first }), element('span', { textContent: second })]);

/** 選んだら作業区分の文字、やめたら null */
export const chooseCategory = () => choose('作業区分の履歴', categoryCandidates(session.draft.photos, history),
  (category) => [element('strong', { textContent: category })]);

function choose(title, items, contentOf) {
  const dialog = byId('history-dialog');
  if (dialog.open) return Promise.resolve(null);
  byId('history-title').textContent = title;
  return new Promise((resolve) => {
    let chosen = null;
    byId('history-choices').replaceChildren(...items.map((item) => {
      const button = element('button', { type: 'button', className: 'history-choice' }, ...contentOf(item));
      button.addEventListener('click', () => {
        chosen = item;
        dialog.close();
      });
      return button;
    }));
    if (items.length === 0) {
      byId('history-choices').append(element('p', { textContent: 'まだ履歴がありません。報告書を作ると、次からここで選べます。' }));
    }
    dialog.addEventListener('close', () => resolve(chosen), { once: true });
    dialog.showModal();
  });
}
