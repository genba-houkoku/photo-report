// 前に使った宛先・作業区分の履歴(計算だけ。保管庫への出し入れは db.js)。
// 順番・重複・件数の決まりは PC版 backend\app\web\history_store.py(コミット 2b8352f)と同じ。
//   recipients … 宛先の履歴(新しい順)。宛先1を選ぶと宛先2も一緒に入れるため、2行を組で持つ
//   categories … 作業区分の履歴(新しい順)

const RECIPIENT_LIMIT = 10;
const CATEGORY_LIMIT = 20;

export const blankHistory = () => ({ recipients: [], categories: [] });

const textsOf = (value) => (Array.isArray(value) ? value.filter((item) => typeof item === 'string') : []);
const pairOf = (lines) => [...lines, '', ''].slice(0, 2);

/** 保管庫にあった履歴を決まった形にそろえる。一部が壊れていても、使える所は使う(履歴は入力を楽にするおまけなので止めない)。 */
export function readHistory(saved) {
  const recipients = Array.isArray(saved?.recipients) ? saved.recipients.map(textsOf) : [];
  return {
    recipients: recipients.filter((lines) => lines[0]?.trim()).map(pairOf).slice(0, RECIPIENT_LIMIT),
    categories: textsOf(saved?.categories).filter((text) => text.trim()).slice(0, CATEGORY_LIMIT),
  };
}

/** 新しいものを先頭に入れ、後ろにある同じものを消す。 */
function moveToFront(items, newItem, limit) {
  const key = JSON.stringify(newItem); // 宛先は2行の組なので、中身で比べる
  return [newItem, ...items.filter((item) => JSON.stringify(item) !== key)].slice(0, limit);
}

/**
 * 使った宛先と作業区分を覚えた、新しい履歴を返す(渡された履歴は書き換えない)。
 * 呼ぶのは報告書ができたときだけにする(打ち間違えた途中の宛先まで残ると、候補が選びにくくなるため)。
 * categories は写真の並び順で渡す(空欄の枠は渡さない)。
 */
export function rememberUsed(history, { recipientLines, categories }) {
  const next = readHistory(history);
  const lines = pairOf(recipientLines.map((line) => line.trim()));
  if (lines[0]) next.recipients = moveToFront(next.recipients, lines, RECIPIENT_LIMIT);
  // 後ろの写真の区分から入れると、最初の写真の区分がいちばん先頭に来る
  for (const category of categories.map((text) => (text ?? '').trim()).filter(Boolean).reverse()) {
    next.categories = moveToFront(next.categories, category, CATEGORY_LIMIT);
  }
  return next;
}
