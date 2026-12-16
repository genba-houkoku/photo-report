// PDF の全画面プレビュー。全ページを縦に流し、押した所を2倍に拡大する。
// ページの絵は大きいので、見えている所とその前後の1画面分だけを持つ(60枚の報告書でも iPad が落ちないように)。

import { byId, element } from './dom.js';
import { rememberPlace } from './place.js';
import { buildSaveButton } from './save-button.js';

let papers = new Map();  // ページの部品 → { jpeg, url }。url は絵を出しているあいだだけ入る
let observers = [];
let topPlace = null;     // 画面の上端に見えている所 { paper, ratio }
let boxWidth = 0;
let returnToPlace = () => {}; // 開く前に見ていた所へ、裏の画面を戻す

export function connectPreview() {
  const dialog = byId('preview-dialog');
  byId('preview-close').addEventListener('click', () => dialog.close());
  byId('preview-scroll').addEventListener('scroll', rememberTopPlace, { passive: true });
  dialog.addEventListener('close', () => { // Esc で閉じたときもここに来る
    if (dialog.open) return; // 閉じた知らせは少し遅れて届く。すぐ開き直したときに、新しい中身を片付けないように
    release();
    returnToPlace();
  });
}

/**
 *   closeLabel   … 作った直後は「直す」、控えや見本は「閉じる」
 *   notes        … 帯の下に足す部品(控えに残せなかった知らせなど)
 *   onHandedOver … 共有シートへ渡せたとき
 *   onStartNext  … 「続けて別の報告書を作る」を押したとき。null ならボタンを出さない
 *   goBack       … 閉じたときに裏の画面を戻す関数(rememberPlace の戻り値)。開く直前に画面を変えたときは、変える前の物を渡す
 */
export function openPreview({ file, previewPages, pagesText, closeLabel, warnings = [], notes = [], onHandedOver, onStartNext = null, goBack = rememberPlace() }) {
  const dialog = byId('preview-dialog');
  release();
  returnToPlace = goBack;

  byId('preview-file-name').textContent = file.name;
  byId('preview-pages-text').replaceChildren(element('span', { textContent: pagesText }),
    ...(previewPages.length > 0 ? [' ', element('span', { textContent: 'ページを押すと大きくなります' })] : []));
  byId('preview-close').textContent = closeLabel;

  const startNext = element('button', { type: 'button', className: 'button outline', textContent: '続けて別の報告書を作る', hidden: true });
  startNext.addEventListener('click', () => {
    dialog.close();
    onStartNext();
  });
  const { button, message } = buildSaveButton({
    readyFile: () => file,
    onHandedOver: () => {
      startNext.hidden = !onStartNext; // 保存より先に押されないよう、渡せてから出す
      onHandedOver();
    },
  });
  // 開くたびに作り直すので、前に開いた分の共有の結果が遅れて届いても、今の画面には出ない
  byId('preview-save').replaceChildren(button);
  byId('preview-notices').replaceChildren(message, startNext, ...notes,
    ...(warnings.length > 0 ? [element('div', { className: 'warning-box', textContent: warnings.join('\n') })] : []));

  byId('preview-pages').replaceChildren(...(previewPages.length > 0
    ? previewPages.map((page, index) => buildPage(page, `${index + 1} / ${previewPages.length}ページ`))
    : [element('p', { className: 'preview-empty', textContent: 'プレビューの絵がありません。\n保存して開くと見られます。' })]));
  dialog.showModal();
  byId('preview-scroll').scrollTo({ top: 0, left: 0 });
  watchPages();
  button.focus({ preventScroll: true }); // 次にすることを選んでおく
}

/** 絵のメモリを全部返す。開け閉めを繰り返しても増え続けないように、開く前にも閉じた後にも呼ぶ。 */
function release() {
  observers.forEach((observer) => observer.disconnect());
  observers = [];
  papers.forEach((_page, paper) => hidePicture(paper));
  papers = new Map();
  topPlace = null;
  byId('preview-pages').classList.remove('zoomed');
  // ボタンと知らせはファイルの中身を、ページは絵の中身を持っているので、まとめて手放す
  for (const id of ['preview-pages', 'preview-save', 'preview-notices']) byId(id).replaceChildren();
}

// ============================================================
// ページの絵
// ============================================================
function buildPage({ jpeg, width, height }, label) {
  const paper = element('button', { type: 'button', className: 'preview-paper' });
  paper.setAttribute('aria-label', `${label}。押すと大きくなり、もう一度押すと戻ります`);
  paper.style.aspectRatio = `${width} / ${height}`; // 絵を出し入れしても、ページの位置がずれないように
  paper.addEventListener('click', (event) => toggleZoom(paper, event));
  papers.set(paper, { jpeg, url: '' });
  return element('figure', { className: 'preview-page' }, paper, element('figcaption', { textContent: label }));
}

function watchPages() {
  const box = byId('preview-scroll');
  const nearby = new IntersectionObserver((entries) => entries.forEach(({ target, isIntersecting }) => {
    if (isIntersecting) showPicture(target);
    else hidePicture(target);
  }), { root: box, rootMargin: '100% 0px' });
  papers.forEach((_page, paper) => nearby.observe(paper));

  // iPad を回すとページの大きさが変わるので、見ていた所まで戻す
  boxWidth = box.clientWidth;
  const size = new ResizeObserver(() => {
    if (box.clientWidth === boxWidth) return;
    boxWidth = box.clientWidth;
    if (!topPlace) return;
    const rect = topPlace.paper.getBoundingClientRect();
    box.scrollTop += rect.top + topPlace.ratio * rect.height - box.getBoundingClientRect().top;
  });
  size.observe(box);
  observers = [nearby, size];
  rememberTopPlace();
}

function rememberTopPlace() {
  const { top } = byId('preview-scroll').getBoundingClientRect();
  for (const paper of papers.keys()) {
    const rect = paper.getBoundingClientRect();
    if (rect.bottom <= top) continue;
    topPlace = { paper, ratio: (top - rect.top) / rect.height };
    return;
  }
}

function showPicture(paper) {
  const page = papers.get(paper);
  if (!page || page.url) return;
  page.url = URL.createObjectURL(new Blob([page.jpeg], { type: 'image/jpeg' }));
  const image = element('img', { alt: '', decoding: 'async', draggable: false, src: page.url });
  image.addEventListener('error', () => {
    if (image.isConnected) paper.replaceChildren(element('span', { textContent: 'このページの絵を出せませんでした。保存して開くと見られます。' }));
  });
  paper.replaceChildren(image);
}

function hidePicture(paper) {
  const page = papers.get(paper);
  if (!page?.url) return;
  paper.querySelector('img')?.removeAttribute('src'); // 広げた絵のメモリを、すぐ返すように
  paper.replaceChildren();
  URL.revokeObjectURL(page.url);
  page.url = '';
}

/** 2倍にする・戻す。押した所が、指の下から動かないようにする。 */
function toggleZoom(paper, event) {
  const box = byId('preview-scroll');
  const before = paper.getBoundingClientRect();
  // キーボードで押したときは場所が無いので、ページの真ん中にする
  const isPointer = event.detail > 0;
  const x = isPointer ? event.clientX : before.left + before.width / 2;
  const y = isPointer ? event.clientY : before.top + before.height / 2;
  const ratioX = (x - before.left) / before.width;
  const ratioY = (y - before.top) / before.height;
  byId('preview-pages').classList.toggle('zoomed');
  const after = paper.getBoundingClientRect();
  box.scrollLeft += after.left + ratioX * after.width - x;
  box.scrollTop += after.top + ratioY * after.height - y;
}
