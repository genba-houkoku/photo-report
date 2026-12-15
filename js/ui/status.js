// 「状態」欄: 版番号・ホーム画面から開いたか・電波・保存の保護・空き容量を表示する。

import { APP_VERSION } from '../config.js';
import { isHomeScreenApp } from '../share.js';
import { offlineStatus } from '../update.js';
import { element, formatBytes } from './dom.js';

/** 保管庫を「消さないで」と iPad に頼む。断られても使えるので、結果だけを返す。 */
async function askPersistence() {
  if (!navigator.storage?.persist) return 'この端末では頼めません';
  try {
    const isProtected = (await navigator.storage.persisted()) || (await navigator.storage.persist());
    return isProtected ? 'あり(iPadが勝手に消しません)' : 'なし(容量不足のとき消えることがあります)';
  } catch (error) {
    return `確かめられませんでした(${error.message})`;
  }
}

async function storageEstimate() {
  if (!navigator.storage?.estimate) return 'この端末では調べられません';
  try {
    const { usage = 0, quota = 0 } = await navigator.storage.estimate();
    return `${formatBytes(usage)} 使用 / 上限 約${formatBytes(quota)}`;
  } catch (error) {
    return `確かめられませんでした(${error.message})`;
  }
}

export async function renderStatus(container) {
  const [offline, persistence, estimate] = await Promise.all([offlineStatus(), askPersistence(), storageEstimate()]);
  const rows = [
    ['アプリの版', APP_VERSION],
    ['保管した部品の版', offline.version],
    ['電波なしで開く準備', offline.text],
    ['開き方', isHomeScreenApp() ? 'ホーム画面のアイコン' : 'ブラウザのタブ'],
    // 電波があっても届かないことはあるので、端末が言うとおりの目安として出す
    ['電波', navigator.onLine ? 'つながっている(端末の判定)' : 'つながっていない'],
    ['保存の保護', persistence],
    ['保存の量', estimate],
    ['共有シート', navigator.canShare ? '使える見込み' : '使えません'],
    ['端末', navigator.userAgent],
  ];
  container.replaceChildren(...rows.flatMap(([name, value]) => [
    element('dt', { textContent: name }), element('dd', { textContent: value }),
  ]));
}
