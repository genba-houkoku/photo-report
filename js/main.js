// 画面全体のつなぎ役。入力 → 自動保存 → Excel・PDF作り → 共有 の流れを受け持つ。

import { ACCEPT_CHOICES, APP_VERSION, RESTORE_TIMEOUT_MS, SAVE_DELAY_MS } from './config.js';
import { companyWarnings, prepareCompany } from './company.js';
import { buildExcel } from './excel/build.js';
import { jusuisoForReport } from './jusuiso/form-data.js';
import { connectJusuisoForm, showJusuisoForm } from './jusuiso/form.js';
import { jusuisoWarnings } from './jusuiso/pages.js';
import { buildPdf } from './pdf/build.js';
import { boardToCaption, reviewBoards } from './photos/board.js';
import { inspectPhoto } from './photos/metadata.js';
import { shrinkPhoto } from './photos/resize.js';
import { makeSampleCompany, makeSampleReport } from './photos/sample.js';
import { checkPrintScale, prepareReport } from './report.js';
import { isHomeScreenApp } from './share.js';
import { loadDraft, saveDraft, saveErrorMessage } from './store/db.js';
import { blankDraft, hasInput, nextDraft, readDraft } from './store/draft.js';
import { captionWarnings, coverContent, coverWarnings } from './text/caption.js';
import { makeOutputFilename } from './text/filename.js';
import { addCheckResult, clearCheckResults, copyCheckResults, hasCheckResults } from './ui/check-results.js';
import { connectCompanyForm, openCompanySettings, showCompanyForm, showCompanySummary } from './ui/company-form.js';
import { byId, element, letScreenUpdate, showNotice } from './ui/dom.js';
import { discardAllOutputs, discardReportOutputs, setOutput } from './ui/outputs.js';
import { renderPhotoCards } from './ui/photo-cards.js';
import { renderStatus } from './ui/status.js';
import { connectUpdate } from './ui/update-notice.js';

const MIME_TYPES = {
  excel: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
};
const ENTRANCES = {
  photoApp: { label: '写真アプリから', button: 'pick-photo-app', input: 'input-photo-app', select: 'accept-photo-app' },
  files: { label: 'ファイルから', button: 'pick-files', input: 'input-files', select: 'accept-files' },
};

let draft = blankDraft();
const photoData = new Map(); // 写真の id → { id, jpeg, width, height }
const unsavedPhotoIds = new Set(); // まだ保管庫に入っていない写真。失敗したら、次の保存でもう一度試す
const deletedPhotoIds = new Set(); // 画面では消したが、保管庫からまだ消せていない写真
let revision = 0;            // 入力が変わるたびに増える番号(作っている途中の変更に気づくため)
let saveTimer = null;
// 'loading' = 前回の入力を戻している / 'ready' = 保存できる / 'off' = 保存しないで使う
// 戻せていないうちに保存すると、前回の入力を空の内容で上書きしてしまうため、'ready' のときだけ保存する
let storageMode = 'loading';

// ============================================================
// 保存と読み戻し
// ============================================================
function draftChanged() {
  revision += 1;
  showNotice(byId('new-message'), ''); // 入力を始めたら「新しい報告書です」の案内は要らない
  if (discardReportOutputs(byId('outputs'))) {
    showNotice(byId('make-message'), '入力を変えたので、前に作ったファイルを消しました。もう一度作ってください。');
  }
  byId('save-state').textContent = '保存しています…';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, SAVE_DELAY_MS);
}

async function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  if (storageMode !== 'ready') {
    byId('save-state').textContent = '保存していません(閉じると、今の入力は消えます)';
    return false;
  }
  const photos = [...unsavedPhotoIds].map((id) => photoData.get(id));
  const deletedIds = [...deletedPhotoIds];
  return reportSave(saveDraft(draft, photos, deletedIds).then(() => {
    photos.forEach((photo) => unsavedPhotoIds.delete(photo.id));
    deletedIds.forEach((id) => deletedPhotoIds.delete(id));
  }));
}

