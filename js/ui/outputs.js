// 今の入力から作ったファイル(Excel・PDF): できあがりの小窓と、「仕上がり」に残す一覧。どちらからも保存できる。
// PDF は、小窓の代わりに全画面のプレビュー(preview.js)を開く。作った物の控えは saved-outputs.js が残す。

import { isHomeScreenApp } from '../share.js';
import { byId, element, formatBytes } from './dom.js';
import { showMessage } from './messages.js';
import { rememberPlace } from './place.js';
import { openPreview } from './preview.js';
import { buildSaveButton } from './save-button.js';
import { addSavedOutput, isKept, markHandedOver } from './saved-outputs.js';

const COPY_FAILED = '控えには残せませんでした。先に保存してください。';

// 1件 = { kind, file, isSample, pagesText, warnings, seconds, previewPages, url,
//         copying: 控えに入れ終わるのを待つ物, copyId: 控えの番号(入らなければ null), copyFailed, copyNotes: 失敗を知らせる欄 }
const slots = { excel: null, pdf: null };
let startNextReport = () => {};

/**
 * できたファイルを一覧に入れ、小窓かプレビューで見せる。
 * bytesToKeep を渡すと控えにも入れる。大きいと時間がかかるので、終わりを待たずに見せる。
 */
export function setOutput(kind, output, bytesToKeep = null) {
  const goBack = rememberPlace(); // このあと「仕上がり」の枠が増えて、下の写真がずれるので、その前に覚える
  forget(kind);
  const slot = {
    ...output, kind, url: URL.createObjectURL(output.file), copying: null, copyId: null, copyFailed: false, copyNotes: [],
  };
  slots[kind] = slot;
  render();
  if (kind === 'pdf') showPreview(slot, goBack);
  else openDoneDialog(slot);
  if (bytesToKeep) slot.copying = keepCopy(slot, bytesToKeep);
}

/**
 * 入力が変わったら、古い内容のファイルを渡してしまわないように片付ける。
 * 片付けた物が無ければ null、あれば { allKept: 全部が控えに残っているか }。
 */
export function discardReportOutputs() {
  const stale = Object.keys(slots).filter((kind) => slots[kind] && !slots[kind].isSample);
  if (stale.length === 0) return null;
  const allKept = stale.every((kind) => isKept(slots[kind].copyId));
  stale.forEach(forget);
  render();
  return { allKept };
}

/** 見本も含めて全部片付ける(新規作成のとき)。控えは残す。 */
export function discardAllOutputs() {
  Object.keys(slots).forEach(forget);
  render();
}

function forget(kind) {
  if (slots[kind]) URL.revokeObjectURL(slots[kind].url);
  slots[kind] = null;
}

// ============================================================
// 控え
// ============================================================
/** ファイルはもうできているので、控えに入らなくても止めない。先に保存するように知らせる。 */
async function keepCopy(slot, bytes) {
  try {
    slot.copyId = await addSavedOutput({
      kind: slot.kind, fileName: slot.file.name, pagesText: slot.pagesText, bytes, previewPages: slot.previewPages,
    });
  } catch (error) {
    console.error(error);
    slot.copyFailed = true;
    slot.copyNotes.forEach((note) => { note.hidden = false; });
    // 待つあいだに片付けていたら、知らせる欄がもう見えない
    if (slots[slot.kind] !== slot) showMessage(`「${slot.file.name}」の控えは残せませんでした。`, 'warning');
  }
}

function buildCopyNote(slot) {
  const note = element('p', { className: 'notice error copy-note', role: 'alert', textContent: COPY_FAILED, hidden: !slot.copyFailed });
  slot.copyNotes.push(note);
  return note;
}

/** 保存の画面へ渡せたことを、控えの一覧にも記す。 */
async function rememberHandedOver(slot) {
  await slot.copying; // 控えに入れている途中で先に保存されても、印を付け落とさないように
  if (slot.copyId !== null) await markHandedOver(slot.copyId);
}

// ============================================================
// できあがりの小窓(Excel)とプレビュー(PDF)
// ============================================================
/** onStartNext は「続けて別の報告書を作る」を押したとき。 */
export function connectDoneDialog(onStartNext) {
  startNextReport = onStartNext;
  const dialog = byId('done-dialog');
  dialog.addEventListener('close', () => byId('done-body').replaceChildren()); // ファイルの中身を、小窓が持ち続けないように
  byId('start-next').addEventListener('click', () => {
    dialog.close();
    startNextReport();
  });
}

function openDoneDialog(slot) {
  byId('done-title').textContent = slot.isSample ? '見本を作りました' : '報告書を作りました';
  byId('done-file-name').textContent = slot.file.name;
  byId('done-pages').textContent = slot.pagesText;
  byId('start-next').hidden = slot.isSample;
  const { saveButton, nodes } = saveParts(slot);
  byId('done-body').replaceChildren(...nodes);
  byId('done-dialog').showModal();
  saveButton.focus(); // 次にすることを選んでおく
}

function showPreview(slot, goBack = rememberPlace()) {
  openPreview({
    goBack,
    file: slot.file,
    previewPages: slot.previewPages,
    pagesText: slot.pagesText,
    warnings: slot.warnings,
    notes: [buildCopyNote(slot)],
    closeLabel: slot.isSample ? '閉じる' : '直す',
    onHandedOver: () => rememberHandedOver(slot),
    onStartNext: slot.isSample ? null : () => startNextReport(),
  });
}

// ============================================================
// 「仕上がり」の一覧
// ============================================================
function render() {
  byId('outputs').replaceChildren(...Object.values(slots).filter(Boolean).map((slot) => {
    const { nodes } = saveParts(slot);
    if (slot.previewPages.length > 0) { // 「直す」で閉じたあとも、直す所を見直せるように
      const again = element('button', { type: 'button', className: 'button outline preview-again', textContent: 'プレビュー' });
      again.addEventListener('click', () => showPreview(slot));
      nodes.push(again);
    }
    return element('article', { className: 'output' },
      element('h3', { textContent: `できました${slot.isSample ? '(見本)' : ''}: ${slot.file.name}` }),
      element('p', { className: 'note', textContent: `大きさ ${formatBytes(slot.file.size)} / かかった時間 ${slot.seconds.toFixed(1)}秒` }),
      ...nodes);
  }));
}

/** 注意・「保存する」・保存の結果。小窓と一覧で同じものを使う。 */
function saveParts(slot) {
  const { button: saveButton, message } = buildSaveButton({ readyFile: () => slot.file, onHandedOver: () => rememberHandedOver(slot) });
  const nodes = [buildCopyNote(slot), saveButton, message];
  if (slot.warnings.length > 0) nodes.unshift(element('div', { className: 'warning-box', textContent: slot.warnings.join('\n') }));
  // ホーム画面のアプリではダウンロードの不具合報告が多いので、パソコンで試すときだけ出す
  if (!isHomeScreenApp()) {
    nodes.push(element('a', { href: slot.url, download: slot.file.name, className: 'button outline download', textContent: 'パソコンに保存(確認用)' }));
  }
  return { saveButton, nodes };
}
