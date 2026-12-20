'use strict';

// 从任意工作目录运行 node tests/check.cjs，无需启动服务器或连接地图服务。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

function unique(set, value, label) {
  assert(!set.has(value), `${label} 重复：${value}`);
  set.add(value);
}

function checkText(row, fields) {
  for (const field of fields) {
    assert(typeof row[field] === 'string' && row[field].trim(), `${row.id} 缺少 ${field}`);
  }
}

const scenarios = vm.runInNewContext(read('cases.js') + '\nscenarios', {}, {
  filename: 'cases.js',
  timeout: 1000,
});
const caseIds = new Set();
const clientIds = new Set();
const locations = new Set();
assert(Array.isArray(scenarios) && scenarios.length === 6, '应有 6 个案例');
for (const scene of scenarios) {
  checkText(scene, ['id', 'title', 'area', 'tag', 'intro', 'direction']);
  unique(caseIds, scene.id, '案例 ID');
  assert(Array.isArray(scene.clients) && scene.clients.length === 3, `${scene.id} 应有 3 家商户`);
  for (const c of scene.clients) {
    checkText(c, ['id', 'name', 'address', 'type', 'product', 'clue', 'question', 'next']);
    assert.match(c.id, /^demo-/);
    unique(clientIds, c.id, '商户 ID');
    assert(
      Array.isArray(c.location) && c.location.length === 2 && c.location.every(Number.isFinite),
      `${c.id} 坐标格式错误`,
    );
    const [lng, lat] = c.location;
    // 范围只用于排查经纬度颠倒、漏写数字等录入错误，不校验真实地址。
    assert(lng > 117 && lng < 120 && lat > 24 && lat < 26, `${c.id} 坐标超出泉州周边范围`);
    unique(locations, c.location.join(','), '商户点位');
  }
}

const html = read('index.html').replace(/<!--[\s\S]*?-->/g, '');
const markup = html.replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/gi, '$1');
const ids = new Set();
const resources = new Set();
const scripts = [];

function checkResource(url, source) {
  if (url.startsWith('#')) {
    assert(ids.has(url.slice(1)), `${source} 缺少锚点 ${url}`);
    return;
  }
  if (/^(?:[a-z]+:|\/\/)/i.test(url)) return;
  const file = path.join(path.dirname(source), decodeURIComponent(url.split(/[?#]/)[0]));
  const full = path.join(root, file);
  // GitHub Pages 区分文件名大小写，Windows 本地也要检查拼写。
  assert(
    fs.statSync(full, { throwIfNoEntry: false })?.isFile() &&
      fs.readdirSync(path.dirname(full)).includes(path.basename(full)),
    `${source} 找不到 ${url}`,
  );
  resources.add(file);
  return file;
}

// 静态页面使用带引号的属性和经典脚本。先收齐 ID，允许前向引用。
for (const [, id] of markup.matchAll(/\sid\s*=\s*["']([^"']*)["']/gi)) {
  assert(id.trim(), 'HTML ID 不能为空');
  unique(ids, id, 'HTML ID');
}
const otherTags = markup.replace(/<script\b[^>]*>/gi, '');
for (const [, ref] of otherTags.matchAll(/\s(?:src|href|poster)\s*=\s*["']([^"']*)["']/gi)) {
  checkResource(ref, 'index.html');
}
for (const [, attrs, inline] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
  const src = attrs.match(/\ssrc\s*=\s*["']([^"']*)["']/i);
  if (src) {
    const file = checkResource(src[1], 'index.html');
    if (file) scripts.push({ file, code: read(file) });
  } else if (!/type=["']application\/(?:ld\+)?json["']/i.test(attrs)) {
    scripts.push({ file: `index.html#script-${scripts.length + 1}`, code: inline });
  }
}
for (const file of resources) {
  if (!file.endsWith('.css')) continue;
  const css = read(file).replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, ref] of css.matchAll(/url\(\s*["']?([^"')\s]+)["']?\s*\)/gi)) {
    checkResource(ref, file);
  }
}

// 逐个编译定位语法错误。按页面顺序合并编译，额外捕获跨脚本的全局词法重名。
// 仅检查脚本声明，不运行依赖 DOM、设备权限或网络的业务逻辑。
for (const file of fs.readdirSync(root).filter((name) => name.endsWith('.js'))) {
  assert(scripts.some((script) => script.file === file), `index.html 未引用 ${file}`);
}
for (const { file, code } of scripts) new vm.Script(code, { filename: file });
new vm.Script(scripts.map(({ code }) => code).join('\n;\n'), { filename: 'index.html scripts' });
console.log(
  `通过：${caseIds.size} 个案例、${clientIds.size} 家商户、${ids.size} 个 HTML ID、` +
    `${resources.size} 个本地资源、${scripts.length} 个脚本。`,
);
