// 「前に作った報告書」: 作ったファイルの控えの一覧。保存の押し忘れや、保存先で見つからないときの備え。
// 何件まで残すか・保管庫への出し入れは store/ が受け持つ。新規作成をしても控えは消さない。

import { onCopiesDropped } from '../session.js';
import { deleteOutput, listOutputs, loadOutput, markOutputSaved, saveOutput } from '../store/outputs-db.js';
import { runBusy } from './busy.js';
import { byId, element, formatBytes } from './dom.js';
import { askConfirm, showMessage } from './messages.js';
import { openPreview } from './preview.js';
import { buildSaveButton } from './save-button.js';

const KINDS = {
  excel: { label: 'Excel', type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
  pdf: { label: 'PDF', type: 'application/pdf' },
};

let list = [];
let lastRefresh = 0;      // 一覧を読むたびに増える番号(遅れて届いた古い一覧で、新しい一覧を上書きしないため)
let prepared = null;      // 保存のために読み込んだ1件 { id, file }。大きいので1件だけ持ち、渡せたら手放す
const items = new Map();  // 控えの番号 → { node, refresh }

/** 一覧を読み始める。終わるのを待たずに、ほかの作業を始めてよい。 */
export function connectSavedOutputs() {
  // 開くたびに読み直す(別のタブで増減していても、読み出しに失敗したあとでも、開き直せば新しくなるように)
  byId('saved-outputs').addEventListener('toggle', () => { if (byId('saved-outputs').open) refresh(); });
  onCopiesDropped((count) => {
    refresh();
    showMessage(`iPadの空き容量が足りないので、保存の画面へ渡し済みの控えを古い順に${count}件消しました。`, 'warning');
  });
  refresh();
}

/** 控えに入れて、その番号を返す。入れられなければエラーを投げる。 */
export async function addSavedOutput(output) {
  const { id } = await saveOutput(output);
  await refresh();
  return id;
}

/** 控えがまだ残っているか。 */
export const isKept = (id) => list.some((entry) => entry.id === id);

/** 保存の画面へ渡したことを一覧に記す。 */
export async function markHandedOver(id) {
  try {
    await markOutputSaved(id);
  } catch (error) {
    // ファイルはもう渡せているので、作業は止めない。一覧には「まだ保存していません」と残り、もう一度保存できる
    console.error(error);
  }
  await refresh();
}

/** 保管庫から一覧を読み直して映す。失敗は一覧の所に出す。 */
async function refresh() {
  lastRefresh += 1;
  const current = lastRefresh;
  try {
    const latest = await listOutputs();
    if (current !== lastRefresh) return;
    list = latest;
    showProblem('');
  } catch (error) {
    console.error(error);
    if (current !== lastRefresh) return;
    showProblem(`前に作った報告書を読み出せませんでした。${error.message}`);
  }
  render();
}

function showProblem(text) {
  byId('saved-outputs-error').textContent = text;
  byId('saved-outputs-error').hidden = !text;
}

// ============================================================
// 一覧
// ============================================================
function render() {
  const ids = new Set(list.map((entry) => entry.id));
  for (const id of items.keys()) if (!ids.has(id)) items.delete(id);
  if (prepared && !ids.has(prepared.id)) prepared = null;
  for (const entry of list) {
    if (!items.has(entry.id)) items.set(entry.id, buildItem(entry.id));
    items.get(entry.id).refresh(entry);
  }
  // 同じ部品を使い回す(作り直すと、出したばかりの保存の結果が消えるため)。並びが同じなら置き直しもしない
  const nodes = list.map((entry) => items.get(entry.id).node);
  const box = byId('saved-outputs-list');
  if (nodes.length !== box.children.length || nodes.some((node, index) => node !== box.children[index])) box.replaceChildren(...nodes);

  const unsavedCount = list.filter((entry) => !entry.savedAt).length;
  byId('saved-outputs-count').textContent = list.length > 0 ? `（${list.length}件）` : '';
  byId('saved-outputs-unsaved').textContent = `未保存 ${unsavedCount}件`; // 畳んだままでも、保存し忘れに気づけるように
  byId('saved-outputs-unsaved').hidden = unsavedCount === 0;
  byId('saved-outputs').hidden = list.length === 0 && byId('saved-outputs-error').hidden;
}

function buildItem(id) {
  let entry = null; // 一覧を読み直すたびに入れ替わる
  const title = element('h3');
  const about = element('p', { className: 'note' });
  const state = element('p', { className: 'saved-state' });
  const { button: saveButton, message } = buildSaveButton({
    readyFile: () => (prepared?.id === id ? prepared.file : null),
    loadFile: async () => {
      const loaded = await loadForUse(id);
      if (loaded) prepared = { id, file: loaded.file }; // もう一度押してもらうことになっても、次はすぐ渡せるように
      return loaded?.file ?? null;
    },
    onHandedOver: () => {
      prepared = null;
      markHandedOver(id);
    },
  });
  const previewButton = element('button', { type: 'button', className: 'button outline', textContent: 'プレビュー' });
  previewButton.addEventListener('click', () => openSavedPreview(id, previewButton));
  const deleteButton = element('button', { type: 'button', className: 'button danger', textContent: '消す' });
  deleteButton.addEventListener('click', () => askDelete(entry));
  const node = element('article', { className: 'saved-output' }, title, about, state,
    element('div', { className: 'saved-buttons' }, previewButton, saveButton), message,
    element('div', { className: 'saved-delete' }, deleteButton));
  return {
    node,
    refresh: (latest) => {
      entry = latest;
      const { label } = KINDS[entry.kind];
      title.replaceChildren(element('span', { className: `saved-kind ${entry.kind}`, textContent: label }), ` ${entry.fileName}`);
      about.textContent = `${dateTimeText(entry.createdAt)}に作成・${formatBytes(entry.size)}\n${entry.pagesText}`;
      state.textContent = entry.savedAt ? `保存の画面へ渡しました（${dateTimeText(entry.savedAt)}）` : 'まだ保存していません';
      state.classList.toggle('done', Boolean(entry.savedAt));
      previewButton.hidden = entry.pageCount === 0; // Excel と、絵を作れなかった PDF には出さない
      deleteButton.setAttribute('aria-label', `${entry.fileName}の控えを消す`);
    },
  };
}

const dateTimeText = (time) => new Date(time).toLocaleString('ja-JP', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });

