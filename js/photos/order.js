// 写真の並び・空欄の枠・自動入力・「元に戻す」の計算だけを受け持つ(画面には触らない)。
// 規則は PC版 backend\static\js\state.js・cover-date.js・jusuiso-data.js(コミット 2b8352f)と同じ。
// PC版との違いは、今の写真の一覧を自分で持たず、引数で受け取ること(正本は session.js の下書き1つだけにするため)。
// 写真は id で見分ける。

import { FRAMES_PER_PAGE } from '../layout.js';

export const PHOTOS_PER_PAGE = FRAMES_PER_PAGE;
const MAX_UNDO_COUNT = 50;       // 元に戻せる回数の上限(際限なく覚えないため)
const JUSUISO_PAGE_COUNT = 2;    // 受水槽の「報告書」「点検結果」
const BLANK_NAME = '空欄';

// ============================================================
// 空欄の枠
// ============================================================
/**
 * 空欄の枠(写真も説明も無く、枠線だけになる枠)。
 * 文字の項目も空で持つのは、作業区分の候補づくりなど、写真と同じ処理に混ざっても止まらないようにするため。
 */
export function newBlank(id) {
  return {
    id, blank: true, fileName: BLANK_NAME, shotDatetime: '', shotDate: '', date: '', category: '', title: '', details: '',
  };
}

/** 空欄を除いた写真だけ(自動入力・撮影日の確かめは、写真にだけ効かせるため)。 */
export const realPhotos = (photos) => photos.filter((photo) => !photo.blank);

/** いちばん上の写真(空欄は飛ばす)。「1枚目の撮影日・作業区分を全体へ入れる」の「1枚目」はこれ。無ければ null。 */
export const firstRealPhoto = (photos) => photos.find((photo) => !photo.blank) ?? null;

// ============================================================
// 並び
// ============================================================
/**
 * 撮影日時の順に並べた新しい配列。日時の無い写真はその後、空欄はいちばん最後(それぞれの中では元の順のまま)。
 * 空欄は撮影日時が無く、写真のあいだに残すと置いた場所の意味が無くなるため、まとめて最後へ寄せる。
 */
export function sortByShotDatetime(photos) {
  return photos
    .map((photo, index) => ({ photo, index }))
    .sort((a, b) => {
      if (Boolean(a.photo.blank) !== Boolean(b.photo.blank)) return a.photo.blank ? 1 : -1;
      const timeA = a.photo.shotDatetime;
      const timeB = b.photo.shotDatetime;
      if (timeA && timeB && timeA !== timeB) return timeA < timeB ? -1 : 1;
      if (timeA && !timeB) return -1;
      if (!timeA && timeB) return 1;
      return a.index - b.index;
    })
    .map(({ photo }) => photo);
}

/** 1つ動かした新しい配列(from・to は 0 から数える)。番号がおかしいときは、元の並びのまま返す。 */
export function movePhoto(photos, from, to) {
  const result = [...photos];
  const isInside = (index) => Number.isInteger(index) && index >= 0 && index < result.length;
  if (!isInside(from) || !isInside(to)) return result;
  const [photo] = result.splice(from, 1);
  result.splice(to, 0, photo);
  return result;
}

/**
 * つかんだ写真を、目印の写真の前(after なら後ろ)に入れるときの移動先(movePhoto の to)。
 * 同じ場所に戻るとき・もう無い写真のときは null(並べ替えも「元に戻す」の記録もしないように)。
 */
export function dropIndex(ids, movingId, targetId, after) {
  const from = ids.indexOf(movingId);
  const target = ids.indexOf(targetId);
  if (from < 0 || target < 0 || from === target) return null;
  // つかんだ写真を抜くと、それより後ろは1つずつ前へ詰まる
  const to = target + (after ? 1 : 0) - (from < target ? 1 : 0);
  return to === from ? null : to;
}