/** 保存の結果を画面に出す。失敗は赤い帯で出し、次に保存できるまで消さない。 */
async function reportSave(saving) {
  try {
    await saving;
    if (saveTimer === null) byId('save-state').textContent = `保存しました(${new Date().toLocaleTimeString('ja-JP')})`;
    showNotice(byId('save-error'), '');
    return true;
  } catch (error) {
    console.error(error);
    byId('save-state').textContent = '保存できていません';
    showNotice(byId('save-error'), saveErrorMessage(error));
    return false;
  }
}

/** 前回の入力を戻す。戻せないときは、利用者が次にどうするかを選ぶまで待つ。 */
async function restoreDraft() {
  try {
    const saved = await withTimeout(loadDraft(), RESTORE_TIMEOUT_MS);
    if (saved.draft) draft = readDraft(saved.draft);
    saved.photos.forEach((photo) => photoData.set(photo.id, photo));
    storageMode = 'ready';
    byId('save-state').textContent = saved.draft ? '前回の入力を戻しました' : 'まだ何も入力されていません';
  } catch (error) {
    console.error(error);
    byId('save-state').textContent = '前回の入力を戻せていません';
    await askHowToStart(error);
    storageMode = 'off';
    byId('save-state').textContent = '保存していません(閉じると、今の入力は消えます)';
  }
}

