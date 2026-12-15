// Service Worker(アプリの部品を iPad に保管して、電波なしでも開けるようにする仕組み)の登録と更新。

const ANSWER_TIMEOUT_MS = 2000;
let updateRequested = false;
let registrationError = '';

/** onUpdateReady(切り替える関数, 読み込み直しをやめる関数) は、新しい版の受け取りが終わったときに呼ぶ。 */
export async function startOfflineSupport(onUpdateReady) {
  if (!('serviceWorker' in navigator)) {
    registrationError = 'この開き方では使えません(https の住所で開いてください)';
    return;
  }
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // 「今すぐ更新」を押したときだけ読み込み直す。入力の途中で勝手に切り替えない
    if (updateRequested) window.location.reload();
  });
  try {
    const registration = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
    const notify = (worker) => onUpdateReady(() => {
      updateRequested = true;
      worker.postMessage({ type: 'SKIP_WAITING' });
    }, () => { updateRequested = false; });
    const watch = (worker) => worker?.addEventListener('statechange', () => {
      // controller が無いのは初めて開いたとき。それは「更新」ではないので知らせない
      if (worker.state === 'installed' && navigator.serviceWorker.controller) notify(worker);
    });
    if (registration.waiting && navigator.serviceWorker.controller) notify(registration.waiting);
    watch(registration.installing);
    registration.addEventListener('updatefound', () => watch(registration.installing));
    // 登録済みのとき、ブラウザは自分からはすぐに新しい版を見に行かないので、こちらから確かめる
    const checkUpdate = () => {
      if (!navigator.onLine) return;
      registration.update().catch((error) => console.info('更新を確認できませんでした(電波が弱いときは普通です)', error.message));
    };
    checkUpdate();
    document.addEventListener('visibilitychange', () => {
      // ホーム画面のアプリは閉じずに使い続けることが多いので、画面に戻ったときも確かめる
      if (document.visibilityState === 'visible') checkUpdate();
    });
  } catch (error) {
    registrationError = `準備に失敗しました(${error.message})`;
  }
}

/** 今動いている Service Worker に、版と保管した部品の数を聞く。 */
export async function offlineStatus() {
  if (registrationError) return { version: 'なし', text: registrationError };
  const registration = await navigator.serviceWorker?.getRegistration();
  const worker = registration?.active;
  if (!worker) return { version: 'なし', text: 'まだです(電波のある所で少し待ってから「もう一度調べる」を押してください)' };
  const answer = await new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = (event) => resolve(event.data);
    setTimeout(() => resolve(null), ANSWER_TIMEOUT_MS);
    worker.postMessage({ type: 'GET_STATUS' }, [channel.port2]);
  });
  if (!answer) return { version: '不明', text: '返事がありません。アプリを開き直してください' };
  const isReady = answer.cached === answer.total;
  return { version: answer.version, text: `${isReady ? 'できています' : '足りません'}(部品 ${answer.cached}/${answer.total})` };
}
