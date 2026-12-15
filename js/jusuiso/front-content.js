// 確かめ済みの受水槽の入力を、紙に書く文字の形に直す(PC版 jusuiso_input.to_front_content と同じ形)。
// この形は隠しシートの jusuiso_front にもそのまま入り、PC版の「Excelから読み込む」が
// 「Excel で直された欄はどこか」を見分けるのに使う。鍵の名前や文字の形を変えると読み戻せなくなる。

import { toWarekiSpaced } from '../text/wareki.js';

export const COMPANY_REPORT_KEYS = ['登録番号', '住所', '社名前置き', '社名', '代表者肩書', '代表者', '電話', 'FAX'];
const TEXT_KEYS = ['建築名称', '管理技術者', '消毒剤', '希釈', '最終濃度', '散布'];
const ONCHU = '御中';

/** "09:00" → "9 時 00 分"。空欄はそのまま(用紙には「　 時　　分」の型が出る)。 */
export function toPaperTime(time) {
  if (!time) return '';
  const [hour, minute] = time.split(':');
  return `${Number(hour)} 時 ${minute} 分`;
}

/** 報告書ページの宛先(1行)。表紙の宛先2行をつなげ、「御中」「様」が無ければ「御中」を付ける。 */
export function reportRecipient(recipientLines) {
  const text = recipientLines.map((line) => line.trim()).filter(Boolean).join('　');
  return text.endsWith(ONCHU) || text.endsWith('様') ? text : `${text}　${ONCHU}`;
}

/**
 * values: parseJusuiso で確かめた値 / companyReport: 会社の8項目(無い項目は空欄にする。足りないと止めるのは画面の役目)
 * cover: 表紙に書く中身(coverContent の戻り値)
 */
export function toFrontContent(values, { recipientLines, reportDate, companyReport, cover }) {
  return {
    宛先: reportRecipient(recipientLines),
    報告日: toWarekiSpaced(reportDate, '報告日'),
    表紙: cover,
    会社: Object.fromEntries(COMPANY_REPORT_KEYS.map((key) => [key, String(companyReport?.[key] ?? '')])),
    作業: {
      ...Object.fromEntries(TEXT_KEYS.map((key) => [key, values[key]])),
      実施日: toWarekiSpaced(values['実施日'], '受水槽の報告書の実施日'),
      開始: toPaperTime(values['開始']),
      終了: toPaperTime(values['終了']),
      断水: values['断水'].map((stop) => ({ 開始: toPaperTime(stop['開始']), 終了: toPaperTime(stop['終了']) })),
      補助者: [...values['補助者']],
      使用機器: values['使用機器'].map((row) => [...row]),
    },
    作業槽: values['作業槽'].map((tank) => ({ ...tank })),
    点検結果: values['点検結果'],
  };
}