/** 保管庫が返事をしないまま、起動が終わらなくなるのを防ぐ。遅れて届いた返事は使わない。 */
function withTimeout(promise, milliseconds) {
  let timer;
  const timeout = new Promise((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('iPadの中の保管庫から返事がありません')), milliseconds);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function askHowToStart(error) {
  byId('recovery-message').textContent = `前回の入力を読み出せませんでした(${error.message})。まず「もう一度開く」を押してください。`
    + '何度押しても直らないときだけ「保存しないで使う」を選びます。前回の入力は消さずに残しますが、今回の入力は閉じると消えます。';
  byId('recovery').hidden = false;
  byId('retry-restore').onclick = () => window.location.reload();
  return new Promise((resolve) => {
    byId('start-without-saving').onclick = () => {
      byId('recovery').hidden = true;
      resolve();
    };
  });
}

// ============================================================
// 新規作成
// ============================================================
/** 今の入力を全部消して、空の報告書から始める。保管庫を空にできたときだけ、画面も空にする。 */
async function startNewReport() {
  if (!hasInput(draft)) {
    clearLeftovers(); // 入力が空でも、写真を調べた結果や見本のファイルは残っていることがある
    if (draft.jusuiso.enabled) { // 消える入力は無いので確認は出さないが、スイッチは切って始める
      draft.jusuiso.enabled = false;
      draftChanged();
      fillForm();
    }
    showNotice(byId('new-message'), '入力は空です。このまま始められます。');
    return;
  }
  if (!window.confirm(`今の入力(宛先・工事名・報告日・受水槽清掃の報告書と、写真${draft.photos.length}枚の説明)を消して、新しく作りますか?\n\n`
    + '消すと元に戻せません。ExcelやPDFがまだなら「キャンセル」を押して、先に作って共有してください。\n'
    + '撮影した元の写真は消えません。')) return;

  const workspace = byId('workspace');
  workspace.inert = true; // 消しているあいだに書いた文字が、気づかないうちに消えないように
  clearTimeout(saveTimer);
  saveTimer = null;
  const next = nextDraft(draft);
  try {
    // 保存しないで使っているときは、保管庫に残してある前回の入力に触らない
    if (storageMode === 'ready') await saveDraft(next, [], [...photoData.keys(), ...deletedPhotoIds]);
  } catch (error) {
    console.error(error);
    showNotice(byId('new-message'), `新規作成できませんでした。今の入力はそのまま残っています(${error.message})。`);
    await saveNow(); // 止めた自動保存の分をやり直す
    return;
  } finally {
    workspace.inert = false;
  }
  draft = next;
  photoData.clear();
  unsavedPhotoIds.clear();
  deletedPhotoIds.clear();
  showBlankReport();
}

/** 入力のほかに画面に残るもの(できたファイル・写真を調べた結果・お知らせ)を消す。 */
function clearLeftovers() {
  discardAllOutputs(byId('outputs'));
  clearCheckResults(byId('check-results'));
  byId('copy-results').disabled = true;
  for (const id of ['photo-message', 'copy-message', 'make-message', 'company-message']) showNotice(byId(id), '');
}

function showBlankReport() {
  revision += 1;
  clearLeftovers();
  showNotice(byId('save-error'), '');
  fillForm();
  renderPhotos();
  byId('save-state').textContent = storageMode === 'ready' ? 'まだ何も入力されていません' : '保存していません(閉じると、今の入力は消えます)';
  showNotice(byId('new-message'), '新しい報告書です。写真を選ぶか、表紙から入力してください。');
}

// ============================================================
// 入力欄
// ============================================================
function fillForm() {
  [0, 1].forEach((index) => {
    byId(`recipient-${index + 1}`).value = draft.recipientLines[index];
    byId(`construction-${index + 1}`).value = draft.constructionNames[index];
  });
  byId('report-date').value = draft.reportDate;
  byId('scale-x').value = draft.printScale.x;
  byId('scale-y').value = draft.printScale.y;
  showJusuisoForm(draft.jusuiso);
  showCompanyForm(draft.jusuiso.enabled);
  byId('company-settings').open = !draft.company.name.trim(); // 入れ忘れないよう、空のときは開いておく
}

function connectInput(id, onChange) {
  const input = byId(id);
  input.addEventListener('input', () => {
    onChange(input.value);
    draftChanged();
  });
}

function connectForm() {
  const usesJusuiso = () => draft.jusuiso.enabled;
  connectCompanyForm({ getCompany: () => draft.company, usesJusuiso, notifyChange: draftChanged, saveNow, runBusy });
  connectJusuisoForm({
    getState: () => draft.jusuiso,
    getReportDate: () => draft.reportDate,
    notifyChange: () => {
      showCompanySummary(usesJusuiso());
      draftChanged();
    },
  });
  fillForm();
  [0, 1].forEach((index) => {
    connectInput(`recipient-${index + 1}`, (value) => { draft.recipientLines[index] = value; });
    connectInput(`construction-${index + 1}`, (value) => { draft.constructionNames[index] = value; });
  });
  connectInput('report-date', (value) => { draft.reportDate = value; });
  connectInput('scale-x', (value) => { draft.printScale.x = Number(value); });
  connectInput('scale-y', (value) => { draft.printScale.y = Number(value); });
}

function renderPhotos() {
  byId('photo-count').textContent = `写真 ${draft.photos.length}枚`;
  renderPhotoCards(byId('photo-cards'), draft.photos, photoData, {
    onEdit: draftChanged,
    onDelete: deletePhoto,
  });
}

async function deletePhoto(photo, number) {
  if (!window.confirm(`${number}枚目の写真と説明を消しますか?(撮影した元の写真は消えません)`)) return;
  draft.photos = draft.photos.filter((other) => other.id !== photo.id);
  photoData.delete(photo.id);
  unsavedPhotoIds.delete(photo.id);
  deletedPhotoIds.add(photo.id);
  draftChanged();
  renderPhotos();
  await saveNow();
}

// ============================================================
// 写真の取り込み
// ============================================================
function connectPhotoEntrances() {
  for (const [kind, { label, button, input, select }] of Object.entries(ENTRANCES)) {
    const choices = ACCEPT_CHOICES[kind];
    const fileInput = byId(input);
    const choiceList = byId(select);
    choiceList.append(...choices.map((choice, index) => element('option', { value: index, textContent: choice.label })));
    const applyChoice = () => { fileInput.accept = choices[choiceList.value].accept; };
    choiceList.addEventListener('change', applyChoice);
    applyChoice();
    byId(button).addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', async () => {
      const files = [...fileInput.files];
      const entrance = `${label}(${choices[choiceList.value].label})`;
      await runBusy(() => importPhotos(files, entrance), 'photo-message');
      fileInput.value = ''; // 同じ写真をもう一度選んでも動くように
    });
  }
}

