// 「保存する」ボタン。できあがりの小窓・「仕上がり」・プレビュー・控えの一覧で、同じものを使う。

import { SHARE_READY_LIMIT_MS } from '../config.js';
import { shareFile } from '../share.js';
import { element } from './dom.js';

const RESULT_CLASSES = { done: 'success', canceled: '', retry: 'warning', failed: 'error' };

/**
 * ボタンと、結果を出す欄を作る。
 *   readyFile()    … すぐ渡せるファイル。まだ手元に無ければ null
 *   loadFile()     … readyFile() が null のとき、保管庫などから読む。読んだ物は、次の readyFile() で返せるようにしておくこと。
 *                    null を返したら何もしない(理由は呼ばれた側が知らせてある)
 *   onHandedOver() … 共有シートへ渡せたとき
 */
export function buildSaveButton({ readyFile, loadFile = null, onHandedOver = () => {} }) {
  const message = element('p', { className: 'notice', hidden: true, role: 'status' });
  const button = element('button', { type: 'button', className: 'button primary share-button', textContent: '保存する' });
  button.addEventListener('click', async () => {
    button.disabled = true; // 2度押しで共有シートが重ならないように
    message.hidden = true;  // 前の結果が残っていると、今回の結果と取り違えるため
    const file = readyFile();
    // ここまで await をはさんでいないので、押した直後のうちに共有シートを開ける
    const result = file ? await shareFile(file) : await loadThenShare(loadFile);
    button.disabled = false;
    if (!result) return;
    message.className = `notice ${RESULT_CLASSES[result.kind]}`;
    message.textContent = result.message;
    message.hidden = false;
    if (result.kind === 'done') onHandedOver();
    message.scrollIntoView({ block: 'nearest' });
  });
  return { button, message };
}

/** 読み込みに手間取ったら、開けない見込みの共有シートは試さず、もう一度押してもらう(2回目は手元にあるのですぐ開く)。 */
async function loadThenShare(loadFile) {
  const startedAt = performance.now();
  let file;
  try {
    file = await loadFile();
  } catch (error) {
    console.error(error);
    return { kind: 'failed', message: `ファイルを読み出せませんでした。${error.message}` };
  }
  if (!file) return null;
  const isLate = performance.now() - startedAt > SHARE_READY_LIMIT_MS || navigator.userActivation?.isActive === false;
  return isLate
    ? { kind: 'retry', message: '用意ができました。もう一度「保存する」を押してください。' }
    : shareFile(file);
}
