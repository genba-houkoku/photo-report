// 写真を調べた結果の表示(開閉できる欄)とコピー。

import { resultToText, segmentLines, xmpState } from '../photos/metadata.js';
import { element, formatBytes } from './dom.js';

const results = []; // 結果は画面を閉じると消える(確かめるためだけのものなので保存しない)

export function addCheckResult(container, result) {
  results.push(result);
  container.append(renderResult(result));
}

export function clearCheckResults(container) {
  results.length = 0;
  container.replaceChildren();
}

export const hasCheckResults = () => results.length > 0;

export async function copyCheckResults() {
  await navigator.clipboard.writeText(results.map(resultToText).join('\n\n'));
}

function renderResult(result) {
  const tagLines = result.tags.map((tag) => `[${tag.group}] ${tag.name}: ${tag.text}`);
  const details = element('details', { className: 'card' },
    element('summary', {
      textContent: `${result.name}(撮影日 ${result.shotDate || '読めず'} / XMP ${xmpState(result)} / 改ざん検知 ${result.hasTamperCheck ? 'あり' : 'なし'})`,
    }),
    definitionList([
      ['選んだ入口', result.entrance],
      ['種類', result.type],
      ['大きさ', `${formatBytes(result.size)}(${result.size}バイト)`],
      ['SHA-256(指紋)', result.sha256 || '計算できませんでした'],
      ['撮影日', result.shotDate ? `${result.shotDate}(${result.shotDateSource})` : '読めませんでした'],
      ['XMP', xmpState(result)],
      ['改ざん検知の区画', result.hasTamperCheck ? 'あり(電子小黒板アプリの写真)' : 'なし'],
    ]),
    ...result.problems.map((problem) => element('p', { className: 'notice warning', textContent: problem })),
    folded(`JPEGの中の区画(${result.jpeg.segments.length}個)`, segmentLines(result.jpeg).join('\n')),
    folded(`読めた付加情報 全部(${tagLines.length}個)`, tagLines.join('\n') || 'なし'));
  if (result.xmp) details.append(folded('XMPの中身', result.xmp));
  return details;
}

function definitionList(rows) {
  return element('dl', {}, ...rows.flatMap(([name, value]) => [
    element('dt', { textContent: name }), element('dd', { textContent: value }),
  ]));
}

function folded(title, text) {
  return element('details', { className: 'folded' },
    element('summary', { textContent: title }), element('pre', { textContent: text }));
}
