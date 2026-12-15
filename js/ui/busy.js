// 「今は何をしている最中か」を1か所で持つ。取り込み・作成・新規作成・会社の設定・更新のどれからも使う。
// どの部品を止めるかは controls.js が決める(ボタンごとに止めたり戻したりすると、戻し忘れや食い違いが起きるため)。

import { byId, showNotice } from './dom.js';
import { clearProgress, showMessage } from './messages.js';

// kind: 'start'(始まるまで)・'import'(取り込み)・'make'(作成)・'new'(新規作成)・'other'・''(何もしていない)
const work = { kind: 'start', isUpdating: false, rotatingCount: 0 };
const listeners = [];

export const workState = () => ({ ...work });
/** 並びや入力を変える操作を受け付けてよいか。 */
export const isWorking = () => work.kind !== '' || work.isUpdating;

export function onWorkChanged(listener) {
  listeners.push(listener);
}

function change(next) {
  Object.assign(work, next);
  listeners.forEach((listener) => listener());
}

export const finishStart = () => change({ kind: '' });
/** 更新の切り替えを待つあいだ止める(待つあいだに書いた文字が、読み込み直しで消えないように)。 */
export const setUpdating = (isUpdating) => change({ isUpdating });
export const changeRotatingCount = (difference) => change({ rotatingCount: work.rotatingCount + difference });

/**
 * 重い処理を1つだけ動かす。失敗は必ず画面に出す。
 * messageId があれば、その欄に出す(会社の設定のように、押した所のそばに出したいとき)。
 */
export async function runBusy(task, messageId = '', kind = 'other') {
  if (isWorking()) {
    showMessage('今の作業が終わってから、もう一度押してください。');
    return;
  }
  // 打ちかけの欄を先に確定させる(iPad はボタンを押しても欄から離れないので、自動入力や打ち直しが残ることがある)
  document.activeElement?.blur();
  change({ kind });
  try {
    await task();
  } catch (error) {
    console.error(error);
    const text = `うまくいきませんでした。${error.message}`;
    if (messageId) showNotice(byId(messageId), text);
    else showMessage(text, 'error');
  } finally {
    clearProgress();
    change({ kind: '' });
  }
}