/** ids の順に並べた新しい配列。ids を控えた後に足した写真は最後に残し、消した写真は飛ばす(重複も消失もさせない)。 */
export function orderByIds(photos, ids) {
  const remaining = new Map(photos.map((photo) => [photo.id, photo]));
  const result = [];
  for (const id of ids) {
    if (!remaining.has(id)) continue;
    result.push(remaining.get(id));
    remaining.delete(id);
  }
  return result.concat(photos.filter((photo) => remaining.has(photo.id)));
}

/** 1つ上の写真(空欄は飛ばす)。「上の写真と同じ」で写す元。無ければ null。 */
export function photoAbove(photos, photo) {
  const index = photos.indexOf(photo);
  return index <= 0 ? null : photos.slice(0, index).findLast((item) => !item.blank) ?? null;
}

/** 1つ下の写真(空欄は飛ばす)。改行キーで次の写真の欄へ移るときの行き先。無ければ null。 */
export function photoBelow(photos, photo) {
  const index = photos.indexOf(photo);
  return index < 0 ? null : photos.slice(index + 1).find((item) => !item.blank) ?? null;
}

/** 移動先の番号の文字を数字にする(全角も可)。1〜count の整数でなければ null。 */
export function parseTargetNumber(text, count) {
  const normalized = text.trim().replace(/[０-９]/g, (digit) => String(digit.charCodeAt(0) - 0xff10));
  if (!/^[0-9]+$/.test(normalized)) return null;
  const number = Number(normalized);
  return Number.isSafeInteger(number) && number >= 1 && number <= count ? number : null;
}

// ============================================================
// 自動入力(渡された写真を書き換え、書き換えた写真の一覧を返す。画面の更新に使う)
// ============================================================
/** 作業区分が空の写真にだけ入れる。手で入れた区分を消さないため、入力済みには触らない。空欄の枠にも入れない。 */
export function fillEmptyCategories(photos, category) {
  const text = (category ?? '').trim();
  if (!text) return [];
  const targets = photos.filter((photo) => !photo.blank && !photo.category.trim());
  targets.forEach((photo) => { photo.category = text; });
  return targets;
}

/** 撮影日が空の写真にだけ入れる。写真から読んだ正しい撮影日を消さないため、日付のある写真には触らない。 */
export function fillEmptyDates(photos, date) {
  if (!date) return [];
  const targets = photos.filter((photo) => !photo.blank && !photo.date);
  targets.forEach((photo) => { photo.date = date; });
  return targets;
}

/** 「全部に反映」で書き換わる写真(区分が空の写真も含む。空欄の枠は含まない)。ここでは書き換えない。 */
export function photosWithDifferentCategory(photos, category) {
  const text = (category ?? '').trim();
  return photos.filter((photo) => !photo.blank && photo.category.trim() !== text);
}

// ============================================================
// 画面に出す数と候補
// ============================================================
/** 撮影日の入っていない写真の番号。番号は空欄も数えた一覧の番号(空欄には日付が要らないので、空欄自身は入れない)。 */
export function missingDateNumbers(photos) {
  return photos.flatMap((photo, index) => (photo.date || photo.blank ? [] : [index + 1]));
}

/** 作業区分の候補: 今入力してある区分 → 前に使った区分 の順(重複なし)。history は store/history.js の形。 */
export function categoryCandidates(photos, history) {
  const texts = [...photos.map((photo) => photo.category), ...(history?.categories ?? [])];
  return [...new Set(texts.map((text) => (text ?? '').trim()).filter(Boolean))];
}

/** 写真のページ数。count には空欄も数えて渡す。 */
export const photoPageCount = (count) => Math.ceil(count / PHOTOS_PER_PAGE);

/** 仕上がりのページ数と内訳(例: 5 と「表紙1＋受水槽2＋写真2」)。 */
export function pageSummary(photoPages, jusuisoEnabled) {
  const parts = ['表紙1'];
  if (jusuisoEnabled) parts.push(`受水槽${JUSUISO_PAGE_COUNT}`);
  if (photoPages > 0) parts.push(`写真${photoPages}`);
  return {
    pages: 1 + (jusuisoEnabled ? JUSUISO_PAGE_COUNT : 0) + photoPages,
    label: parts.length === 1 ? '表紙のみ' : parts.join('＋'),
  };
}