async function importPhotos(files, entrance) {
  const failures = [];
  const imported = []; // { fileName, board }
  // メモリ不足で落ちないよう、必ず1枚ずつ順番に処理する
  for (const [index, file] of files.entries()) {
    showNotice(byId('photo-message'), `${files.length}枚中 ${index + 1}枚目を読んでいます…`);
    await letScreenUpdate();
    try {
      imported.push({ fileName: file.name, board: await importOnePhoto(file, entrance) });
    } catch (error) {
      console.error(error);
      failures.push(`「${file.name}」は取り込めませんでした。${error.message}`);
    }
  }
  renderPhotos();
  showNotice(byId('photo-message'), [`${imported.length}枚を取り込みました。`, ...applyBoards(imported), ...failures].join('\n'));
}

/** 黒板の工事名を表紙に入れ(空のときだけ)、確かめてほしいことの文を返す。 */
function applyBoards(imported) {
  const { coverName, notes } = reviewBoards(imported, draft.constructionNames);
  if (coverName) {
    draft.constructionNames[0] = coverName;
    byId('construction-1').value = coverName;
    draftChanged();
  }
  return notes;
}

async function importOnePhoto(file, entrance) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const result = await inspectPhoto(file, bytes, entrance, {
    ExifReader: window.ExifReader, subtle: window.crypto?.subtle,
  });
  addCheckResult(byId('check-results'), result);
  byId('copy-results').disabled = !hasCheckResults();

  const shrunk = await shrinkPhoto(file);
  const photo = { id: newId(), ...shrunk };
  photoData.set(photo.id, photo);
  unsavedPhotoIds.add(photo.id);
  draft.photos.push({
    id: photo.id, fileName: file.name, date: result.shotDate, ...boardToCaption(result.board),
  });
  draftChanged();
  await saveNow();
  return result.board;
}

// crypto.randomUUID は https でしか使えないので、無いときの代わりも用意する
const newId = () => window.crypto?.randomUUID?.() ?? `photo-${Date.now()}-${Math.random().toString(16).slice(2)}`;

// ============================================================
// Excel・PDF を作る
// ============================================================
/** 重い処理のあいだ、ボタンを押せなくする。失敗は必ず画面に出す。 */
async function runBusy(task, messageId) {
  const buttons = [...document.querySelectorAll('[data-busy-lock]')].filter((button) => !button.disabled);
  buttons.forEach((button) => { button.disabled = true; });
  try {
    await task();
  } catch (error) {
    console.error(error);
    showNotice(byId(messageId), `うまくいきませんでした。${error.message}`);
  } finally {
    buttons.forEach((button) => { button.disabled = false; });
  }
}

