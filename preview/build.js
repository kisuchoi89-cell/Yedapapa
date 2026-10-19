// public/ 의 화면을 한 파일짜리 미리보기 페이지로 묶는다: node preview/build.js
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

let css = read('public/css/style.css')
  .replace('  position: sticky;\n  top: 0;', '  position: sticky;\n  top: env(safe-area-inset-top, 0px);');
css += `
:root { color-scheme: light; }
body::before { content: ""; position: fixed; inset: 0 0 auto; height: env(safe-area-inset-top, 0px); z-index: 60; background: var(--navy); }
.preview-bar { background: #fff4e0; color: #8a5a00; font-size: 13px; text-align: center; padding: 8px 16px; }
`;
const html = read('public/index.html');
let bodyInner = html.slice(html.indexOf('<body>') + 6, html.indexOf('<script src="/js/common.js">'));
bodyInner = bodyInner
  .replace('</header>', '</header>\n  <div class="preview-bar">미리보기 버전입니다. 신청 내용은 이 기기에만 저장되며 실제 예약으로 접수되지 않습니다. [예시] 일정은 샘플입니다.</div>')
  .replace(/&nbsp;\|&nbsp; <a href="\/admin.html">관리자<\/a>/, '');

const out = `<title>MR2 미래창조홀 예약</title>
<style>
${css}
</style>
${bodyInner}
<script>
${read('public/js/common.js')}
${read('preview/mock-api.js')}
${read('public/js/app.js')}
</script>
`;
fs.writeFileSync(path.join(__dirname, 'mr2-preview.html'), out);
console.log('preview/mr2-preview.html', out.length, 'bytes');
