// 受水槽清掃の報告書の入力欄(作業の記録 / 水槽 / 点検結果 / ポンプ / 特記事項)。画面の部品だけを受け持ち、データの扱いは form-data.js。
//
// 点検結果は、PC版のような「18項目×4槽の表」にしない。iPad では1マスが小さくなり、選択欄を開いて選ぶ2回の操作が72マス分いるため。
// 水槽ごとに折りたたみ、項目の横の〇×△を1回押すだけにしている。使わない水槽は、閉じたまま触らなくてよい。

import { byId, element } from '../ui/dom.js';
import { askConfirm } from '../ui/messages.js';
import { JUSUISO_CHOICES } from './defaults.js';
import {
  columnHeading, emptyResultCount, fillColumn, getValueAt, isFreeTextItem, judgmentsOverwrittenBy, setValueAt,
} from './form-data.js';

// 使用機器のうち名前を書き換えられる行(4行目の左「他」・右「貯水槽洗浄剤　品名」)。用紙の決まり
const EDITABLE_MACHINE_ROW = 3;

// 水槽の欄(上から順に並ぶ)。単位は紙面と同じ
const TANK_FIELDS = [
  { key: '名称', placeholder: '例: 受水槽' },
  { key: '番号', placeholder: '例: №1' },
  { key: '容量', label: '容量(㎥)', number: true },
  { key: '有効容量', label: '有効容量(㎥)', number: true },
  { key: 'L', label: 'L(m)', number: true },
  { key: 'W', label: 'W(m)', number: true },
  { key: 'H', label: 'H(m)', number: true },
  { key: '補足', placeholder: '例: (屋上)' },
  { key: '材質', choices: JUSUISO_CHOICES.material_choices },
  { key: '水源', choices: JUSUISO_CHOICES.water_source_choices },
  { key: '場所', choices: JUSUISO_CHOICES.place_choices },
];

// 読み上げ(VoiceOver)では記号が正しく読まれないので、意味を付ける
const JUDGMENT_NAMES = { '〇': '良好', '×': '処置が必要', '△': '要経過観察', '━━': '該当なし', '／': '対象外' };
// 幅の広い画面では、入力のカードが左の列と別に流れる右の列に出る(CSS の2列の境目と同じ幅)
const TWO_COLUMNS = '(min-width: 961px)';
const JUDGMENTS = JUSUISO_CHOICES.result_choices.filter(Boolean);

const body = byId('jusuiso-body');
let values = null;       // 入力中の値(下書きの jusuiso.values そのもの。ここを書き換えると下書きに入る)
let onChange = () => {};

// ============================================================
// main.js から使う窓口
// ============================================================
/** スイッチと入力欄をつなぐ。getState() は下書きの jusuiso を返す。notifyChange は入力のたびに呼ぶ。 */
export function connectJusuisoForm({ getState, getReportDate, notifyChange }) {
  onChange = notifyChange;
  const toggle = byId('jusuiso-enabled');
  toggle.addEventListener('change', () => {
    const state = getState();
    state.enabled = toggle.checked;
    // 打つ手間を減らすため、表紙の日付(着工・竣工の形なら竣工日)を実施年月日に入れておく(入っていれば変えない)
    if (state.enabled && !state.values.実施日) state.values.実施日 = getReportDate();
    showJusuisoForm(state);
    onChange();
    // 右の列で写真の下の方を見ていても、カードが出たことが分かるように。1列の画面では、表紙の入力の途中で飛ばされるので動かさない
    if (state.enabled && window.matchMedia(TWO_COLUMNS).matches) byId('jusuiso-card').scrollIntoView({ block: 'start' });
  });
  for (const eventName of ['input', 'change']) body.addEventListener(eventName, receiveInput);
}

/** 下書きの内容で入力欄を作り直す(開いたとき・新規作成のあと)。 */
export function showJusuisoForm(state) {
  values = state.values;
  byId('jusuiso-enabled').checked = state.enabled;
  byId('jusuiso-card').hidden = !state.enabled;
  body.hidden = !state.enabled;
  if (!state.enabled) {
    body.replaceChildren(); // 付けないときは作らない(画面を軽くするため。値は下書きに残っている)
    return;
  }
  body.replaceChildren(workSection(), tankSection(), resultSection(), pumpSection(), notesSection());
  refreshHeadings();
  refreshCounts();
}

// ============================================================
// 入力の受け取り
// ============================================================
function receiveInput({ target }) {
  if (!target.dataset.path) return;
  const path = JSON.parse(target.dataset.path);
  const value = target.type === 'checkbox' ? target.checked : target.value;
  if (getValueAt(values, path) === value) return; // input と change の両方が来る欄で、2回数えないように
  setValueAt(values, path, value);
  if (path[0] === '作業槽') refreshHeadings();
  if (path[0] === '点検結果') refreshCounts();
  onChange();
}

