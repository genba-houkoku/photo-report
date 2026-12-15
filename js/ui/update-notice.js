// 「新しい版があります」の帯と「今すぐ更新」ボタン。

import { UPDATE_TIMEOUT_MS } from '../config.js';
import { startOfflineSupport } from '../update.js';
import { byId, showNotice } from './dom.js';

/** isUnsaved() = 「保存しないで使う」を選んでいるか / saveBeforeUpdate() = 保存する。切り替えてよければ true */
export function connectUpdate({ isUnsaved, saveBeforeUpdate }) {
  return startOfflineSupport((applyUpdate, cancelReload) => {
    byId('update').hidden = false;
    byId('apply-update').onclick = async () => {
      if (isUnsaved() && !window.confirm('今の入力は保存していないので、更新すると消えます。更新しますか?')) return;
      // 読み込み直すと入力途中の文字が消えるので、保存できたときだけ切り替える。
      // 保存を待つあいだに書き足した文字も消えるため、切り替わるまで入力を止める
      const workspace = byId('workspace');
      const wasLocked = workspace.inert;
      workspace.inert = true;
      if (!await saveBeforeUpdate()) {
        workspace.inert = wasLocked;
        return;
      }
      applyUpdate();
      setTimeout(() => {
        cancelReload(); // 入力を再開したあとに、遅れて切り替わって文字が消えないように
        workspace.inert = wasLocked;
        showNotice(byId('save-error'), '更新できませんでした。アプリを閉じて、開き直してください。');
      }, UPDATE_TIMEOUT_MS);
    };
  });
}
