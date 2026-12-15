// 完成したファイルを iPad の共有シートへ渡す。

/** ホーム画面のアイコンから開いているか(Safari のタブなら false)。 */
export function isHomeScreenApp() {
  return navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
}

/** 戻り値: { kind: 'done' | 'canceled' | 'failed', message } */
export async function shareFile(file) {
  if (!navigator.share || !navigator.canShare?.({ files: [file] })) {
    return { kind: 'failed', message: 'この端末・この開き方では、ファイルの共有が使えません。iPadのホーム画面のアイコンから開いてください。' };
  }
  try {
    await navigator.share({ files: [file] });
    return { kind: 'done', message: '共有シートに渡しました。送り先で届いているか確かめてください。' };
  } catch (error) {
    if (error.name === 'AbortError') { // 利用者が共有シートを閉じた
      return { kind: 'canceled', message: '共有をやめました。ファイルは残っているので、もう一度「共有する」を押せます。' };
    }
    if (error.name === 'NotAllowedError') {
      return { kind: 'failed', message: '共有シートを開けませんでした。もう一度「共有する」を押してください。' };
    }
    return { kind: 'failed', message: `共有に失敗しました。もう一度押してください(${error.name}: ${error.message})。` };
  }
}
