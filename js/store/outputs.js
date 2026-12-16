// 作ったファイルの控えを、どこまで残すかの決まり(計算だけ。保管庫への出し入れは outputs-db.js)。

/**
 * 新しい順に並べる比べ方。id は保管庫が入れた順に付ける番号。
 * なぜ作った日時で比べないか: iPad の時計を直すと前後が入れ替わり、新しい控えを先に消してしまうため。
 */
export const newestFirst = (one, other) => other.id - one.id;

/** 控え1件が使う大きさ。size は共有するファイルだけの大きさなので、プレビューの絵の分も足す。 */
const storedBytes = ({ size, previewSize = 0 }) => size + previewSize;

/**
 * next を入れるために消す控えの id を、古い順に返す(渡された一覧は書き換えない)。
 * 件数と合計の大きさは next も入れて数える。next は、1件だけで上限を超えていても消さない
 * (いま作ったものが残らないと、控えの意味が無いため)。
 */
export function keepWithinLimits(list, next, { maxCount, maxBytes }) {
  const kept = [...list].sort(newestFirst);
  let totalBytes = kept.reduce((sum, entry) => sum + storedBytes(entry), storedBytes(next));
  const removedIds = [];
  while (kept.length > 0 && (kept.length + 1 > maxCount || totalBytes > maxBytes)) {
    const oldest = kept.pop();
    totalBytes -= storedBytes(oldest);
    removedIds.push(oldest.id);
  }
  return removedIds;
}

/**
 * 下書きを保存する空きを作るために、次に消してよい控えの id(無ければ null)。保存の画面へ渡した物だけを、古い順に選ぶ。
 * まだ渡していない控えは、ほかに残っていないかもしれないので、勝手には消さない。
 */
export function nextToDrop(list) {
  return list.filter((entry) => entry.savedAt).sort(newestFirst).at(-1)?.id ?? null;
}
