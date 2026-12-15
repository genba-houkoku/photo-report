// iPad の中の保管庫(IndexedDB)への出し入れ。外のサーバーには一切送らない。
//   drafts … 入力した文字と写真の並び(1件だけ。鍵は "current")
//   photos … 縮小した写真(元の写真は保存しない)

import { DATABASE_NAME, DATABASE_VERSION } from '../config.js';

const DRAFT_KEY = 'current';
export const DRAFT_FORMAT = 1; // 下書きの形を変えるときは上げて、古い形を直す処理を足す

let databasePromise = null;
let saveQueue = Promise.resolve();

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
    let requests;
    try {
      requests = work(transaction.objectStore('drafts'), transaction.objectStore('photos'));
    } catch (error) {
      transaction.abort(); // 取り消さないと、失敗する前に頼んだ分(写真の削除など)だけが確定してしまう
      reject(error);
      return;
    }
    transaction.oncomplete = () => resolve(requests);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error ?? new Error('保存が途中で止まりました。'));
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
    draft: drafts.get(DRAFT_KEY), photos: photos.getAll(),
  }));
  return { draft: result.draft.result ?? null, photos: result.photos.result };
}

/**
 * 下書き・まだ保存していない写真・消した写真を、必ず1つのまとまりで保存する
 * (一部だけ残ると、開き直したとき、説明だけあって写真が無い状態になるため)。
 */
export function saveDraft(draft, newPhotos = [], deletedPhotoIds = []) {
  const copy = structuredClone(draft); // 待っているあいだに入力が変わっても混ざらないように
  return enqueue(() => runTransaction('readwrite', (drafts, photos) => {
    deletedPhotoIds.forEach((id) => photos.delete(id)); // 先に消して、空きを作ってから入れる
    newPhotos.forEach((photo) => photos.put(photo));
    drafts.put(copy, DRAFT_KEY);
  }));
}

/** 保存の失敗を、利用者が次に何をすればよいか分かる文にする。 */
export function saveErrorMessage(error) {
  if (error?.name === 'QuotaExceededError') {
    return 'iPadの空き容量が足りないため保存できませんでした。不要な写真や動画を消してから、もう一度入力してください。';
  }
  return `保存できませんでした。このまま閉じると入力が消えます。先にExcelやPDFを作って共有してください(${error?.message ?? error})。`;
}