/** 水槽の名称と番号を、水槽と点検結果の見出しに映す。 */
function refreshHeadings() {
  for (const node of body.querySelectorAll('[data-tank-name]')) {
    node.textContent = columnHeading(values, Number(node.dataset.tankName));
  }
}

/** 閉じたままでも入れ忘れに気づけるよう、見出しに空欄の数を出す。 */
function refreshCounts() {
  for (const node of body.querySelectorAll('[data-empty-count]')) {
    const { emptyCount } = node.dataset;
    const count = emptyResultCount(values, emptyCount === 'all' ? null : Number(emptyCount));
    node.textContent = count > 0 ? `空欄 ${count}マス` : '空欄なし';
    node.classList.toggle('done', count === 0);
  }
}

// ============================================================
// 小さな部品づくり
// ============================================================
function bound(control, path, label = '') {
  control.dataset.path = JSON.stringify(path);
  if (label) control.setAttribute('aria-label', label);
  const value = getValueAt(values, path);
  if (control.type === 'checkbox') control.checked = value;
  else control.value = value;
  return control;
}

const field = (label, control, className = '') => element('label', { className: `field ${className}` }, label, control);
const note = (textContent) => element('p', { className: 'note', textContent });
const grid = (...children) => element('div', { className: 'field-grid' }, ...children);
const pairs = (...children) => element('div', { className: 'field-grid pairs' }, ...children); // スマホでも2列

function input(path, { type = 'text', placeholder = '', number = false, label = '' } = {}) {
  // 数字の欄も type="text" にする(type="number" は、全角や単位を打つと、打った文字が画面から読めず空になるため)
  return bound(element('input', { type, placeholder, autocomplete: 'off', inputMode: number ? 'decimal' : '' }), path, label);
}

function select(path, choices) {
  const current = getValueAt(values, path);
  // 前の値が選択肢に無くても消えないよう、その値も選べるようにしておく
  const list = choices.includes(current) ? choices : [...choices, current];
  return bound(element('select', {}, ...list.map((value) => element('option', { value, textContent: value || '(空欄)' }))), path);
}

/** 折りたためる見出し。長い中身を下まで見たあとに閉じても、どこにいるか見失わないよう、見出しの所まで戻す。 */
function foldable(className, open, titleNodes, ...children) {
  const details = element('details', { className, open }, element('summary', {}, ...titleNodes), ...children);
  details.addEventListener('toggle', () => {
    if (!details.open && details.getBoundingClientRect().top < 0) details.scrollIntoView();
  });
  return details;
}

const section = (title, open, extra, ...children) => foldable('fold-section', open,
  [element('span', { className: 'fold-title', textContent: title }), ...extra], ...children);

function tankTitle(column) {
  const name = element('span', { className: 'fold-title' });
  name.dataset.tankName = column;
  return [element('span', { className: 'tank-number', textContent: `水槽${column + 1}` }), name];
}

function emptyCount(column) {
  const count = element('span', { className: 'empty-count' });
  count.dataset.emptyCount = column;
  return count;
}

/** 〇×△などを1回押すだけで入れる欄。選んだものをもう一度押すと空欄に戻る。 */
function judgmentRow(path, itemName, place) {
  const buttons = JUDGMENTS.map((value) => {
    const button = element('button', { type: 'button', className: 'judgment', textContent: value });
    button.dataset.value = value;
    button.setAttribute('aria-label', `${place}${itemName} ${JUDGMENT_NAMES[value]}`);
    button.addEventListener('click', () => {
      setValueAt(values, path, getValueAt(values, path) === value ? '' : value);
      refresh();
      refreshCounts();
      onChange();
    });
    return button;
  });
  const refresh = () => buttons.forEach((button) => {
    button.setAttribute('aria-pressed', String(getValueAt(values, path) === button.dataset.value));
  });
  refresh();
  return element('div', { className: 'judgment-row' },
    element('span', { className: 'judgment-name', textContent: itemName }),
    element('div', { className: 'judgments' }, ...buttons));
}

// ============================================================
// 作業の記録
// ============================================================
function workSection() {
  const time = (label, path) => field(label, input(path, { type: 'time' }));
  return section('作業の記録', true, [],
    field('建築名称', input(['建築名称'], { placeholder: '例: サンプル病院　本館(市水道)' })),
    field('実施年月日', input(['実施日'], { type: 'date' })),
    pairs(
      time('作業時間 開始', ['開始']), time('作業時間 終了', ['終了']),
      ...values.断水.flatMap((_, index) => [
        time(`断水時間(${index + 1}) 開始`, ['断水', index, '開始']), time(`断水時間(${index + 1}) 終了`, ['断水', index, '終了']),
      ])),
    note('断水が無かった回は、空欄のままにします。'),
    field('貯水槽清掃作業監督者', input(['管理技術者'])),
    grid(...values.補助者.map((_, index) => field(`補助者(${index + 1})`, input(['補助者', index])))),
    note('補助者の空欄は、報告書では「━━━━」になります。'),
    field('使用消毒剤', input(['消毒剤'])),
    grid(
      field('希釈', input(['希釈'], { placeholder: '例: 希釈 1000 倍' })),
      field('最終濃度', input(['最終濃度'], { placeholder: '例: 120PPM' })),
      field('散布', input(['散布'], { placeholder: '例: 散布 2 回' }))),
    machineFields());
}

