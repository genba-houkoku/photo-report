// iPad の中の保管庫(IndexedDB)への出し入れ。外のサーバーには一切送らない。
//   drafts … 入力した文字と写真の並び(1件だけ。鍵は "current"。形は draft.js)と、宛先・作業区分の履歴(鍵は "history")
//            履歴に別の入れ物を作らないのは、保管庫の版を上げることになり、更新の失敗の元が増えるため
//            と、最後に保存した画面の目印(鍵は "stamp")
//   photos … 縮小した写真(元の写真は保存しない)

import { DATABASE_NAME, DATABASE_VERSION } from '../config.js';
import { readHistory } from './history.js';
import { dropHandedOverOutput } from './outputs-db.js';

const DRAFT_KEY = 'current';
const HISTORY_KEY = 'history';
const STAMP_KEY = 'stamp';
const CONFLICT_ERROR = 'DraftConflictError';

let databasePromise = null;
let saveQueue = Promise.resolve();
// この画面が最後に読み書きしたときの目印。保管庫の目印と違えば、別の画面(Safariの別のタブなど)が先に保存している
let knownStamp = null;

function openDatabase() {
  databasePromise ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('drafts');
      request.result.createObjectStore('photos', { keyPath: 'id' });
    };
    request.onsuccess = () => {
      // 別の画面で新しい版が開かれたとき、こちらが邪魔をしないように閉じる
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('このアプリが別の画面でも開いています。ほかの画面を閉じてください。'));
  }).catch((error) => {
    databasePromise = null; // 次の保存で開き直せるようにする
    throw error;
  });
  return databasePromise;
}

/** 保管庫への書き込みを1つのまとまりとして行う(途中で失敗したら全部なかったことになる)。 */
async function runTransaction(mode, work) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(['drafts', 'photos'], mode);
    let cancelReason = null;
    const cancel = (reason) => {
      cancelReason = reason;
      transaction.abort();
    };
    let requests;
    try {
      requests = work(transaction.objectStore('drafts'), transaction.objectStore('photos'), cancel);
    } catch (error) {
      transaction.abort(); // 取り消さないと、失敗する前に頼んだ分(写真の削除など)だけが確定してしまう
      reject(error);
      return;
    }
    transaction.oncomplete = () => resolve(requests);
    // 失敗すると必ず取り消しになるので、知らせはここ1か所で受ける(onerror では、自分で取り消したときの原因が分からない)
    transaction.onabort = () => reject(cancelReason ?? transaction.error ?? new Error('保存が途中で止まりました。'));
  });
}

/** 前の保存が終わってから次を始める(古い内容が新しい内容を上書きしないように)。 */
function enqueue(task) {
  const result = saveQueue.then(task);
  saveQueue = result.catch(() => {}); // 失敗は呼び出し側が受け取って画面に出す。列だけは止めない
  return result;
}

export async function loadDraft() {
  const result = await runTransaction('readonly', (drafts, photos) => ({
    draft: drafts.get(DRAFT_KEY), photos: photos.getAll(), stamp: drafts.get(STAMP_KEY),
  }));
  knownStamp = result.stamp.result ?? null;
  return { draft: result.draft.result ?? null, photos: result.photos.result };
}

/**
 * 下書き・まだ保存していない写真・消した写真を、必ず1つのまとまりで保存する
 * (一部だけ残ると、開き直したとき、説明だけあって写真が無い状態になるため)。
 * 別の画面が先に保存していたら、何も書かずに失敗させる(古い画面の入力で、新しい報告書を上書きしないため)。
 * 容量が足りなければ、保存の画面へ渡し済みの控えを古い順に消して、やり直す。戻り値は、そのために消した控えの数(それでも失敗したら、エラーの droppedCount に入れる)。
 */
export function saveDraft(draft, newPhotos = [], deletedPhotoIds = []) {
  const copy = structuredClone(draft); // 待っているあいだに入力が変わっても混ざらないように
  // やり直しも同じ順番の中で行う。列の外でやり直すと、あとから来た新しい入力を、古い入力で上書きしてしまう
  return enqueue(async () => {
    for (let droppedCount = 0; ; droppedCount += 1) {
      try {
        await writeDraft(copy, newPhotos, deletedPhotoIds);
        return droppedCount;
      } catch (error) {
        if (error?.name !== 'QuotaExceededError' || !await makeRoom()) throw Object.assign(error, { droppedCount });
      }
    }
  });
}

/** 控えを1件消して空きを作る。消せなければ false(知らせるのは、元の容量不足のほう)。 */
async function makeRoom() {
  try {
    return await dropHandedOverOutput();
  } catch (error) {
    console.error(error);
    return false;
  }
}

async function writeDraft(copy, newPhotos, deletedPhotoIds) {
  const nextStamp = `${Date.now()}-${Math.random()}`;
  await runTransaction('readwrite', (drafts, photos, cancel) => {
    const stampRequest = drafts.get(STAMP_KEY);
    stampRequest.onsuccess = () => {
      if ((stampRequest.result ?? null) !== knownStamp) {
        cancel(Object.assign(new Error('別の画面で入力が変わっています。'), { name: CONFLICT_ERROR }));
        return;
      }
      try {
        deletedPhotoIds.forEach((id) => photos.delete(id)); // 先に消して、空きを作ってから入れる
        newPhotos.forEach((photo) => photos.put(photo));
        drafts.put(copy, DRAFT_KEY);
        drafts.put(nextStamp, STAMP_KEY);
      } catch (error) {
        cancel(error); // ここでの失敗は自動では伝わらないので、原因を渡して全部取り消す
      }
    };
  });
  knownStamp = nextStamp; // 保存が確かに終わってから覚える
}

/** 宛先・作業区分の履歴を読む(無ければ空の履歴)。履歴は無くても困らないので、失敗しても呼ぶ側は作業を止めないこと。 */
export async function loadHistory() {
  const { history } = await runTransaction('readonly', (drafts) => ({ history: drafts.get(HISTORY_KEY) }));
  return readHistory(history.result);
}

/** 履歴を保存する。下書きの保存と同じ列に並ばせる。 */
export function saveHistory(history) {
  const copy = structuredClone(history);
  return enqueue(() => runTransaction('readwrite', (drafts) => { drafts.put(copy, HISTORY_KEY); }));
}

/** 保存の失敗を、利用者が次に何をすればよいか分かる文にする。 */
export function saveErrorMessage(error) {
  if (error?.name === CONFLICT_ERROR) {
    return '別の画面(Safariの別のタブなど)で入力が変わったため、この画面の入力は保存していません。'
      + 'この画面を閉じて開き直すと、新しいほうの続きから使えます(この画面だけに書いた内容は残りません)。';
  }
  if (error?.name === 'QuotaExceededError') {
    return 'iPadの空き容量が足りないため保存できませんでした。「前に作った報告書」の要らない控えか、不要な写真や動画を消してから、もう一度入力してください。';
  }
  return `保存できませんでした。このまま閉じると入力が消えます。先にExcelやPDFを作り、「保存する」で渡してください(${error?.message ?? error})。`;
}
