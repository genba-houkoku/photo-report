// 日付の確かめと、和暦(令和)への変換。規則は PC版 backend\app\date_utils.py と同じ。

const REIWA_START = '2019-05-01';
const REIWA_YEAR_OFFSET = 2018; // 令和1年 = 2019年

/** "2026-09-02"("2026/9/2" も可)を { year, month, day, iso } にする。だめなら利用者向けのエラーを出す。 */
export function parseDate(value, itemName = '日付') {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) throw new Error(`${itemName}が入力されていません。`);
  const match = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(text);
  if (!match) throw new Error(`${itemName}の形が正しくありません(入力: 「${text}」)。`);
  const [year, month, day] = match.slice(1).map(Number);
  // UTC で組み立てて読み戻す(2月30日のような無い日は、別の日にずれるので見つかる)
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    throw new Error(`${itemName}に存在しない日付が入っています(入力: 「${text}」)。`);
  }
  const iso = `${match[1]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  if (iso < REIWA_START) {
    throw new Error(`${itemName}が令和より前の日付です(入力: 「${text}」)。日付を確認してください。`);
  }
  return { year, month, day, iso };
}

function warekiParts(value, itemName) {
  const { year, month, day } = parseDate(value, itemName);
  const reiwaYear = year - REIWA_YEAR_OFFSET;
  return { yearText: reiwaYear === 1 ? '元' : String(reiwaYear), month, day };
}

/** 「令和8年9月2日」の形にする(数字は半角・ゼロ埋めなし。1年目は元年)。 */
export function toWareki(value, itemName = '日付') {
  const { yearText, month, day } = warekiParts(value, itemName);
  return `令和${yearText}年${month}月${day}日`;
}

/** 「令和 8 年 10 月 10 日」の形にする。受水槽の報告書ページの見本は、数字の前後に半角の空きが入っているため。 */
export function toWarekiSpaced(value, itemName = '日付') {
  const { yearText, month, day } = warekiParts(value, itemName);
  return `令和 ${yearText} 年 ${month} 月 ${day} 日`;
}