// ============================================================
// 控えを使う
// ============================================================
/**
 * 控えの中身を読み、{ file, saved } を返す。読み出しの失敗はエラーを投げる。
 * ほかの作業中か、控えがもう無ければ null(理由はここと runBusy が知らせる)。
 */
async function loadForUse(id) {
  let saved;
  let failure = null;
  await runBusy(async () => { // 読むあいだに、別の作成や取り込みが始まらないように
    showMessage('前に作ったファイルを読み込んでいます…', 'progress');
    try {
      saved = await loadOutput(id);
    } catch (error) {
      failure = error; // 押した所のそばに出したいので、runBusy には出させない
    }
  });
  if (failure) throw failure;
  if (saved === undefined) return null;
  if (saved === null) { // 別のタブで消えていた
    refresh();
    showMessage('この控えは、もうありません。', 'error'); // 一覧からも消えるので、そばの欄には出せない
    return null;
  }
  return { file: new File([saved.bytes], saved.fileName, { type: KINDS[saved.kind].type }), saved };
}

async function openSavedPreview(id, button) {
  let loaded;
  try {
    loaded = await loadForUse(id);
  } catch (error) {
    console.error(error);
    showMessage(`プレビューを開けませんでした。${error.message}`, 'error');
    return;
  }
  if (!loaded) return;
  button.focus({ preventScroll: true }); // 閉じたとき、押した所へ戻るように
  openPreview({
    file: loaded.file,
    previewPages: loaded.saved.previewPages,
    pagesText: loaded.saved.pagesText,
    closeLabel: '閉じる',
    onHandedOver: () => markHandedOver(id),
  });
}

async function askDelete({ id, fileName, savedAt }) {
  const question = `「${fileName}」の控えを消しますか？\n\n消すと元に戻せません。`
    + (savedAt ? '保存先に入れたファイルは消えません。' : 'このファイルは、まだ保存していません。');
  if (!await askConfirm(question, '消す')) return;
  try {
    await deleteOutput(id);
  } catch (error) {
    console.error(error);
    showMessage(`控えを消せませんでした。${error.message}`, 'error');
    return;
  }
  await refresh();
  showMessage('控えを消しました。');
}
