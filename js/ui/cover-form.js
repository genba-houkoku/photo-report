// 表紙の入力欄(宛先・工事名・報告日か着工竣工)と印刷の補正。受水槽と会社の設定の欄も、ここで今の下書きとつなぐ。

import { connectJusuisoForm, showJusuisoForm } from '../jusuiso/form.js';
import { earliestPhotoDate } from '../photos/order.js';
import { draftChanged, saveNow, session } from '../session.js';
import { hasInput } from '../store/draft.js';
import { runBusy } from './busy.js';
import { connectCompanyForm, openCompanySettings, showCompanyForm, showCompanySummary } from './company-form.js';
import { byId } from './dom.js';
import { chooseRecipient } from './history-picker.js';

const modeRadios = () => [...document.querySelectorAll('input[name="date-mode"]')];

// ============================================================
// 報告日の自動入力
// ============================================================
/** 端末の今日の日付。toISOString は世界標準時なので、朝9時前に前の日になってしまうため使わない。 */
function today() {
  const now = new Date();
  const pad = (number) => String(number).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** 表紙の日付(工期の形では竣工日)。受水槽の実施年月日の見当に使う。 */
const coverDate = ({ dateMode, endDate, reportDate }) => (dateMode === 'period' ? endDate : reportDate);

/** 利用者の入れた内容があるか。受水槽の実施年月日は、スイッチを入れると表紙の日付が入るので、そのままなら数えない。 */
export function hasOwnInput(draft) {
  const { jusuiso } = draft;
  if (!jusuiso.values.実施日 || jusuiso.values.実施日 !== coverDate(draft)) return hasInput(draft);
  return hasInput({ ...draft, jusuiso: { ...jusuiso, values: { ...jusuiso.values, 実施日: '' } } });
}

/**
 * まだ何も入れていない下書きの報告日を、今日にする。
 * 会社の設定だけを入れて閉じると、その日の日付も一緒に保存される。次に開いたとき、その古い日付のまま作らないようにするため。
 * 手で入れた日付は変えない(reportDateIsAuto は、今日を自動で入れた印。前の版の下書きには無い)。
 */
export function setTodayIfUntouched() {
  const { draft } = session;
  if (hasOwnInput(draft) || (draft.reportDate && draft.reportDateIsAuto !== true)) return;
  if (draft.jusuiso.values.実施日) draft.jusuiso.values.実施日 = today(); // ここへ来るのは、自動で入った日付のときだけ
  draft.reportDate = today();
  draft.reportDateIsAuto = true;
}

// ============================================================
// 入力欄
// ============================================================
/** 今の下書きを、入力欄に映す(開いたとき・新規作成のあと)。 */
export function fillForm() {
  const { draft } = session;
  fillRecipients();
  [0, 1].forEach((index) => { byId(`construction-${index + 1}`).value = draft.constructionNames[index]; });
  fillDates();
  byId('scale-x').value = draft.printScale.x;
  byId('scale-y').value = draft.printScale.y;
  showJusuisoForm(draft.jusuiso);
  showCompanyForm(draft.jusuiso.enabled);
  byId('company-settings').open = !draft.company.name.trim(); // 入れ忘れないよう、空のときは開いておく
}

function fillRecipients() {
  [0, 1].forEach((index) => { byId(`recipient-${index + 1}`).value = session.draft.recipientLines[index]; });
}

function fillDates() {
  const { draft } = session;
  modeRadios().forEach((radio) => { radio.checked = radio.value === draft.dateMode; });
  byId('report-date').value = draft.reportDate;
  byId('start-date').value = draft.startDate;
  byId('end-date').value = draft.endDate;
  byId('report-date-field').hidden = draft.dateMode !== 'report';
  byId('period-fields').hidden = draft.dateMode !== 'period';
}

/** 入力欄と下書きをつなぐ(開いたときに1回だけ)。 */
export function connectForm() {
  // 下書きは新規作成で入れ替わるので、どの欄も、入力のたびに今の session.draft へ入れる
  const usesJusuiso = () => session.draft.jusuiso.enabled;
  connectCompanyForm({ getCompany: () => session.draft.company, usesJusuiso, notifyChange: draftChanged, saveNow, runBusy });
  connectJusuisoForm({
    getState: () => session.draft.jusuiso,
    getReportDate: () => coverDate(session.draft),
    notifyChange: () => {
      showCompanySummary(usesJusuiso());
      draftChanged();
    },
  });
  fillForm();
  [0, 1].forEach((index) => {
    connectInput(`recipient-${index + 1}`, (value) => { session.draft.recipientLines[index] = value; });
    connectInput(`construction-${index + 1}`, (value) => { session.draft.constructionNames[index] = value; });
  });
  connectInput('report-date', (value) => {
    session.draft.reportDate = value;
    session.draft.reportDateIsAuto = false;
  });
  connectInput('start-date', (value) => { session.draft.startDate = value; });
  connectInput('end-date', (value) => { session.draft.endDate = value; });
  connectInput('scale-x', (value) => { session.draft.printScale.x = Number(value); });
  connectInput('scale-y', (value) => { session.draft.printScale.y = Number(value); });
  modeRadios().forEach((radio) => radio.addEventListener('change', () => changeDateMode(radio.value)));
  byId('recipient-history').addEventListener('click', fillFromHistory);
  byId('open-company').addEventListener('click', openCompanySettings);
}

function connectInput(id, onChange) {
  const input = byId(id);
  input.addEventListener('input', () => {
    onChange(input.value);
    draftChanged();
  });
}

/** 初めて「着工・竣工」にしたときは、見当の日付を入れておく(竣工=今の報告日、着工=写真の一番早い撮影日)。入っている日付は変えない。 */
function changeDateMode(mode) {
  const { draft } = session;
  draft.dateMode = mode;
  if (mode === 'period') {
    draft.endDate ||= draft.reportDate;
    draft.startDate ||= earliestPhotoDate(draft.photos);
  }
  fillDates();
  draftChanged();
}

/** 宛先は2行を組で入れる(1行目だけ替わって、2行目に前のお客様が残らないように)。 */
async function fillFromHistory() {
  const lines = await chooseRecipient();
  if (!lines) return;
  session.draft.recipientLines = [...lines];
  fillRecipients();
  draftChanged();
}