/** 写真に入っている一番早い日付(「着工・竣工」に切り替えたとき、着工日の見当に使う)。無ければ ''。 */
export const earliestPhotoDate = (photos) => photos.map((photo) => photo.date).filter(Boolean).sort()[0] ?? '';

// ============================================================
// 元に戻す
// ============================================================
/** Ctrl+Z・Cmd+Z で「写真の並びを戻す」操作か。入力欄の中では、文字の取り消しをブラウザに任せるので false。 */
export function isUndoKey(event) {
  if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.isComposing) return false;
  if ((event.key ?? '').toLowerCase() !== 'z') return false;
  const tagName = event.target?.tagName;
  return tagName !== 'INPUT' && tagName !== 'TEXTAREA' && !event.target?.isContentEditable;
}

/** 並べ替え・削除・空欄の追加を、新しいものから順に1つずつ戻すための記録。 */
export class UndoHistory {
  #entries = []; // 古い順

  /** 並べ替える直前に呼ぶ。movedId は動かした写真(まとめて並べ替えたときは省く)。 */
  rememberOrder(photos, movedId = null) {
    this.#push({ kind: 'order', ids: photos.map((photo) => photo.id), movedId });
  }

  /** 写真・空欄を外す直前に呼ぶ。元の位置へ戻せるよう、入力内容ごと覚える。 */
  rememberRemoval(photo, index) {
    this.#push({ kind: 'removal', photo, index });
  }

  /** 空欄を足した直後に呼ぶ。 */
  rememberAddition(photo) {
    this.#push({ kind: 'addition', id: photo.id });
  }

  /**
   * 1つ前に戻す。戻せる記録が無ければ null。photos は書き換えず、新しい配列を返す。
   * 同じ場所で離したなど、戻しても何も変わらない記録は飛ばす(押しても何も起きない、を防ぐため)。
   */
  undo(photos) {
    while (this.#entries.length > 0) {
      const undone = revert(this.#entries.pop(), photos);
      if (undone) return undone;
    }
    return null;
  }

  /** 押したら何かが戻るか(戻らない記録だけが残っているときは、ボタンを押せなくするため false)。 */
  canUndo(photos) {
    return this.#entries.some((entry) => revert(entry, photos) !== null);
  }

  clear() {
    this.#entries = [];
  }

  /** 外したままで、まだ戻せる写真の id。ここから消えた写真は二度と戻せないので、中身を忘れてよい(空欄は中身が無いので入れない)。 */
  removedIds() {
    return this.#entries.filter((entry) => entry.kind === 'removal' && !entry.photo.blank).map((entry) => entry.photo.id);
  }

  #push(entry) {
    this.#entries.push(entry);
    if (this.#entries.length > MAX_UNDO_COUNT) this.#entries.shift();
  }
}

/** 記録1つを今の一覧に当てはめた結果。何も変わらないときは null。 */
function revert(entry, photos) {
  if (entry.kind === 'addition') {
    const rest = photos.filter((photo) => photo.id !== entry.id);
    if (rest.length === photos.length) return null; // もう無い(足した後に外したなど)
    return { photos: rest, movedId: null, restored: null, message: '足した空欄を取り消しました。' };
  }
  if (entry.kind === 'removal') {
    const result = [...photos];
    result.splice(Math.min(entry.index, result.length), 0, entry.photo);
    return { photos: result, movedId: entry.photo.id, restored: entry.photo, message: '' };
  }
  const ordered = orderByIds(photos, entry.ids);
  if (ordered.every((photo, index) => photo === photos[index])) return null;
  // 動かした写真が分かるときは、画面がそのカードを光らせるので文は要らない
  return { photos: ordered, movedId: entry.movedId, restored: null, message: entry.movedId ? '' : '並び順を1つ前に戻しました。' };
}