function machineFields() {
  const items = values.使用機器.flatMap((row, rowIndex) => [0, 2].map((column) => {
    const path = ['使用機器', rowIndex, column + 1];
    const checkbox = element('input', { type: 'checkbox' });
    if (rowIndex !== EDITABLE_MACHINE_ROW) return element('label', { className: 'check-row' }, bound(checkbox, path), row[column]);
    const place = `使用機器の4行目の${column === 0 ? '左' : '右'}`;
    return element('div', { className: 'check-row field' }, bound(checkbox, path, `${place}を使った`),
      input(['使用機器', rowIndex, column], { label: `${place}の名前` }));
  }));
  return element('fieldset', {},
    element('legend', { textContent: '使用機器(使ったものにチェック)' }), element('div', { className: 'field-grid' }, ...items));
}

// ============================================================
// 水槽(4つ)
// ============================================================
function tankSection() {
  return section('水槽(作業槽)', false, [],
    note('使わない水槽は、閉じたままでかまいません。名称と番号は、点検結果の見出しにもなります。'),
    ...values.作業槽.map((_, column) => foldable('fold-tank', column === 0, tankTitle(column),
      pairs(...TANK_FIELDS.map(({ key, label = key, choices, ...options }) => {
        const path = ['作業槽', column, key];
        return field(label, choices ? select(path, choices) : input(path, options));
      })))));
}

// ============================================================
// 点検結果(水槽ごとに18項目)・ポンプ・特記事項
// ============================================================
const JUDGMENT_GUIDE = '〇:良好・異常無し / △:少・要経過観察 / ×:多・処置が必要 / ━━:該当なし(その部品が無い) / ／:対象外\n'
  + '選んだものをもう一度押すと、空欄に戻ります。\n使わない水槽は触らなくてかまいません(空欄のまま出ます)。線を引いて出すときは「この水槽を全部━━」を押します。';

function resultSection() {
  return section('点検結果', false, [emptyCount('all')],
    note(JUDGMENT_GUIDE),
    ...values.作業槽.map((_, column) => foldable('fold-tank', column === 0, [...tankTitle(column), emptyCount(column)],
      tankResults(column))));
}

function tankResults(column) {
  const rows = element('div');
  const draw = () => rows.replaceChildren(...values.点検結果.水槽.map(({ 項目 }, rowIndex) => {
    const path = ['点検結果', '水槽', rowIndex, '結果', column];
    if (!isFreeTextItem(項目)) return judgmentRow(path, 項目, `水槽${column + 1} `);
    return element('label', { className: 'judgment-row field' },
      element('span', { className: 'judgment-name', textContent: 項目 }), input(path, { placeholder: '例: 0.4ppm' }));
  }));
  const fillButton = (value, label) => {
    const button = element('button', { type: 'button', textContent: label });
    button.addEventListener('click', async () => {
      if (!await confirmOverwrite(column, value)) return;
      fillColumn(values, column, value);
      draw();
      refreshCounts();
      onChange();
    });
    return button;
  };
  draw();
  return element('div', {},
    element('div', { className: 'fill-buttons' }, fillButton('〇', 'この水槽を全部〇'), fillButton('━━', 'この水槽を全部━━')),
    note('先に「全部〇」を押して、違う所だけ直すと早く終わります。残留塩素は数値を入れます。'),
    rows);
}

/** 入れてある×や△まで黙って書き換えないよう、違う判定があれば確かめる。 */
async function confirmOverwrite(column, value) {
  const others = judgmentsOverwrittenBy(values, column, value);
  return others.length === 0
    || askConfirm(`${columnHeading(values, column)}に入れてある「${others.join('」「')}」も「${value}」に変わります。よろしいですか？`, '変える');
}

function pumpSection() {
  return section('ポンプ', false, [], ...values.点検結果.ポンプ.flatMap((row, rowIndex) => [0, 2].map((column) => (
    judgmentRow(['点検結果', 'ポンプ', rowIndex, column + 1], row[column], 'ポンプ ')))));
}

function notesSection() {
  return section('特記事項', false, [],
    ...values.点検結果.特記事項.map((_, index) => field(`${index + 1}行目`, input(['点検結果', '特記事項', index], {
      placeholder: index === 0 ? '例: ・受水槽№1のマンホールパッキンが劣化していました。' : '',
    }))),
    field('特記事項の続き(長いとき。改行できます)', bound(element('textarea', { rows: 4 }), ['点検結果', '特記事項の続き'])));
}
