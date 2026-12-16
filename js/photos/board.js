// 電子小黒板の文字(工事名・撮影箇所・工種・種別・写真タイトル)を読み、報告書の欄に入れる形にする。
// 項目の名前は、PhotoManager(iPad)で撮った本物の写真で 2026-12-15 に確かめたもの。
// 施工管理値は、文字が入った写真をまだ見ていないので読まない。受注者は、表紙の会社名を別に持っているので使わない。

import { findXmpTexts, readXmpFields } from './xmp.js';

// 別のアプリの情報にも Title などの同じ名前があるので、小黒板の情報だと分かる印があるときだけ読む
const BOARD_SCHEMA = 'dcpadv.org/schema/';
const BOARD_NAMESPACE = /dcpadv\.org\/schema\/[^/]+\/photoinfo\/?$/;
const BOARD_FIELDS = ['ConstructionName', 'ShootingSpot', 'ConstructionType', 'MiddleClassification', 'Title'];
// PhotoManager で工事名を決めずに撮ったときに入る文字。本当の工事名ではないので表紙には入れない
const UNSET_CONSTRUCTION_NAMES = ['(新しい工事)'];

/** ExifReader が読んだ XMP から黒板の文字を取り出す。小黒板の写真でなければ null。 */
export function readBoard(xmp) {
  if (!String(xmp?._raw ?? '').includes(BOARD_SCHEMA)) return null;
  const text = (name) => {
    const value = xmp[name]?.value; // 空欄の項目は、文字ではなく空の入れ物で届く
    return typeof value === 'string' ? value.replace(/\r\n?/g, '\n').trim() : '';
  };
  return {
    constructionName: oneLine(text('ConstructionName')),
    shootingSpot: oneLine(text('ShootingSpot')),
    workType: oneLine(text('ConstructionType')),
    workSubtype: oneLine(text('MiddleClassification')), // 黒板の「種別」
    title: text('Title'),
  };
}

/** ExifReader で読めなかったときの予備。写真の中身(bytes)から直接探す。小黒板の情報が無ければ null。 */
export function readBoardFromBytes(bytes) {
  const text = findXmpTexts(bytes).find((xmp) => xmp.includes(BOARD_SCHEMA));
  return text ? readBoard(readXmpFields(text, BOARD_NAMESPACE, BOARD_FIELDS)) : null;
}

const oneLine = (text) => text.split(/\s*\n\s*/).join(' ');

/**
 * 黒板の文字を、写真の説明欄(作業区分・状況・補足)の形にする。状況は1行の欄なので、2行目からは補足へ。
 * 作業区分は、会社の今までの報告書が「場所+作業」の順なので、撮影箇所 → 工種 → 種別 の順に、書いてあるものだけをつなぐ。
 */
export function boardToCaption(board) {
  const [title = '', ...details] = (board?.title ?? '').split('\n');
  const category = [board?.shootingSpot, board?.workType, board?.workSubtype].filter(Boolean).join('　');
  return { category, title: title.trim(), details: details.join('\n') };
}

/** 読めた文字が1つでもあるか(全部空欄の黒板もあるため)。 */
export const hasBoardText = (board) => Boolean(board) && Object.values(board).some(Boolean);

/**
 * 取り込んだ写真の黒板の工事名を、表紙の工事名と見比べる。
 * imported: [{ fileName, board }] / coverNames: 表紙の工事名(2行)
 * 戻り値: { coverName: 表紙に入れる工事名(入れないときは空), notes: 画面に出すお知らせ }
 * 入力済みの表紙は書き換えない。別の現場の写真が混ざったときに気づけるよう、違うものだけを知らせる。
 */
export function reviewBoards(imported, coverNames) {
  const readable = imported.filter(({ board }) => hasBoardText(board));
  if (readable.length === 0) return { coverName: '', notes: [] };
  const notes = [`${readable.length}枚は黒板の文字を読みました。入った文字を確かめてください。`];
  // 一部だけ読めないのは、別の撮り方・受け取り方の写真が混ざった印なので、名前まで知らせる
  const unreadable = imported.filter((photo) => !readable.includes(photo));
  if (unreadable.length > 0) {
    notes.push(`黒板の文字を読めなかった写真があります。作業区分を確かめ、状況は手で入れてください: ${shortList(unreadable.map((photo) => photo.fileName))}`);
  }
  const unset = readable.filter(({ board }) => UNSET_CONSTRUCTION_NAMES.includes(board.constructionName));
  const named = readable.filter((photo) => photo.board.constructionName && !unset.includes(photo));

  let current = coverNames.join('');
  let coverName = '';
  if (!comparable(current) && named.length > 0) {
    coverName = named[0].board.constructionName;
    current = coverName;
    notes.push(`表紙の工事名に、黒板の「${coverName}」を入れました。`);
  }
  const others = new Map(); // 黒板の工事名 → 写真の名前(何十枚あっても、工事名ごとに1行で知らせる)
  named.filter(({ board }) => comparable(board.constructionName) !== comparable(current))
    .forEach(({ fileName, board: { constructionName } }) => {
      others.set(constructionName, [...(others.get(constructionName) ?? []), fileName]);
    });
  others.forEach((files, name) => {
    notes.push(`黒板の工事名が表紙と違う写真があります。別の現場の写真でないか確かめてください。「${name}」: ${shortList(files)}`);
  });
  if (unset.length > 0) {
    notes.push(`工事名を決めずに撮った写真があります(黒板は「${unset[0].board.constructionName}」): ${shortList(unset.map((photo) => photo.fileName))}`);
  }
  return { coverName, notes };
}

/** 2行に分けた・空白や全角半角が違うだけの工事名を「違う」と騒がないように、そろえてから比べる。 */
const comparable = (name) => name.normalize('NFKC').replace(/\s+/g, '');

const shortList = (files) => (files.length > 3 ? `${files.slice(0, 3).join('、')} ほか${files.length - 3}枚` : files.join('、'));
