// 写真に埋め込まれた XMP(文字の情報の入れ物)を、ブラウザの XML の機能に頼らずに探す、予備の読み方。
// なぜ: ExifReader は、ブラウザが XMP の解釈に失敗すると何も言わずに捨てる。情報が入っているのに「無い」と見えてしまうため。

const START = '<x:xmpmeta';
const END = '</x:xmpmeta>';
const MAX_BYTES = 200000; // 黒板の情報は約1,000文字。壊れた写真の長すぎる文で画面が止まらないように

/** 写真の中身から XMP の文を全部取り出す(JPEG でも HEIC でも同じ探し方)。無ければ空の配列。 */
export function findXmpTexts(bytes) {
  const texts = [];
  let start = indexOfText(bytes, START, 0);
  while (start !== -1) {
    const end = indexOfText(bytes, END, start);
    if (end === -1) break; // 途中で切れたものは、間違った文字を入れないように使わない
    if (end - start <= MAX_BYTES) texts.push(new TextDecoder('utf-8').decode(bytes.subarray(start, end + END.length)));
    start = indexOfText(bytes, START, end + END.length);
  }
  return texts;
}

function indexOfText(bytes, text, from) {
  const first = text.charCodeAt(0);
  let position = bytes.indexOf(first, from);
  while (position !== -1) {
    let matched = 1;
    while (matched < text.length && bytes[position + matched] === text.charCodeAt(matched)) matched += 1;
    if (matched === text.length) return position;
    position = bytes.indexOf(first, position + 1);
  }
  return -1;
}

/**
 * XMP の文から、決まった名前空間(情報の持ち主を表す住所)の項目だけを、ExifReader と同じ形 { _raw, 項目名: { value } } で返す。
 * 持ち主を見るのは、ほかのアプリの情報にも Title などの同じ名前があるため。
 * 同じ短い名前(接頭辞)が途中で別の持ち主に使い回されているときは、間違った文字を入れないように読まない。
 */
export function readXmpFields(text, namespace, names) {
  const fields = { _raw: text };
  const declarations = [...text.matchAll(/xmlns:([\w-]+)\s*=\s*["']([^"']*)["']/g)];
  const owned = new Set(declarations.filter(([, , address]) => namespace.test(address)).map(([, prefix]) => prefix));
  declarations.filter(([, , address]) => !namespace.test(address)).forEach(([, prefix]) => owned.delete(prefix));
  if (owned.size === 0) return fields;
  const prefix = `(?:${[...owned].join('|')})`;
  for (const name of names) {
    const found = new RegExp(`<${prefix}:${name}(?:\\s[^<>]*[^/<>])?>([\\s\\S]*?)</${prefix}:${name}\\s*>`).exec(text)
      ?? new RegExp(`\\s${prefix}:${name}\\s*=\\s*"([^"]*)"`).exec(text)
      ?? new RegExp(`\\s${prefix}:${name}\\s*=\\s*'([^']*)'`).exec(text);
    if (found) fields[name] = { value: plainText(found[1]) };
  }
  return fields;
}

/** 文字だけを取り出す。CDATA(記号をそのまま書ける囲み)の中は、タグや記号として扱わない。 */
function plainText(text) {
  return text.split(/(<!\[CDATA\[[\s\S]*?\]\]>)/).map((part) => (part.startsWith('<![CDATA[')
    ? part.slice(9, -3) : decodeEntities(part.replace(/<[^<>]*>/g, '')))).join('');
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decodeEntities(text) {
  return text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi, (whole, hex, decimal, name) => {
    if (name) return ENTITIES[name.toLowerCase()];
    const code = hex ? parseInt(hex, 16) : Number(decimal);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}
