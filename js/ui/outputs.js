// できたファイル(Excel・PDF)の表示と、共有・ダウンロード。

import { isHomeScreenApp, shareFile } from '../share.js';
import { element, formatBytes } from './dom.js';

const slots = { excel: null, pdf: null }; // { file, isSample, url, warnings, seconds }

export function setOutput(container, kind, output) {
  forget(kind);
  slots[kind] = { ...output, url: URL.createObjectURL(output.file) };
  render(container);
}

/** 入力が変わったら、古い内容のファイルを渡してしまわないように消す。消したら true。 */
export function discardReportOutputs(container) {
  const stale = Object.keys(slots).filter((kind) => slots[kind] && !slots[kind].isSample);
  stale.forEach(forget);
  if (stale.length > 0) render(container);
  return stale.length > 0;
}

/** 見本も含めて全部消す(新規作成のとき)。 */
export function discardAllOutputs(container) {
  Object.keys(slots).forEach(forget);
  render(container);
}

function forget(kind) {
  if (slots[kind]) URL.revokeObjectURL(slots[kind].url);
  slots[kind] = null;
}

function render(container) {
  container.replaceChildren(...Object.values(slots).filter(Boolean).map(renderOutput));
}

function renderOutput({ file, isSample, url, warnings, seconds }) {
  const message = element('p', { className: 'notice', hidden: true, role: 'status' });
  const shareButton = element('button', { type: 'button', className: 'primary', textContent: '共有する' });
  shareButton.addEventListener('click', async () => {
    shareButton.disabled = true; // 2度押しで共有シートが重ならないように
    const result = await shareFile(file);
    shareButton.disabled = false;
    message.className = `notice ${{ done: 'success', canceled: '', failed: 'error' }[result.kind]}`;
    message.textContent = result.message;
    message.hidden = false;
  });
  const card = element('article', { className: 'card output' },
    element('h3', { textContent: `できました${isSample ? '(見本)' : ''}: ${file.name}` }),
    element('p', { textContent: `大きさ ${formatBytes(file.size)} / かかった時間 ${seconds.toFixed(1)}秒` }),
    ...warnings.map((warning) => element('p', { className: 'notice warning', textContent: warning })),
    shareButton);
  // ホーム画面のアプリではダウンロードの不具合報告が多いので、パソコンで試すときだけ出す
  if (!isHomeScreenApp()) {
    card.append(element('a', { href: url, download: file.name, className: 'download', textContent: 'パソコンに保存(確認用)' }));
  }
  card.append(message);
  return card;
}
