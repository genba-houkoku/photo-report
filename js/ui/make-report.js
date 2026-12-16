// Excel・PDF を作る(今の入力からと、見本から)。できたファイルの表示と保存は outputs.js。

import { companyWarnings, prepareCompany } from '../company.js';
import { buildExcel } from '../excel/build.js';
import { jusuisoForReport } from '../jusuiso/form-data.js';
import { jusuisoWarnings } from '../jusuiso/pages.js';
import { buildPdf } from '../pdf/build.js';
import { missingDateNumbers, pageSummary, photoPageCount } from '../photos/order.js';
import { makeSampleCompany, makeSampleReport } from '../photos/sample.js';
import { checkPrintScale, prepareReport } from '../report.js';
import { onDraftChanged, session } from '../session.js';
import { captionWarnings, coverContent, coverWarnings } from '../text/caption.js';
import { makeOutputFilename } from '../text/filename.js';
import { runBusy } from './busy.js';
import { openCompanySettings } from './company-form.js';
import { byId, element, letScreenUpdate } from './dom.js';
import { rememberReport } from './history-picker.js';
import { clearMessages, showMessage } from './messages.js';
import { discardReportOutputs, setOutput } from './outputs.js';
import { focusPhotoDate } from './photo-list.js';

const MIME_TYPES = {
  excel: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
};
const MAKERS = {
  'make-excel': { kind: 'excel', isSample: false },
  'make-pdf': { kind: 'pdf', isSample: false },
  'sample-excel': { kind: 'excel', isSample: true },
  'sample-pdf': { kind: 'pdf', isSample: true },
};

export function connectMakers() {
  for (const [id, { kind, isSample }] of Object.entries(MAKERS)) {
    const button = byId(id);
    button.addEventListener('click', async () => {
      const label = [...button.childNodes];
      button.replaceChildren(element('span', { textContent: '作成中…' })); // 止まったと思って何度も押されないように
      let goToProblem = null;
      await runBusy(async () => { goToProblem = await make(kind, isSample); }, '', 'make');
      button.replaceChildren(...label);
      goToProblem?.(); // 作成中は欄が止まっていて移れないので、動けるようになってから移る
    });
  }
  onDraftChanged(() => {
    const discarded = discardReportOutputs();
    if (!discarded) return;
    showMessage('入力を変えたので、できたファイルを片付けました。もう一度作ってください。'
      + (discarded.allKept ? '\n変える前の物は「前に作った報告書」に残っています。' : ''));
  });
}

/** 作る。入力に直す所があれば、誤りを出したうえで、最初に直す所へ移る関数を返す。 */
async function make(kind, isSample) {
  clearMessages();
  showMessage(isSample ? '見本の写真を描いています…' : '入力を確かめています…', 'progress');
  await letScreenUpdate();
  const { draft, photoData, revision: startedRevision } = session;
  const startedAt = performance.now();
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
  if (errors.length + companyErrors.length + scaleErrors.length > 0) {
    showMessage(['次の所を直してください。', ...errors, ...companyErrors, ...scaleErrors].join('\n'), 'error');
    return () => goToFirstProblem(draft, errors, companyErrors);
  }

  showMessage(`${kind === 'excel' ? 'Excel' : 'PDF'}を作っています…`, 'progress');
  await letScreenUpdate();
  const { bytes, warnings, previewPages } = kind === 'excel'
    ? await makeExcel(report, company, printScale)
    : await makePdf(report, company);
  if (!isSample && startedRevision !== session.revision) {
    showMessage('作っているあいだに入力が変わりました。もう一度作ってください。', 'error');
    return null;
  }
  const fileName = makeOutputFilename(report.reportDate, report.constructionName, kind === 'excel' ? '.xlsx' : '.pdf');
  setOutput(kind, {
    file: new File([bytes], fileName, { type: MIME_TYPES[kind] }),
    isSample,
    previewPages,
    pagesText: pagesText(report),
    warnings: [
      ...coverWarnings(coverContent(report, company)), ...companyWarnings(company, withJusuiso),
      ...jusuisoWarnings(report, company), ...warnings,
    ],
    seconds: (performance.now() - startedAt) / 1000,
  }, isSample || session.storageMode === 'off' ? null : bytes); // 見本と「保存しないで使う」ときは、控えに残さない
  // 履歴は入力を楽にするおまけなので、終わりを待たない(保管庫の具合が悪くても、報告書はもう渡せる)
  if (!isSample) rememberReport(report);
  return null;
}

/** できあがりの小窓に出す枚数(PC版と同じ書き方)。 */
function pagesText({ photos, jusuiso }) {
  const blankCount = photos.filter((photo) => photo.blank).length;
  const { pages } = pageSummary(photoPageCount(photos.length), Boolean(jusuiso));
  return `${pages}ページ（表紙1${jusuiso ? '＋受水槽の報告書・点検結果' : ''}`
    + `＋写真${photos.length - blankCount}枚${blankCount > 0 ? `・空欄${blankCount}` : ''}）`;
}

/** 誤りの一覧のうち、最初の1つへ移る(どこを直すか探さなくて済むように)。 */
function goToFirstProblem(draft, errors, companyErrors) {
  const isEmpty = (lines) => lines.every((line) => !line.trim());
  const dateInputs = draft.dateMode === 'period' ? ['start-date', 'end-date'] : ['report-date'];
  const emptyInputs = [
    ...(isEmpty(draft.recipientLines) ? ['recipient-1'] : []),
    ...(isEmpty(draft.constructionNames) ? ['construction-1'] : []),
    ...dateInputs.filter((id) => !byId(id).value),
  ];
  const [missingDate] = missingDateNumbers(draft.photos);
  if (emptyInputs.length > 0) byId(emptyInputs[0]).focus();
  else if (draft.dateMode === 'period' && draft.endDate < draft.startDate) byId('end-date').focus();
  else if (missingDate) focusPhotoDate(missingDate);
  else if (errors.length > 0 && draft.jusuiso.enabled) byId('jusuiso-card').scrollIntoView({ block: 'start' });
  else if (errors.length === 0 && companyErrors.length > 0) openCompanySettings();
}

async function makeExcel(report, company, printScale) {
  const bytes = await buildExcel(window.ExcelJS, report, { company, printScale });
  return { bytes, warnings: captionWarnings(report), previewPages: [] }; // Excel のプレビューは出さない
}

function makePdf(report, company) {
  return buildPdf(window.PDFLib, report, {
    company,
    onProgress: (page, total) => showMessage(`PDFを作っています… ${total}ページ中 ${page}ページ目`, 'progress'),
  });
}
