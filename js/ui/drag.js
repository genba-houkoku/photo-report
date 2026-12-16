// つかむ・動かす・離す・やめる、端での自動スクロール、指のそばの小さな札。写真カードと「一覧で並べ替え」の両方から使う。
// ブラウザの標準のドラッグは指だと始めにくく、長押しのメニューとも重なるので、Pointer Events だけで作る。
// 下書きには触らない。「どれを・どこへ」だけを渡し、並べ替えるのは呼ぶ側。

import { isWorking, onWorkChanged } from './busy.js';
import { element } from './dom.js';

const START_DISTANCE_PX = 8;  // これだけ動くまでは始めない(押しただけで並びが変わらないように)
const SCROLL_EDGE_PX = 60;    // 上下の端から、この範囲に入ると自動で流れる
const MAX_FRAME_MS = 50;      // 画面の描き直しが遅れたときに、一度に流れすぎないように
const GHOST_GAP_PX = 26;      // 札と指のあいだ(近いと、札まで指で隠れる)
const SCREEN_MARGIN_PX = 4;

// つかんでいる1件だけを持つ(同時に2つは動かせない)。離す・やめるで必ず null に戻す
let active = null;

onWorkChanged(() => { if (isWorking()) cancelDrag(); }); // 取り込みや作成の途中で並びが変わらないように

/**
 * つかむ所。指で縦に流す動きと取り合わないよう、ここだけ touch-action: none にする(css/sort.css)。
 * キーボードでは使えないので、押せるボタンには見せず、番号での移動を案内する。
 */
export function buildDragHandle(label, ...texts) {
  const handle = element('div', { className: 'drag-handle' },
    element('span', { className: 'dots' }), ...texts.map((textContent) => element('span', { textContent })));
  handle.setAttribute('role', 'img');
  handle.setAttribute('aria-label', label);
  // iPad は長押しで拡大鏡や文字の選択を出す。CSS だけでは止まらないことがあるので、触った時点で標準の動きを止める
  handle.addEventListener('touchstart', stopDefault, { passive: false });
  handle.addEventListener('contextmenu', stopDefault);
  return handle;
}

/**
 * root の中の部品(data-id を持つもの)を、つかんで動かせるようにする。options:
 *   itemOf(event)             つかんだ部品。つかむ所でなければ null
 *   onStart()                 動かし始めたとき(省いてよい)
 *   scrollArea()              { top, bottom, left, right, scrollBy(px) } = 見えている範囲と、流し方
 *   scrollSpeed               自動で流れる速さ(px/ミリ秒)
 *   findTarget(pointer, item) { item: 目印の部品, after: その後ろか } か null(そこには入らない)
 *   onDrop(id, targetId, after)
 */
export function enableDrag(root, options) {
  root.addEventListener('pointerdown', (event) => press(event, options));
}

/** 並びを変えずにやめる。つかんでいなければ何もしない。 */
export const cancelDrag = () => finish(false);

// ============================================================
// つかむ・動かす・離す
// ============================================================
function press(event, options) {
  // 2本目の指は isPrimary が false。指とペンのように種類が違うとどちらも true になるので、active も見る
  if (active || isWorking() || !event.isPrimary || event.button !== 0) return;
  const item = options.itemOf(event);
  if (!item) return;
  const listeners = new AbortController(); // 終わったときに、足した受け取りをまとめて外すため
  const pointer = { x: event.clientX, y: event.clientY };
  active = {
    item, options, listeners, pointer, start: pointer, pointerId: event.pointerId,
    isMoving: false, ghost: null, target: null, frame: 0, lastTime: null, heldY: pointer.y,
  };
  event.target.setPointerCapture(event.pointerId); // 上の帯や画面の外へ出ても、動きを受け取り続けるため

  const listen = (type, handler) => window.addEventListener(type, handler, { capture: true, passive: false, signal: listeners.signal });
  const onlyThisPointer = (handler) => (next) => { if (next.pointerId === active?.pointerId) handler(next); };
  listen('pointermove', onlyThisPointer(move));
  listen('pointerup', onlyThisPointer((next) => {
    active.pointer = { x: next.clientX, y: next.clientY };
    finish(true);
  }));
  listen('pointercancel', onlyThisPointer(cancelDrag));
  listen('lostpointercapture', onlyThisPointer(cancelDrag));
  listen('visibilitychange', () => { if (document.hidden) cancelDrag(); });
  listen('keydown', handleKey);
  // つかんでいるあいだの2本目の指で、画面が流れる・広がる・ほかのボタンが押されるのを防ぐ
  for (const type of ['touchstart', 'touchmove', 'selectstart', 'contextmenu']) listen(type, stopDefault);
}

function stopDefault(event) {
  if (event.cancelable) event.preventDefault();
}

function move(event) {
  // 窓の外でボタンを離したマウスは、離した知らせが届かないことがある
  if (event.pointerType === 'mouse' && event.buttons === 0) {
    cancelDrag();
    return;
  }
  active.pointer = { x: event.clientX, y: event.clientY };
  if (!active.isMoving) {
    const { start, pointer } = active;
    if (Math.hypot(pointer.x - start.x, pointer.y - start.y) < START_DISTANCE_PX) return;
    startMoving();
  }
  placeGhost();
}

function startMoving() {
  const { item, options } = active;
  options.onStart?.();
  if (!active) return; // 打ちかけの欄を確定させたら、別の作業が始まった
  active.isMoving = true;
  item.classList.remove('flash');
  item.classList.add('dragging');
  document.body.classList.add('dragging-now');
  active.ghost = buildGhost(item);
  (item.closest('dialog') ?? document.body).append(active.ghost); // 小窓の外に置くと、小窓の裏に隠れる
  active.frame = requestAnimationFrame(follow);
}