async function make(kind, isSample) {
  const message = byId('make-message');
  showNotice(message, isSample ? '見本の写真を描いています…' : '入力を確かめています…');
  await letScreenUpdate();
  const startedAt = performance.now();
  const startedRevision = revision;
  const printScale = { ...draft.printScale };
  const scaleErrors = kind === 'excel' ? checkPrintScale(printScale) : [];
  const withJusuiso = draft.jusuiso.enabled; // 見本も、スイッチに合わせて受水槽の2ページを付ける
  const { errors, report } = isSample
    ? { errors: [], report: await makeSampleReport(withJusuiso) }
    : prepareReport({
      ...draft, constructionName: draft.constructionNames.join('\n'), jusuiso: jusuisoForReport(draft.jusuiso),
    }, photoData);
  const { errors: companyErrors, company } = isSample
    ? { errors: [], company: await makeSampleCompany() }
    : prepareCompany(draft.company, withJusuiso);
  if (companyErrors.length > 0) openCompanySettings();
  if (errors.length + companyErrors.length + scaleErrors.length > 0) {
    showNotice(message, ['次の所を直してください。', ...errors, ...companyErrors, ...scaleErrors].join('\n'));
    return;
  }

  showNotice(message, `${kind === 'excel' ? 'Excel' : 'PDF'}を作っています…`);
  await letScreenUpdate();
  const { bytes, warnings } = kind === 'excel'
    ? await makeExcel(report, company, printScale)
    : await makePdf(report, company, message);
  if (!isSample && startedRevision !== revision) {
    showNotice(message, '作っているあいだに入力が変わりました。もう一度作ってください。');
    return;
  }
  const fileName = makeOutputFilename(report.reportDate, report.constructionName, kind === 'excel' ? '.xlsx' : '.pdf');
  setOutput(byId('outputs'), kind, {
    file: new File([bytes], fileName, { type: MIME_TYPES[kind] }),
    isSample,
    warnings: [
      ...coverWarnings(coverContent(report, company)), ...companyWarnings(company, withJusuiso),
      ...jusuisoWarnings(report, company), ...warnings,
    ],
    seconds: (performance.now() - startedAt) / 1000,
  });
  showNotice(message, '');
}

async function makeExcel(report, company, printScale) {
  const bytes = await buildExcel(window.ExcelJS, report, { company, printScale });
  return { bytes, warnings: captionWarnings(report) };
}

function makePdf(report, company, message) {
  return buildPdf(window.PDFLib, report, {
    company,
    onProgress: (page, total) => showNotice(message, `PDFを作っています… ${total}ページ中 ${page}ページ目`),
  });
}

// ============================================================
// 始まり
// ============================================================
function connectButtons() {
  const makers = { 'make-excel': ['excel', false], 'make-pdf': ['pdf', false], 'sample-excel': ['excel', true], 'sample-pdf': ['pdf', true] };
  for (const [id, [kind, isSample]] of Object.entries(makers)) {
    byId(id).addEventListener('click', () => runBusy(() => make(kind, isSample), 'make-message'));
  }
  byId('new-report').addEventListener('click', () => runBusy(startNewReport, 'new-message'));
  byId('copy-results').addEventListener('click', async () => {
    try {
      await copyCheckResults();
      showNotice(byId('copy-message'), 'コピーしました。メモやメールに貼り付けられます。');
    } catch (error) {
      showNotice(byId('copy-message'), `コピーできませんでした。文字を長押しして選んでください(${error.message})。`);
    }
  });
  byId('refresh-status').addEventListener('click', () => renderStatus(byId('status')));
}

function watchConnection() {
  const show = () => { byId('offline').hidden = navigator.onLine; };
  for (const eventName of ['online', 'offline']) {
    window.addEventListener(eventName, () => {
      show();
      renderStatus(byId('status'));
    });
  }
  show();
}

async function start() {
  byId('boot-help').hidden = true; // ここまで来れば部品は全部読み込めている
  byId('version').textContent = `版 ${APP_VERSION}(試作)`;
  byId('install-guide').hidden = isHomeScreenApp();
  watchConnection();
  // 更新の準備は先に始める。前回の入力を戻せない不具合が出ても、直した版を受け取れるように
  const updateReady = connectUpdate({
    isUnsaved: () => storageMode === 'off',
    saveBeforeUpdate: () => (storageMode === 'ready' ? saveNow() : true),
  });
  await restoreDraft();
  connectForm();
  connectPhotoEntrances();
  connectButtons();
  renderPhotos();
  // 画面を離れる直前に、まだ保存していない入力を急いで保存する(iPadは裏に回ったアプリを止めることがある)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && saveTimer !== null) saveNow();
  });
  byId('workspace').inert = false;
  document.body.dataset.ready = 'true';
  await updateReady;
  await renderStatus(byId('status'));
}

start().catch((error) => {
  console.error(error);
  showNotice(byId('save-error'), `アプリを始められませんでした。閉じて開き直してください(${error.message})。`);
});
