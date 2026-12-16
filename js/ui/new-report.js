// 新規作成: 今の入力を全部消して、空の報告書から始める。

import { realPhotos } from '../photos/order.js';
import { draftChanged, replaceDraft, saveNow, session } from '../session.js';
import { nextDraft } from '../store/draft.js';
import { runBusy } from './busy.js';
import { clearCheckResults } from './check-results.js';
import { fillForm, hasOwnInput, setTodayIfUntouched } from './cover-form.js';
import { byId, showNotice } from './dom.js';
import { askConfirm, clearMessages, showMessage } from './messages.js';
import { connectDoneDialog, discardAllOutputs } from './outputs.js';
import { startNewList } from './photo-list.js';
import { refreshSummary } from './summary.js';

export function connectNewReport() {
  const start = () => runBusy(startNewReport, '', 'new');
  byId('new-report').addEventListener('click', start);
  connectDoneDialog(start); // 「続けて別の報告書を作る」も、保存し忘れに気づけるように同じ確認を通す
}

/** 保管庫を空にできたときだけ、画面も空にする。 */
async function startNewReport() {
  const { draft } = session;
  if (!hasOwnInput(draft)) {
    // 消える入力は無いので確認は出さない。日付・受水槽のスイッチ・調べた結果や見本のファイルだけを片付ける
    draft.reportDate = '';
    draft.dateMode = 'report';
    draft.jusuiso.enabled = false;
    draft.jusuiso.values.実施日 = '';
    clearLeftovers();
    showBlankReport();
    draftChanged();
    showMessage('入力は空です。このまま始められます。');
    return;
  }
  const photoCount = realPhotos(draft.photos).length;
  const blankCount = draft.photos.length - photoCount;
  if (!await askConfirm(`今の入力（宛先・工事名・日付・受水槽清掃の報告書と、写真${photoCount}枚の説明${blankCount > 0 ? `・空欄${blankCount}` : ''}）`
    + 'を消して、新しく作りますか？\n\n'
    + '消すと元に戻せません。ExcelやPDFがまだなら「やめる」を押して、先に作って保存してください。\n'
    + '撮影した元の写真は消えません。', '新しく作る')) return;

  try {
    await replaceDraft(nextDraft(draft));
  } catch (error) {
    console.error(error);
    showMessage(`新規作成できませんでした。今の入力はそのまま残っています(${error.message})。`, 'error');
    await saveNow(); // 止めた自動保存の分をやり直す
    return;
  }
  clearLeftovers();
  showBlankReport();
  // 広い画面では左右の列が別々に流れるので、ページと両方の列を先頭へ戻す
  for (const box of [window, document.querySelector('.side'), byId('main-column')]) box.scrollTo({ top: 0 });
  showMessage('新しい報告書です。写真を選ぶか、表紙から入力してください。');
}

/** 今日の日付を入れて、入力欄・写真の一覧・仕上がりを今の下書きに合わせる。 */
function showBlankReport() {
  setTodayIfUntouched();
  fillForm();
  startNewList();
  refreshSummary();
}

/** 入力のほかに画面に残るもの(できたファイル・写真を調べた結果・お知らせ)を消す。「前に作った報告書」の控えは残す。 */
function clearLeftovers() {
  discardAllOutputs();
  clearCheckResults(byId('check-results'));
  byId('copy-results').disabled = true;
  clearMessages();
  for (const id of ['copy-message', 'company-message']) showNotice(byId(id), '');
}