/** 動かしている途中のキー操作。Esc はやめる。ほかは、並びの途中で一覧が変わらないように受け付けない。 */
function handleKey(event) {
  if (!active.isMoving) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (event.key === 'Escape') cancelDrag();
}

function finish(isDropped) {
  if (!active) return;
  const { item, options, pointer, isMoving, listeners, ghost, frame } = active;
  // 自動で流れた直後でも、離した瞬間の場所に入れるため計算し直す
  const target = isDropped && isMoving ? options.findTarget(pointer, item) : null;
  // 並べ替えより先に片付ける。どの終わり方でも、線・札・薄い表示・自動スクロールを残さないため
  listeners.abort();
  cancelAnimationFrame(frame);
  if (isMoving) showTarget(null);
  ghost?.remove();
  item.classList.remove('dragging');
  document.body.classList.remove('dragging-now');
  active = null;
  if (target) options.onDrop(item.dataset.id, target.item.dataset.id, target.after);
}

// ============================================================
// 動かしているあいだの表示
// ============================================================
/** 描き直しごとに動かす。指を端で止めていても流れ続け、流れて下の写真が変わっても線がついてくるように。 */
function follow(time) {
  const { item, options, pointer, lastTime } = active;
  if (!item.isConnected) { // つかんだ写真が、ほかの操作で一覧から無くなった
    cancelDrag();
    return;
  }
  active.lastTime = time;
  scrollAtEdge(Math.min(time - (lastTime ?? time), MAX_FRAME_MS) * options.scrollSpeed);
  showTarget(options.findTarget(pointer, item));
  active.frame = requestAnimationFrame(follow);
}

function scrollAtEdge(distance) {
  const { options, pointer, heldY } = active;
  const area = options.scrollArea();
  // 横に外れた所(2列のときの左の列など)は、離しても入らない場所なので流さない
  const isBeside = pointer.x < area.left || pointer.x > area.right;
  let direction = 0;
  if (isBeside) direction = 0;
  else if (pointer.y < area.top + SCROLL_EDGE_PX) direction = -1;
  else if (pointer.y > area.bottom - SCROLL_EDGE_PX) direction = 1;
  if (direction === 0) active.heldY = null;
  // はじめから端にある写真は、つかんだだけで流れ出すと狙いが外れる。端へ向けて動かすか、一度端を離れるまでは流さない
  const isHeldAtEdge = active.heldY !== null && direction * (pointer.y - heldY) < START_DISTANCE_PX;
  if (direction !== 0 && !isHeldAtEdge) area.scrollBy(direction * distance);
}

/** 入る場所の青い線と、札の行き先。背の高いカードでは線が画面の外になることがあるので、文字でも出す。 */
function showTarget(target) {
  const previous = active.target;
  if (previous?.item === target?.item && previous?.after === target?.after) return;
  previous?.item.classList.remove('drop-before', 'drop-after');
  target?.item.classList.add(target.after ? 'drop-after' : 'drop-before');
  active.target = target;
  active.ghost.querySelector('.drag-ghost-place').textContent = target ? `${numberOf(target.item)}番の${target.after ? '後ろ' : '前'}へ` : '';
}

const numberOf = (item) => item.querySelector('.number-badge, .sort-number').textContent;

/** 指で隠れるので、つかんだ写真の番号と小さな写真を、指の少し上に出す。 */
function buildGhost(item) {
  const image = item.querySelector('img[src]');
  const emptyLabel = item.matches('.blank-card, .blank-tile') ? '空欄' : '写真なし';
  const ghost = element('div', { className: 'drag-ghost' },
    image ? element('img', { src: image.src, alt: '', draggable: false }) : element('span', { className: 'drag-ghost-empty', textContent: emptyLabel }),
    element('div', {}, element('strong', { textContent: `${numberOf(item)}番` }), element('span', { className: 'drag-ghost-place' })));
  ghost.setAttribute('aria-hidden', 'true');
  return ghost;
}

function placeGhost() {
  if (!active?.ghost) return;
  const { ghost, pointer } = active;
  const { offsetWidth: width, offsetHeight: height } = ghost;
  let left = pointer.x - width / 2;
  let top = pointer.y - GHOST_GAP_PX - height;
  if (top < SCREEN_MARGIN_PX) { // 画面の上の端では指の上に置けないので、広いほうの横へよける
    top = SCREEN_MARGIN_PX;
    left = pointer.x < window.innerWidth / 2 ? pointer.x + GHOST_GAP_PX * 2 : pointer.x - GHOST_GAP_PX * 2 - width;
  }
  left = Math.min(Math.max(left, SCREEN_MARGIN_PX), window.innerWidth - width - SCREEN_MARGIN_PX);
  ghost.style.transform = `translate(${left}px, ${top}px)`;
}

// ============================================================
// 入る場所を探す道具
// ============================================================
export const isInside = ({ x, y }, { left, right, top, bottom }) => x >= left && x <= right && y >= top && y <= bottom;

/** 指の下の部品。すき間や見出しの上なら、中心がいちばん近い部品(すき間で離しても入るように)。無ければ null。 */
export function itemAt(pointer, items) {
  let nearest = null;
  let nearestDistance = Infinity;
  for (const item of items) {
    const rect = item.getBoundingClientRect();
    if (isInside(pointer, rect)) return item;
    const distance = Math.hypot(pointer.x - (rect.left + rect.right) / 2, pointer.y - (rect.top + rect.bottom) / 2);
    if (distance < nearestDistance) [nearest, nearestDistance] = [item, distance];
  }
  return nearest;
}
