// 写真の取り込み(2つの入口)。終わったら、足した分だけを撮影順に並べ、1枚目の作業区分を空欄に入れる。

import { ACCEPT_CHOICES } from '../config.js';
import { boardToCaption, hasBoardText, reviewBoards } from '../photos/board.js';
import { inspectPhoto } from '../photos/metadata.js';
import { sortByShotDatetime } from '../photos/order.js';
import { shrinkPhoto } from '../photos/resize.js';
import { draftChanged, newId, putPhoto, saveNow, session } from '../session.js';
import { runBusy } from './busy.js';
import { addCheckResult, hasCheckResults } from './check-results.js';
import { byId, element, letScreenUpdate } from './dom.js';
import { showMessage } from './messages.js';
import { copyFirstCategoryToAdded, highlightCard, renderPhotoList } from './photo-list.js';

const ENTRANCES = {
  photoApp: { label: '写真アプリから', input: 'input-photo-app', select: 'accept-photo-app' },
  files: { label: 'ファイルから', input: 'input-files', select: 'accept-files' },
};

// ふつうの写真でも出るので、注意(黄色)にはしない。iPad は写真を選ぶ画面の「オプション」がオフだと、黒板の情報を外して渡してくる
const NO_BOARD_NOTE = '黒板の文字は読めませんでした。電子小黒板の写真なのに出たときは、写真を選ぶ画面の「オプション」を変えて選び直してください（やり方は「設定と確認」→「黒板の文字が入らないとき」）。';

export function connectPhotoEntrances() {
  for (const [kind, { label, input, select }] of Object.entries(ENTRANCES)) {
    const choices = ACCEPT_CHOICES[kind];
    const fileInput = byId(input);
    const choiceList = byId(select);
    choiceList.append(...choices.map((choice, index) => element('option', { value: index, textContent: choice.label })));
    const applyChoice = () => { fileInput.accept = choices[choiceList.value].accept; };
    choiceList.addEventListener('change', applyChoice);
    applyChoice();
    document.querySelectorAll(`[data-entrance="${kind}"]`).forEach((button) => {
      button.addEventListener('click', () => fileInput.click());
    });
    fileInput.addEventListener('change', async () => {
      const files = [...fileInput.files];
      const entrance = `${label}(${choices[choiceList.value].label})`;
      if (files.length > 0) await runBusy(() => importPhotos(files, entrance), '', 'import');
      fileInput.value = ''; // 同じ写真をもう一度選んでも動くように
    });
  }
}

async function importPhotos(files, entrance) {
  const failures = [];
  const imported = []; // { fileName, board }
  const previousCount = session.draft.photos.length;
  // メモリ不足で落ちないよう、必ず1枚ずつ順番に処理する
  for (const [index, file] of files.entries()) {
    showMessage(`写真を読み込んでいます… ${index + 1} / ${files.length} 枚（終わるまでお待ちください）`, 'progress');
    await letScreenUpdate();
    try {
      imported.push({ fileName: file.name, board: await importOnePhoto(file, entrance) });
    } catch (error) {
      console.error(error);
      failures.push(`「${file.name}」は取り込めませんでした。${error.message}`);
    }
  }
  const notes = applyBoards(imported);
  const added = arrangeAdded(previousCount);
  if (added.length > 0) highlightCard(added[0].id); // どこに入ったか分かるように
  // 確かめてほしいことがあるときは、読み終わるまで残す
  const kindWithNotes = notes.length > 0 ? 'warning' : 'info';
  const noBoard = imported.length > 0 && !imported.some(({ board }) => hasBoardText(board)) ? [NO_BOARD_NOTE] : [];
  showMessage([`${imported.length}枚を取り込みました。`, ...noBoard, ...notes, ...failures].join('\n'), failures.length > 0 ? 'error' : kindWithNotes);
  await saveNow();
}

/** 足した分だけを撮影順に並べ、1枚目の作業区分を入れる。前からある写真と空欄は動かさない。 */
function arrangeAdded(previousCount) {
  const { photos } = session.draft;
  const added = sortByShotDatetime(photos.slice(previousCount));
  if (added.length === 0) return added;
  session.draft.photos = [...photos.slice(0, previousCount), ...added];
  copyFirstCategoryToAdded(added);
  draftChanged();
  renderPhotoList();
  return added;
}

/** 黒板の工事名を表紙に入れ(空のときだけ)、確かめてほしいことの文を返す。 */
function applyBoards(imported) {
  const { constructionNames } = session.draft;
  const { coverName, notes } = reviewBoards(imported, constructionNames);
  if (coverName) {
    constructionNames[0] = coverName;
    byId('construction-1').value = coverName;
    draftChanged();
  }
  return notes;
}

/** 1枚ごとに保存する(途中でアプリが止まっても、終わった分が残るように)。一覧に出すのは、全部並べ終わってから。 */
async function importOnePhoto(file, entrance) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const result = await inspectPhoto(file, bytes, entrance, {
    ExifReader: window.ExifReader, subtle: window.crypto?.subtle,
  });
  addCheckResult(byId('check-results'), result);
  byId('copy-results').disabled = !hasCheckResults();

  const record = { id: newId(), ...await shrinkPhoto(file) };
  putPhoto(record);
  const { shotDate, shotDatetime } = result;
  session.draft.photos.push({
    id: record.id, blank: false, fileName: file.name, shotDatetime, shotDate, date: shotDate, ...boardToCaption(result.board),
  });
  draftChanged();
  await saveNow();
  return result.board;
}
