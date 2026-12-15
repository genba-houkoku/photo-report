// 画面の部品を作る小さな道具。文字は必ず textContent で入れる
// (写真の名前や付加情報に、画面を壊す文字が入っていても、ただの文字として出すため)。

export const byId = (id) => document.getElementById(id);

/** 部品を作る。properties は要素の項目、children は文字か部品。 */
export function element(tagName, properties = {}, ...children) {
  const node = Object.assign(document.createElement(tagName), properties);
  node.append(...children);
  return node;
}

/** 帯のお知らせを出す(文が空なら隠す)。 */
export function showNotice(node, message) {
  node.textContent = message;
  node.hidden = !message;
}

/** 重い処理の前に、画面の書き換え(「作っています」など)を先に反映させる。 */
export const letScreenUpdate = () => new Promise((resolve) => { setTimeout(resolve, 30); });

export function formatBytes(size) {
  if (size < 1024) return `${size}バイト`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(0)}KB`;
  if (size < 1024 ** 3) return `${(size / 1024 ** 2).toFixed(1)}MB`;
  return `${(size / 1024 ** 3).toFixed(1)}GB`;
}
