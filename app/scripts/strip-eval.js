/* global __dirname */
// 앱인토스 심사는 eval이 든 번들을 반려한다. Expo 라이브러리에 든 두 곳을 `ait build` 전에 바꾼다.
const fs = require('node:fs');
const path = require('node:path');

const dir = path.join(__dirname, '..', 'dist', '_expo', 'static', 'js', 'web');
const replacements = [
  // uuidv4의 서버 렌더링용 분기. 브라우저에서는 타지 않는다.
  [/eval\((['"])require\1\)\((['"])node:crypto\2\)/g, 'crypto'],
  // 분할 번들 로더. 웹 번들은 파일 하나라 부를 일이 없다.
  [/\beval\(([\w$]+)\)/g, 'Promise.reject(new Error("split bundle unsupported: "+typeof $1))'],
];

for (const name of fs.readdirSync(dir).filter((f) => f.endsWith('.js'))) {
  const file = path.join(dir, name);
  const code = replacements.reduce((s, [from, to]) => s.replace(from, to), fs.readFileSync(file, 'utf8'));
  if (/\beval\s*\(|\(0,\s*eval\)|new Function\s*\(/.test(code)) {
    throw new Error(`eval이 남아 있다: ${name}`);
  }
  fs.writeFileSync(file, code);
}
