// 作ったファイルの控えの保管庫(IndexedDB)への出し入れ。外のサーバーには一切送らない。
//   list  … 一覧だけ。1件 = { id, kind, fileName, pagesText, size, previewSize, pageCount, createdAt, savedAt }
//   files … 中身。1件 = { id, bytes, previewPages: [{ jpeg, width, height }] }
// 入れ物を分けるのは、一覧を出すたびに大きな中身を読まないため。
// 下書き(db.js)と別の保管庫にするのは、控えの容量不足や故障に、下書きの保存を巻き込まないため。
//
// どの関数も、保管庫が開けない・返事をしない・容量が足りないときは、決まった時間のうちに失敗する。
// 失敗の message は、そのまま画面に出せる日本語にしてある。

import {
  OUTPUTS_DATABASE_NAME, OUTPUTS_DATABASE_VERSION, OUTPUTS_MAX_BYTES, OUTPUTS_MAX_COUNT, OUTPUTS_TIMEOUT_MS,
} from '../config.js';
import { keepWithinLimits, newestFirst, nextToDrop } from './outputs.js';

const STORE_NAMES = ['list', 'files'];
let databasePromise = null;

// ============================================================
// 画面から使う関数
// ============================================================
/**
 * 控えを1件入れ、入れた一覧の1件を返す。決まり(件数・合計の大きさ)を超えた古い控えは、同じまとまりで消す。
 * bytes は Uint8Array でも ArrayBuffer でもよい。previewPages は buildPdf の戻り値のまま(Excel は [])。
 * 戻り値の id は番号、createdAt と savedAt は Date.now() の数字(savedAt は、まだ渡していなければ null)。
 * size は共有するファイルの大きさ。pageCount はプレビューの絵の枚数(0 ならプレビューは出せない)。
 */
export async function saveOutput({ kind, fileName, pagesText, bytes, previewPages = [] }) {
  // Blob ではなく ArrayBuffer で入れる(古い iPadOS では、保管した Blob が読めなくなる報告があるため)
  const files = {
    bytes: toArrayBuffer(bytes),
    previewPages: previewPages.map(({ jpeg, width, height }) => ({ jpeg: toArrayBuffer(jpeg), width, height })),
  };
  const entry = {
    kind, fileName, pagesText,
    size: files.bytes.byteLength,
    previewSize: files.previewPages.reduce((sum, page) => sum + page.jpeg.byteLength, 0),
    pageCount: files.previewPages.length,
    createdAt: Date.now(),
    savedAt: null,
  };
  return runTransaction('readwrite', (stores, done) => {
    // 一覧を読む所から入れ終わるまでを1つのまとまりにする。2つのタブで同時に入れても、件数を数え間違えない
    whenDone(stores.list.getAll(), (list) => {
      const limits = { maxCount: OUTPUTS_MAX_COUNT, maxBytes: OUTPUTS_MAX_BYTES };
      for (const id of keepWithinLimits(list, entry, limits)) { // 先に消して、空きを作ってから入れる
        stores.list.delete(id);
        stores.files.delete(id);
      }
      whenDone(stores.list.add(entry), (id) => {
        stores.files.add({ id, ...files });
        done({ ...entry, id });
      });
    });
  });
}

/** 控えの一覧(新しい順)。中身は読まない。 */
export async function listOutputs() {
  const list = await runTransaction('readonly', (stores, done) => whenDone(stores.list.getAll(), done));
  return list.sort(newestFirst);
}

/** 控え1件を、中身ごと読む: { ...一覧の1件, bytes, previewPages }。別のタブが消したあとなど、無ければ null。 */
export function loadOutput(id) {
  return runTransaction('readonly', (stores, done) => {
    whenDone(stores.list.get(keyOf(id)), (entry) => {
      whenDone(stores.files.get(keyOf(id)), (files) => done(entry && files ? { ...files, ...entry } : null));
    });
  });
}

/** 保存(共有)の画面へ渡したことを記す。直したあとの1件を返す。もう消えていれば何もせず null。 */
export function markOutputSaved(id) {
  return runTransaction('readwrite', (stores, done) => {
    whenDone(stores.list.get(keyOf(id)), (entry) => {
      const saved = entry ? { ...entry, savedAt: Date.now() } : null;
      if (saved) stores.list.put(saved); // 消えた控えを書き戻すと、中身の無い1件が一覧に出てしまう
      done(saved);
    });
  });
}

/** 控え1件を消す。もう消えていても失敗にしない。 */
export function deleteOutput(id) {
  return runTransaction('readwrite', (stores, done) => {
    stores.list.delete(keyOf(id));
    stores.files.delete(keyOf(id));
    done();
  });
}

/**
 * 下書きを保存する空きを作るため、渡し済みの控えを1件だけ消す。消したら true、消してよい物が無ければ false。
 * 下書きと控えは保管庫が別でも、使える容量は iPad の中で分け合っているため(呼ぶのは db.js)。
 */
export function dropHandedOverOutput() {
  return runTransaction('readwrite', (stores, done) => {
    whenDone(stores.list.getAll(), (list) => {
      const id = nextToDrop(list);
      if (id !== null) {
        stores.list.delete(id);
        stores.files.delete(id);
      }
      done(id !== null);
    });
  });
}

