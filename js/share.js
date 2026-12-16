// 完成したファイルを iPad の共有シート(保存先を選ぶ画面)へ渡す。
// Web のアプリは iPad のフォルダへ直接書き込めないので、保存は必ずここを通る。

/** ホーム画面のアイコンから開いているか(Safari のタブなら false)。 */
export function isHomeScreenApp() {
  return navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
}

/**
 * 戻り値: { kind: 'done' | 'canceled' | 'retry' | 'failed', message }。'retry' は、もう一度押せば開ける見込みがあるとき。
 * 共有シートは押した直後でないと開けないので、navigator.share を呼ぶまでに await をはさまないこと。
 */
export async function shareFile(file) {
  if (!navigator.share || !navigator.canShare?.({ files: [file] })) {
    return { kind: 'failed', message: 'この端末・この開き方では、保存の画面(共有シート)を使えません。iPadのホーム画面のアイコンから開いてください。' };
  }
  try {
    await navigator.share({ files: [file] });
    // 渡した先で保存できたかは、アプリからは分からない。「保存しました」とは言い切らない
    return { kind: 'done', message: '保存の画面へ渡しました。保存先にファイルができているか、確かめてください。' };
  } catch (error) {
    if (error.name === 'AbortError') { // 利用者が共有シートを閉じた
      return { kind: 'canceled', message: '保存をやめました。ファイルは残っているので、もう一度「保存する」を押せます。' };
    }
    if (error.name === 'NotAllowedError') { // 押してから時間がたちすぎた
      return { kind: 'retry', message: '保存の画面を開けませんでした。もう一度「保存する」を押してください。' };
    }
    return { kind: 'failed', message: `保存の画面へ渡せませんでした。もう一度押してください(${error.name}: ${error.message})。` };
  }
}
