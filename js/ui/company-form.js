// 「会社の設定」の入力欄。手で入れるか、会社設定ファイルを1回読み込む。社印はファイルからだけ入れられる。

import { hasCompany, missingReportKeys, parseCompanyFile } from '../company.js';
import { COMPANY_FILE_MAX_BYTES } from '../config.js';
import { byId, element, showNotice } from './dom.js';
import { askConfirm } from './messages.js';

// 受水槽の報告書用の項目の名前と入力例。「社名」は紙で均等割り(枠いっぱいに字を広げる)になるので、株式会社などと分けて入れる
const REPORT_FIELDS = [
  ['登録番号', '例: サンプル県 00 貯 第 0 号'],
  ['住所', '例: サンプル県サンプル市見本町1-1'],
  ['社名前置き', '例: 株式会社'],
  ['社名', '例: サンプル'],
  ['代表者肩書', '例: 代表取締役'],
  ['代表者', '例: 見本　太郎'],
  ['電話', '例: 電話(000)000-0000'],
  ['FAX', '例: FAX(000)000-0001'],
];

let getCompany;  // 今の下書きの company を返す(新規作成で下書きごと入れ替わるので、覚えずに毎回もらう)
let sealUrl = '';

/** notifyChange = 入力が変わった / saveNow = すぐ保存する(うまくいけば true) / runBusy = 処理中はボタンを止める */
export function connectCompanyForm({ getCompany: getter, usesJusuiso, notifyChange, saveNow, runBusy }) {
  getCompany = getter;
  const connect = (input, store) => input.addEventListener('input', () => {
    store(getCompany(), input.value);
    showCompanySummary(usesJusuiso());
    notifyChange();
  });
  connect(byId('company-name'), (company, value) => { company.name = value; });
  connect(byId('company-tel'), (company, value) => { company.tel = value; });
  byId('company-report-fields').append(...REPORT_FIELDS.map(([key, placeholder]) => {
    const input = element('input', { id: `company-report-${key}`, type: 'text', autocomplete: 'off', placeholder });
    connect(input, (company, value) => { company.report[key] = value; });
    return element('label', { className: `field ${key === '住所' ? 'wide' : ''}` }, key, input); // 住所は長いので1行使う
  }));

  const fileInput = byId('input-company-file');
  byId('pick-company-file').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const [file] = fileInput.files;
    if (file) {
      await runBusy(async () => {
        const problem = await loadCompanyFile(file, () => {
          showCompanyForm(usesJusuiso());
          notifyChange();
          return saveNow();
        });
        if (problem) showMessage(problem, 'error');
      }, 'company-message');
    }
    fileInput.value = ''; // 直したファイルを、同じ名前で選び直しても動くように
  });
  byId('remove-seal').addEventListener('click', async () => {
    if (!await askConfirm('社印を外しますか？\n\nもう一度入れるには、会社設定ファイルを読み込み直します。', '外す')) return;
    getCompany().sealPng = null;
    showSeal(null);
    notifyChange();
    showMessage(await saveNow() ? '社印を外しました。' : '社印を外しましたが、保存できていません。', '');
  });
}

/** 会社設定ファイルを読む。だめなら理由の文を返し、今の設定には触らない。 */
async function loadCompanyFile(file, applied) {
  const unchanged = '\n今の会社の設定は変えていません。';
  let loaded;
  try {
    // 動画などを間違えて選んだとき、全部読み込んで固まらないよう、読む前に大きさを見る
    const tooLarge = file.size > COMPANY_FILE_MAX_BYTES;
    loaded = parseCompanyFile(tooLarge ? new Uint8Array(COMPANY_FILE_MAX_BYTES + 1) : new Uint8Array(await file.arrayBuffer()));
    if (loaded.sealPng) await checkSealOpens(loaded.sealPng);
  } catch (error) {
    return `「${file.name}」を読み込めませんでした。${error.message}${unchanged}`;
  }
  const company = getCompany();
  if (hasCompany(company) && !await askConfirm(`今の会社の設定(${company.name.trim() || '会社名なし'})を、ファイルの内容(${loaded.name || '会社名なし'})に全部置き換えますか？`
    + `\n\n社印も${loaded.sealPng ? '入れ替わります' : '外れます(ファイルに社印が無いため)'}。`, '置き換える')) {
    showMessage('読み込みをやめました。今の会社の設定のままです。', '');
    return '';
  }
  Object.assign(company, loaded);
  const isSaved = await applied();
  showMessage(`「${file.name}」を読み込みました。下の内容を確かめてください。`
    + `${loaded.sealPng ? '' : '\nこのファイルに社印は入っていません。'}${isSaved ? '' : '\nまだ保存できていません(上の赤い帯を見てください)。'}`, isSaved ? 'success' : 'warning');
  return '';
}

/** 見出しが PNG でも中身が途中で切れていることがあるので、実際に開けるかまで見る。 */
async function checkSealOpens(png) {
  const url = URL.createObjectURL(new Blob([png], { type: 'image/png' }));
  const image = new Image();
  try {
    image.src = url;
    await image.decode();
  } catch {
    throw new Error('社印の画像が壊れていて開けません。ファイルを作り直してください。');
  } finally {
    URL.revokeObjectURL(url);
  }
}

function showMessage(text, kind) {
  byId('company-message').className = `notice ${kind}`;
  showNotice(byId('company-message'), text);
}

/** 今の会社の設定を、入力欄に映す(開いたとき・ファイルを読み込んだとき・新規作成のあと)。 */
export function showCompanyForm(usesJusuiso) {
  const { name, tel, report, sealPng } = getCompany();
  byId('company-name').value = name;
  byId('company-tel').value = tel;
  for (const [key] of REPORT_FIELDS) byId(`company-report-${key}`).value = report[key];
  showSeal(sealPng);
  showCompanySummary(usesJusuiso);
}

function showSeal(sealPng) {
  if (sealUrl) URL.revokeObjectURL(sealUrl);
  sealUrl = sealPng ? URL.createObjectURL(new Blob([sealPng], { type: 'image/png' })) : '';
  byId('seal-preview').hidden = !sealPng;
  byId('seal-none').hidden = Boolean(sealPng);
  if (sealPng) byId('seal-image').src = sealUrl;
  else byId('seal-image').removeAttribute('src');
}

/** 閉じたままでも、どの会社名が入るか・受水槽用に何が足りないかが分かるようにする(現場で作る直前に気づくと遅いため)。 */
export function showCompanySummary(usesJusuiso) {
  const company = getCompany();
  const missing = usesJusuiso ? missingReportKeys(company) : [];
  byId('company-summary').textContent = `会社の設定: ${company.name.trim() || 'まだ入力されていません'}`
    + (missing.length > 0 ? `(受水槽の報告書用の「${missing.join('」「')}」がまだです)` : '');
  // 設定は右の列の一番下に畳んであるので、会社名が空のあいだは、最初に見る表紙の欄でも知らせる
  byId('company-guide').hidden = Boolean(company.name.trim());
}

/** 入れ忘れないよう、畳んである欄を開いて見せる。 */
export function openCompanySettings() {
  byId('settings').open = true;
  byId('company-settings').open = true;
  byId('company-settings').scrollIntoView({ block: 'start' });
}