// ============================================================
// 保管庫の開け閉め
// ============================================================
function openDatabase() {
  databasePromise ??= new Promise((resolve, reject) => {
    let gaveUp = false;
    const timer = setTimeout(() => {
      gaveUp = true;
      reject(noAnswerError());
    }, OUTPUTS_TIMEOUT_MS);
    const fail = (error) => {
      clearTimeout(timer);
      reject(error);
    };
    const request = indexedDB.open(OUTPUTS_DATABASE_NAME, OUTPUTS_DATABASE_VERSION);
    request.onupgradeneeded = () => {
      // 番号は保管庫に付けさせる。2つのタブで同時に入れても、同じ番号にならない
      request.result.createObjectStore('list', { keyPath: 'id', autoIncrement: true });
      request.result.createObjectStore('files', { keyPath: 'id' });
    };
    request.onsuccess = () => {
      const database = request.result;
      if (gaveUp) { // あきらめたあとで開いた分は使わないので、ほかの画面の邪魔にならないように閉じる
        database.close();
        return;
      }
      clearTimeout(timer);
      database.onversionchange = () => forget(database); // 別の画面で新しい版が開かれたとき、邪魔をしない
      database.onclose = () => forget(database);         // iPad が裏で閉じたとき、次は開き直す
      resolve(database);
    };
    request.onerror = () => fail(request.error);
    request.onblocked = () => fail(new Error('このアプリが別の画面でも開いています。ほかの画面を閉じてください。'));
  }).catch((error) => {
    databasePromise = null; // 次に使うときに開き直せるようにする
    throw error;
  });
  return databasePromise;
}

function forget(database) {
  databasePromise = null;
  database.close(); // 進んでいる途中の出し入れは、終わってから閉じられる
}

/** 出し入れの用意をする。前に開いた保管庫が iPad に閉じられていたら、1回だけ開き直す。 */
async function startTransaction(mode) {
  const database = await openDatabase();
  try {
    return database.transaction(STORE_NAMES, mode);
  } catch (error) {
    if (error.name !== 'InvalidStateError') throw error;
    forget(database);
    return (await openDatabase()).transaction(STORE_NAMES, mode);
  }
}

/**
 * 出し入れを1つのまとまりで行う(途中で失敗したら全部なかったことになる)。
 * work(入れ物, done) の done に渡した値を、まとまりが確かに終わってから返す。
 */
async function runTransaction(mode, work) {
  try {
    const transaction = await startTransaction(mode);
    return await new Promise((resolve, reject) => {
      let result;
      let timer;
      const settle = (finish, value) => {
        clearTimeout(timer);
        finish(value);
      };
      transaction.oncomplete = () => settle(resolve, result);
      transaction.onabort = () => settle(reject, transaction.error ?? new Error('控えの出し入れが途中で止まりました。'));
      const cancel = (error) => {
        // 「残せなかった」と知らせたのに、あとから入ってしまわないように取り消す
        try {
          transaction.abort();
        } catch (abortError) {
          console.error(abortError); // もう終わっていて取り消せない。知らせるのは元の失敗のほう
        }
        settle(reject, error);
        databasePromise?.then(forget, () => {}); // 返事をしない保管庫を使い続けない
      };
      timer = setTimeout(() => cancel(noAnswerError()), OUTPUTS_TIMEOUT_MS);
      try {
        const [list, files] = STORE_NAMES.map((name) => transaction.objectStore(name));
        work({ list, files }, (value) => { result = value; });
      } catch (error) {
        cancel(error);
      }
    });
  } catch (error) {
    throw readableError(error);
  }
}

// ============================================================
// 小さな部品
// ============================================================
/** 返事が来たら、その中身を next に渡す。失敗は、まとまりの取り消し(onabort)として1か所で受ける。 */
function whenDone(request, next) {
  request.onsuccess = () => next(request.result);
}

/** 画面の部品に書いておいた id は文字になるので、番号に戻す。番号でないものは、どの控えにも当たらない 0 にする。 */
const keyOf = (id) => Number(id) || 0;

/** 中身だけの ArrayBuffer にする(大きな入れ物の一部を指しているときに、余分まで保管しないように)。 */
function toArrayBuffer(data) {
  if (data instanceof ArrayBuffer) return data;
  if (!ArrayBuffer.isView(data)) throw new Error('控えに入れるファイルの中身がありません。もう一度作ってください。');
  const { buffer, byteOffset, byteLength } = data;
  return byteLength === buffer.byteLength ? buffer : buffer.slice(byteOffset, byteOffset + byteLength);
}

const noAnswerError = () => new Error('iPadの中の保管庫から返事がありません。アプリを閉じて、開き直してください。');

/** ブラウザの英語の失敗を、利用者が次に何をすればよいか分かる文にする。自分で付けた日本語の文はそのまま。 */
function readableError(error) {
  if (error?.name === 'QuotaExceededError') {
    return new Error('iPadの空き容量が足りないため、控えに残せませんでした。前に作った報告書か、不要な写真や動画を消してください。', { cause: error });
  }
  if (error?.name === 'Error') return error;
  return new Error(`控えの保管庫を使えませんでした。アプリを閉じて、開き直してください(${error?.message ?? error})。`, { cause: error });
}
