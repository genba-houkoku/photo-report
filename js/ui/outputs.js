// できたファイル(Excel・PDF): できあがりの小窓と、「仕上がり」に残す一覧。どちらからも共有できる。

import { isHomeScreenApp, shareFile } from '../share.js';
import { byId, element, formatBytes } from './dom.js';

const slots = { excel: null, pdf: null }; // { file, isSample, pagesText, url, warnings, seconds }

/** できたファイルを一覧に入れ、小窓で知らせる。 */
export function setOutput(kind, output) {
  forget(kind);
  slots[kind] = { ...output, url: URL.createObjectURL(output.file) };
  render();
  openDoneDialog(slots[kind]);
}

/** 入力が変わったら、古い内容のファイルを渡してしまわないように消す。消したら true。 */
export function discardReportOutputs() {
  const stale = Object.keys(slots).filter((kind) => slots[kind] && !slots[kind].isSample);
  stale.forEach(forget);
  if (stale.length > 0) render();
  return stale.length > 0;
}

/** 見本も含めて全部消す(新規作成のとき)。 */
export function discardAllOutputs() {
  Object.keys(slots).forEach(forget);
  render();
}

function forget(kind) {
  if (slots[kind]) URL.revokeObjectURL(slots[kind].url);
  slots[kind] = null;
}

// ============================================================
// できあがりの小窓
// ============================================================
/** onStartNext は「続けて別の報告書を作る」を押したとき。 */
export function connectDoneDialog(onStartNext) {
  const dialog = byId('done-dialog');
  dialog.addEventListener('close', () => byId('done-body').replaceChildren()); // ファイルの中身を、小窓が持ち続けないように
  byId('start-next').addEventListener('click', () => {
    dialog.close();
    onStartNext();
  });
}

function openDoneDialog(output) {
  byId('done-title').textContent = output.isSample ? '見本を作りました' : '報告書を作りました';
  byId('done-file-name').textContent = output.file.name;
  byId('done-pages').textContent = output.pagesText;
  byId('start-next').hidden = output.isSample;
  const { shareButton, nodes } = shareParts(output);
  byId('done-body').replaceChildren(...nodes);
  byId('done-dialog').showModal();
  shareButton.focus(); // 次にすることを選んでおく
}

// ============================================================
// 「仕上がり」の一覧
// ============================================================
function render() {
  byId('outputs').replaceChildren(...Object.values(slots).filter(Boolean).map((output) => element('article', { className: 'output' },
    element('h3', { textContent: `できました${output.isSample ? '(見本)' : ''}: ${output.file.name}` }),
    element('p', { className: 'note', textContent: `大きさ ${formatBytes(output.file.size)} / かかった時間 ${output.seconds.toFixed(1)}秒` }),
    ...shareParts(output).nodes)));
}

/** 注意・「共有する」・共有の結果。小窓と一覧で同じものを使う。 */
function shareParts({ file, url, warnings }) {
  const message = element('p', { className: 'notice', hidden: true, role: 'status' });
  const shareButton = element('button', { type: 'button', className: 'button primary share-button', textContent: '共有する' });
  shareButton.addEventListener('click', async () => {
    shareButton.disabled = true; // 2度押しで共有シートが重ならないように
    const result = await shareFile(file);
    shareButton.disabled = false;
    message.className = `notice ${{ done: 'success', canceled: '', failed: 'error' }[result.kind]}`;
    message.textContent = result.message;
    message.hidden = false;
  });
  const nodes = [shareButton, message];
  if (warnings.length > 0) nodes.unshift(element('div', { className: 'warning-box', textContent: warnings.join('\n') }));
  // ホーム画面のアプリではダウンロードの不具合報告が多いので、パソコンで試すときだけ出す
  if (!isHomeScreenApp()) {
    nodes.push(element('a', { href: url, download: file.name, className: 'button outline download', textContent: 'パソコンに保存(確認用)' }));
  }
  return { shareButton, nodes };
}
