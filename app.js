'use strict';
const DEMO_STORE = 'xingfang-cases-v1';
const shops = new Map(
  scenarios.flatMap((s) => s.clients.map((c, i) => [c.id, { ...c, index: i, group: s }])),
);
const byId = (id) => shops.get(id),
  today = (offset = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, '0'),
      String(d.getDate()).padStart(2, '0'),
    ].join('-');
  };
const fresh = () => ({
  host: 'bank',
  caseId: 'west',
  plan: [],
  clients: [],
  arrivals: {},
  visits: {},
  reports: [],
});
let demo = fresh(),
  pageName = 'explore',
  real = false,
  selected = 0,
  zoom = 1,
  customerSearch = '',
  customerFilter = '全部';
try {
  const v = JSON.parse(localStorage.getItem(DEMO_STORE));
  if (v && scenarios.some((s) => s.id === v.caseId)) demo = v;
} catch {}
const current = () => scenarios.find((s) => s.id === demo.caseId),
  done = (id) => demo.visits[id],
  planned = (id) => demo.plan.includes(id),
  wecom = () => demo.host === 'wecom',
  reportName = () => (wecom() ? '企微简报' : '行内上报');
const closeModal = () => $('dialog').close(),
  clockText = (at) =>
    new Date(at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
function inform(message) {
  if (!$('dialog').open) return toast(message);
  let line = $('modalMessage');
  if (!line) {
    line = document.createElement('p');
    line.id = 'modalMessage';
    line.setAttribute('role', 'status');
    $('dialogBody').append(line);
  }
  line.textContent = message;
}
function persist() {
  try {
    localStorage.setItem(DEMO_STORE, JSON.stringify(demo));
    return true;
  } catch {
    inform('未能保存示例，刷新后本次操作会丢失。');
    return false;
  }
}
window.addEventListener('storage', (e) => {
  if (e.key === DEMO_STORE && e.newValue) {
    try {
      demo = JSON.parse(e.newValue);
      render();
    } catch {}
  }
});
const btn = (action, label, id = '', cls = 'soft') =>
  `<button type="button" class="${cls}" data-action="${action}" data-id="${esc(id)}">${label}</button>`;
const tiny = (n, text) => `<span class="inline">${icon(n)}${text}</span>`;
const items = [
  ['explore', 'map', '商机地图'],
  ['plan', 'list', '计划'],
  ['book', 'users', '客户'],
  ['history', 'route', '足迹'],
  ['desk', 'grid', '工作台'],
];
function go(name) {
  if (real) fieldMode(false);
  closeModal();
  pageName = name;
  render();
  window.scrollTo(0, 0);
  $('otherPage').scrollTop = 0;
}
function render() {
  if (real) return;
  const count = demo.plan.filter((id) => !done(id)).length;
  $('demoNav').innerHTML = items
    .map(
      ([key, n, title]) =>
        `<button data-page="${key}" aria-current="${pageName === key ? 'page' : 'false'}">${icon(n)}<span>${title}</span>${key === 'plan' && count ? `<i>${count}</i>` : ''}</button>`,
    )
    .join('');
  document.body.dataset.host = demo.host;
  document.body.dataset.view = pageName;
  document
    .querySelectorAll('button[data-host]')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.host === demo.host)));
  const home = pageName === 'explore';
  ['caseHead', 'demoMap', 'caseList'].forEach((id) => ($(id).hidden = !home));
  $('otherPage').hidden = home;
  if (home) renderMap();
  else
    $('otherPage').innerHTML = { plan: planView, book: bookView, history: historyView, desk: deskView }[
      pageName
    ]();
}
function choose(id, index = 0) {
  demo.caseId = id;
  selected = index;
  zoom = 1;
  go('explore');
  persist();
  $('caseList').scrollTop = 0;
}
function gallery() {
  modal(
    '选择走访案例',
    `<p class="hint">泉州 · 6 条示例路线，18 家虚构客户。切换案例保留已有计划和记录。</p><div class="gallery">${scenarios
      .map(
        (
          s,
          i,
        ) => `<button data-action="case" data-id="${s.id}" class="case-choice ${s.id === demo.caseId ? 'chosen' : ''}">
 <span class="case-art art-${i}">${icon(['shop', 'grid', 'route', 'users', 'map', 'pin'][i])}</span>
 <span><strong>${s.title}</strong><small>${s.area} · ${s.tag}</small><p>${s.intro}</p></span>${icon(s.id === demo.caseId ? 'check' : 'chevron')}</button>`,
      )
      .join('')}</div>`,
  );
}
const mapSpots = [
  [
    [20, 56],
    [48, 33],
    [78, 52],
  ],
  [
    [19, 39],
    [50, 58],
    [77, 30],
  ],
  [
    [24, 58],
    [43, 30],
    [75, 48],
  ],
  [
    [19, 33],
    [53, 48],
    [74, 26],
  ],
  [
    [19, 43],
    [45, 26],
    [74, 49],
  ],
  [
    [19, 54],
    [52, 34],
    [77, 53],
  ],
];
function renderMap() {
  const s = current(),
    index = scenarios.indexOf(s),
    c = s.clients[selected];
  $('caseHead').innerHTML =
    `<div class="row over"><div class="kicker">${tiny('pin', s.area)}<b>·</b>${s.tag}</div>${btn('gallery', tiny('swap', '切换案例'), '', 'switch-case')}</div><h1>${s.title}</h1><p>${s.intro}</p>`;
  const spots = mapSpots[index];
  const points = spots
    .flatMap(([x, y], i) => {
      if (!i) return [[x, y]];
      const [a, b] = spots[i - 1],
        xm = (a + x) / 2;
      return [
        [xm, b],
        [xm, y],
        [x, y],
      ];
    })
    .map((p) => p.join(','))
    .join(' ');
  $('line').innerHTML =
    `<polyline points="${points}" vector-effect="non-scaling-stroke" stroke="white" stroke-width="8"/><polyline points="${points}" vector-effect="non-scaling-stroke" stroke="var(--primary)" stroke-width="4" stroke-dasharray="7 7"/>`;
  $('scene').style.setProperty('--zoom', zoom);
  $('scene').style.transformOrigin = spots[selected].map((x) => x + '%').join(' ');
  $('roads').innerHTML = s.clients
    .map(
      (p, i) =>
        `<span style="left:${[14, 54, 79][i]}%;top:${[25, 67, 16][i]}%">${p.address.split('·').at(-1).trim()}</span>`,
    )
    .join('');
  $('markers').innerHTML = s.clients
    .map(
      (p, i) =>
        `<button class="pointer ${i === selected ? 'chosen' : ''} ${done(p.id) ? 'visited' : ''}" style="left:${spots[i][0]}%;top:${spots[i][1]}%" data-id="${p.id}" data-action="marker" aria-label="${p.name}"><b>${done(p.id) ? icon('check') : i + 1}</b><span>${p.name}</span></button>`,
    )
    .join('');
  const len = s.clients
    .slice(1)
    .reduce((t, p, i) => t + distance(p.location, s.clients[i].location), 0);
  $('mapTag').innerHTML = `<i></i>建议路线 <b>·</b> 直线合计 ${fmtDist(len)}`;
  $('insight').innerHTML =
    `<div><div class="kicker">${tiny('chat', '拜访开场')}<b>·</b>${c.name}</div><p>${c.question}</p></div>${btn('detail', '查看线索' + icon('chevron'), c.id, 'ghost')}`;
  const inPlan = s.clients.every((x) => planned(x.id));
  $('caseList').innerHTML =
    `<div class="row list-heading"><h2>走访商户 <span>${s.clients.length} 家</span></h2>${btn(inPlan ? 'plan' : 'batch', inPlan ? '查看计划' + icon('chevron') : icon('plus') + '整条加入计划', '', 'link')}</div>
 <div class="stops">${s.clients
   .map(
     (p, i) => `<article class="stop ${selected === i ? 'picked' : ''}">
 <div class="stop-top"><button class="shop-name" data-action="detail" data-id="${p.id}"><b class="num">${i + 1}</b><strong>${p.name}</strong>${icon('chevron')}</button><span class="topic">${p.product}</span></div>
 <button class="clue" data-action="detail" data-id="${p.id}">${p.clue}</button>
 <div class="row"><button class="address" data-action="focus" data-id="${p.id}">${icon('pin')}${p.address}</button>
 ${done(p.id) ? btn('review', '已拜访' + icon('chevron'), p.id, 'visited-btn') : planned(p.id) ? btn('start', demo.arrivals[p.id] ? '记录结果' : '模拟签到', p.id, 'solid') : btn('add', icon('plus') + '加入计划', p.id, i === selected ? 'solid' : 'soft')}</div></article>`,
   )
   .join('')}</div>
 <div class="tip">${icon('clock')}<span>${s.direction}</span></div>`;
}

function detail(id) {
  const c = byId(id),
    saved = demo.clients.includes(id);
  modal(
    c.name,
    `<div class="kicker">${tiny('pin', c.address)} · ${c.type} · ${c.product}</div>
 <div class="note-box"><b>经营线索</b><p>${c.clue}</p><b>可以这样问</b><p>${c.question}</p><b>下一步建议</b><p>${c.next}</p></div>
 <p class="hint">虚构商户，签到仅模拟到店，不获取设备位置。</p>
 <div class="actions">${btn('collect', saved ? '已收藏' : '收藏客户', id)}${!planned(id) ? btn('add', '加入计划', id, 'solid') : btn('plan', '查看计划')}</div>
 ${done(id) ? btn('review', '查看拜访记录', id, 'solid wide') : btn('start', demo.arrivals[id] ? '继续填写拜访结果' : '模拟签到并拜访', id, 'solid wide')}`,
  );
}
function add(ids) {
  demo.plan = [...new Set([...demo.plan, ...ids])];
  closeModal();
  render();
  if (persist()) toast(ids.length > 1 ? '本条路线已加入计划' : '已加入计划，可模拟签到');
}
const pageHead = (title, sub, action = '') =>
  `<div class="page-heading row"><div><h1>${title}</h1><p>${sub}</p></div>${action}</div>`;
const noData = (text, extra = '') =>
  `<div class="blank">${icon('route')}<h3>${text}</h3>${extra || btn('gallery', '选择走访案例', '', 'solid')}</div>`;
function planView() {
  const total = demo.plan.length,
    visited = demo.plan.filter(done).length;
  const routes = scenarios.filter((s) => s.clients.some((c) => planned(c.id)));
  return (
    pageHead(
      '拜访计划',
      '按街区安排走访，进度在两个入口间共享。',
      btn('gallery', icon('plus') + '选案例'),
    ) +
    (total
      ? `<div class="progress"><div class="row"><strong>已完成 ${visited} / ${total} 家</strong><small>剩余 ${total - visited} 家</small></div><progress value="${visited}" max="${total}"></progress></div>`
      : noData('从一条示例路线开始', btn('batch', '加入' + current().title + ' · 3 家', '', 'solid'))) +
    routes
      .map(
        (
          s,
        ) => `<div class="row group-title"><h2>${s.title}</h2>${btn('case', '查看地图' + icon('chevron'), s.id, 'link')}</div>
 ${s.clients.map((p, i) => (!planned(p.id) ? '' : `<div class="card task"><div class="row"><button class="shop-name" data-action="detail" data-id="${p.id}"><b class="num">${i + 1}</b>${p.name}</button><span class="topic">${done(p.id) ? '已拜访' : demo.arrivals[p.id] ? '已签到' : '待拜访'}</span></div><p>${p.address} · ${p.product}</p><div class="row">${done(p.id) ? `<span>${esc(done(p.id).result)}</span>` : btn('remove', '移出计划', p.id, 'quiet')}${done(p.id) ? btn('review', '查看记录', p.id) : btn('start', demo.arrivals[p.id] ? '继续记录' : '模拟签到', p.id, 'solid')}</div></div>`)).join('')}`,
      )
      .join('') +
    (visited ? btn('report', '生成' + reportName(), '', 'solid wide') : '')
  );
}
function startVisit(id) {
  const p = byId(id),
    prior = done(id);
  if (!prior) {
    if (!planned(id)) demo.plan.push(id);
    demo.arrivals[id] ??= Date.now();
    render();
    persist();
  }
  modal(
    prior ? '编辑拜访结果' : '已模拟签到',
    `<div class="kicker">${p.name} · ${clockText(demo.arrivals[id])} · 模拟到店</div>
 <div class="prompt">${p.question}</div><form id="visitForm">
 <label class="field">拜访结果<select id="result">${['有意向', '需回访', '暂不跟进', '未见负责人'].map((x) => `<option ${prior?.result === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
 <label class="field">沟通纪要<textarea id="summary" required maxlength="350" placeholder="只填写演示内容，请勿录入真实客户资料">${esc(prior?.note || '')}</textarea></label>
 ${btn('fill', '填入本店示例', id, 'link')}
 <label class="field">下一步安排<textarea id="nextAction" maxlength="220">${esc(prior?.next ?? p.next)}</textarea></label>
 <label class="field">下次跟进<input type="date" id="followDate" value="${prior?.follow ?? today(3)}"></label>
 <button class="solid wide">保存拜访结果</button></form>`,
  );
  $('result').onchange = () => {
    if ($('result').value === '暂不跟进') {
      $('followDate').value = '';
      $('nextAction').value = '';
    } else if (!$('nextAction').value) {
      $('nextAction').value = p.next;
      $('followDate').value = today(3);
    }
  };
  $('visitForm').onsubmit = (e) => {
    e.preventDefault();
    const note = $('summary').value.trim();
    if (!note) {
      inform('请填写沟通纪要');
      return;
    }
    demo.visits[id] = {
      result: $('result').value,
      note,
      next: $('nextAction').value.trim(),
      follow: $('followDate').value,
      at: prior?.at || Date.now(),
      day: prior?.day || today(),
    };
    if (!demo.clients.includes(id)) demo.clients.push(id);
    render();
    review(id);
    persist();
  };
}
function review(id) {
  const v = done(id),
    p = byId(id),
    next = p.group.clients.find((c) => planned(c.id) && !done(c.id));
  modal(
    '拜访记录',
    `<div class="kicker">${p.name} · ${v.day} · ${esc(v.result)}</div><div class="note-box"><b>沟通纪要</b><p>${esc(v.note)}</p><b>下次跟进 ${esc(v.follow)}</b><p>${esc(v.next || '暂无安排')}</p></div><div class="actions">${btn('start', '编辑记录', id)}${btn('report', reportName(), '', 'solid')}</div>${wecom() && v.result !== '暂不跟进' ? btn('draft', '拟写企微回访消息', id, 'soft wide') : ''}${next ? btn('detail', '下一站 · ' + next.name, next.id, 'soft wide') : btn('history', '查看拜访足迹', '', 'soft wide')}`,
  );
}
function bookView() {
  return (
    pageHead('我的客户', '收藏或拜访后，客户会出现在这里。') +
    `<label class="searchbox">${icon('search')}<input type="search" id="customerSearch" aria-label="搜索示例客户" placeholder="商户名称、行业、沟通纪要" value="${esc(customerSearch)}"></label>
 <div class="filters">${['全部', '待拜访', '有意向', '需回访', '到期'].map((t) => btn('filter', t, t, customerFilter === t ? 'solid' : 'soft')).join('')}</div><div id="customerResults">${customerList()}</div>`
  );
}
function customerList() {
  const filtered = demo.clients
    .map(byId)
    .filter((c) => {
      const v = done(c.id);
      return (
        (customerFilter === '全部' ||
          (customerFilter === '到期' && v?.follow && v.follow <= today()) ||
          customerFilter === (v?.result || '待拜访')) &&
        [c.name, c.type, c.product, v?.note].join(' ').includes(customerSearch.trim())
      );
    })
    .sort((a, b) => (done(a.id)?.follow || 'z').localeCompare(done(b.id)?.follow || 'z'));
  return (
    filtered
      .map((c) => {
        const v = done(c.id);
        return `<div class="card task"><div class="row"><strong>${c.name}</strong><span class="topic">${esc(v?.result || '待拜访')}</span></div><p>${c.address} · ${c.product}</p><p>${esc(v ? v.next : c.clue)}</p><div class="row"><span>${v?.follow ? '跟进 ' + esc(v.follow) : c.type}</span>${v ? btn('review', '查看记录', c.id) : btn('detail', '查看线索', c.id)}</div></div>`;
      })
      .join('') || noData(demo.clients.length ? '没有符合条件的客户' : '暂未收藏示例客户')
  );
}
const visits = () => Object.keys(demo.visits).sort((a, b) => done(b).at - done(a).at);
function historyView() {
  return (
    pageHead('拜访足迹', '按完成时间回看模拟走访。', btn('report', reportName())) +
    (visits()
      .map((id) => {
        const v = done(id),
          c = byId(id);
        return `<div class="card task"><div class="kicker">${tiny('clock', v.day + ' ' + clockText(v.at))} · ${c.group.title}</div>
 <h2>${c.name}</h2><p>${esc(v.note)}</p><div class="row">${btn('locate', '回看点位', id, 'link')}${btn('review', '拜访详情', id)}</div></div>`;
      })
      .join('') || noData('完成第一次模拟拜访后，可在这里回看'))
  );
}
function deskView() {
  const ids = visits().filter((id) => done(id).day === today());
  const next = visits()
    .filter((id) => done(id).follow)
    .sort((a, b) => done(a).follow.localeCompare(done(b).follow));
  return (
    pageHead('外拓工作台', (wecom() ? '企业微信' : '行内 App') + ' · 泉州城区支行 · 模拟客户经理') +
    `<section class="summary-box"><div class="row"><strong>今日外拓</strong><small>${today()}</small></div>
 <div class="metrics">${[
   ['待拜访', demo.plan.filter((id) => !done(id)).length],
   ['今日拜访', ids.length],
   ['今日意向', ids.filter((id) => done(id).result === '有意向').length],
   ['待跟进', next.length],
 ]
   .map(([title, n]) => `<div><b>${n}</b>${title}</div>`)
   .join('')}</div>
 ${btn('report', icon(wecom() ? 'chat' : 'bank') + '生成' + reportName(), '', 'paper wide')}</section>
 <h2 class="group-title">跟进提醒</h2>${next.map((id) => btn('review', `<span>${byId(id).name}</span><span>${esc(done(id).follow)} ${icon('chevron')}</span>`, id, 'menu-line')).join('') || '<p class="hint">保存拜访结果时选择下次跟进日期，即可在这里查看。</p>'}
 <h2 class="group-title">演示工具</h2>
 ${[
   ['sample', 'play', '载入示例结果 · ' + current().title],
   ['gallery', 'swap', '切换走访案例'],
   ['archive', 'list', '本机简报记录'],
   ['field', 'locate', '进入实地模式'],
   ['reset', 'route', '重置演示数据'],
 ]
   .map(([action, n, label]) => btn(action, tiny(n, label) + icon('chevron'), '', 'menu-line'))
   .join('')}
 <p class="hint">示例数据只保存在此浏览器。两个入口共用同一份演示记录，未连接行内系统或企业微信。切勿输入真实客户信息。</p>`
  );
}
function report() {
  const ids = visits().filter((id) => done(id).day === today());
  if (!ids.length)
    return modal(
      '今日暂无拜访记录',
      `<p class="hint">先选一家店模拟签到，填入示例并保存结果，就能生成今日简报。</p>${btn('detail', '试访 · ' + current().clients[0].name, current().clients[0].id, 'solid wide')}`,
    );
  const text = [
    wecom() ? '【企业微信 · 外拓简报示例】' : '【泉州城区支行 · 外拓日报演示】',
    today() +
      '  走访 ' +
      ids.length +
      ' 家，有意向 ' +
      ids.filter((id) => done(id).result === '有意向').length +
      ' 家',
    ...ids.map((id, i) => {
      const c = byId(id),
        v = done(id);
      return `${i + 1}. ${c.name} · ${v.result}\n${wecom() ? '' : c.group.title + ' / ' + c.product + ' / ' + clockText(v.at) + '\n' + v.note + '\n'}${v.follow ? '跟进 ' + v.follow + ' ' : ''}${v.next || '暂无安排'}`;
    }),
  ].join('\n\n');
  modal(
    reportName() + '预览',
    `<pre class="report" id="reportText">${esc(text)}</pre><p class="hint">${wecom() ? '供团队沟通使用。' : '模拟接收人 · 支行负责人。'}仅保存在本机，不会发送消息或上传至行内系统。</p><div class="actions">${btn('copy', '复制文本')}${btn('store', wecom() ? '保存简报' : '模拟上报', '', 'solid')}</div>`,
  );
}

function fieldMode(on) {
  closeModal();
  real = on;
  $('field').hidden = !on;
  $('demoNav').hidden = $('demo').hidden = on;
  document.querySelector('.host-switch').hidden = on;
  $('modeTag').textContent = on ? '实地' : '演示';
  $('modeBtn').textContent = on ? '返回演示' : '实地模式';
  document.body.classList.toggle('field-mode', on);
  if (on) {
    document.body.dataset.host = 'bank';
    openField();
  } else {
    if (data.active?.running) pauseRoute();
    render();
  }
  window.scrollTo(0, 0);
}
$('modeBtn').onclick = () => fieldMode(!real);
$('home').onclick = () => go('explore');
document.addEventListener('input', (e) => {
  if (e.target.id === 'customerSearch') {
    customerSearch = e.target.value;
    $('customerResults').innerHTML = customerList();
  }
});
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b || real) return;
  const { action, id, host, page } = b.dataset;
  if (page) return go(page);
  if (host) {
    demo.host = host;
    render();
    if (persist()) toast(wecom() ? '企业微信演示 · 可生成企微简报' : '行内 App 演示 · 可预览拜访上报');
    return;
  }
  if (!action) return;
  const p = byId(id);
  switch (action) {
    case 'sample':
      return previewSamples();
    case 'seed':
      return seed();
    case 'draft':
      return followDraft(id);
    case 'gallery':
      return gallery();
    case 'case':
      return choose(id);
    case 'locate':
      return choose(p.group.id, p.index);
    case 'marker':
    case 'focus':
      selected = p.index;
      renderMap();
      if (action === 'marker') {
        if (innerWidth <= 800) detail(id);
        else document.querySelector('.picked').scrollIntoView({ block: 'nearest' });
      } else $('demoMap').scrollIntoView({ block: 'nearest' });
      return;
    case 'zoom-in':
    case 'zoom-out':
    case 'reset-zoom':
      zoom =
        action === 'reset-zoom'
          ? 1
          : Math.min(2, Math.max(1, zoom + (action === 'zoom-in' ? 0.25 : -0.25)));
      return renderMap();
    case 'detail':
      return detail(id);
    case 'batch':
      return add(current().clients.map((c) => c.id));
    case 'add':
      return add([id]);
    case 'collect':
      if (!demo.clients.includes(id)) {
        demo.clients.push(id);
        detail(id);
        render();
        persist();
      } else inform('已在客户列表中');
      return;
    case 'remove':
      demo.plan = demo.plan.filter((x) => x !== id);
      delete demo.arrivals[id];
      break;
    case 'plan':
    case 'history':
      return go(action);
    case 'start':
      return startVisit(id);
    case 'fill':
      $('summary').value = p.clue + ' 已与客户沟通' + p.product + '需求。';
      return;
    case 'review':
      return review(id);
    case 'filter':
      customerFilter = id;
      return render();
    case 'field':
      return fieldMode(true);
    case 'report':
      return report();
    case 'copy':
      try {
        await navigator.clipboard.writeText($('draft')?.value ?? $('reportText').textContent);
        inform('已复制，请核对后使用。');
      } catch {
        if ($('draft')) {
          $('draft').select();
          inform('请手动复制回访草稿。');
          return;
        }
        const range = document.createRange();
        range.selectNodeContents($('reportText'));
        window.getSelection().removeAllRanges();
        window.getSelection().addRange(range);
        inform('请手动复制选中的文字。');
      }
      return;
    case 'store':
      demo.reports.unshift({ host: demo.host, at: Date.now(), text: $('reportText').textContent });
      demo.reports.length = Math.min(demo.reports.length, 30);
      closeModal();
      if (persist()) toast('已保存至工作台的本机简报记录，未对外发送。');
      return;
    case 'archive':
      return modal(
        '本机简报记录',
        demo.reports
          .map(
            (r) =>
              `<details><summary>${new Date(r.at).toLocaleString('zh-CN')} · ${r.host === 'bank' ? '行内上报' : '企微简报'}</summary><pre class="report">${esc(r.text)}</pre></details>`,
          )
          .join('') || '<p class="hint">暂无保存的简报。这里最多保留最近 30 条。</p>',
      );
    case 'reset':
      return modal(
        '重置演示数据',
        `<p class="hint">清除两个模拟入口的计划、收藏、拜访与简报。实地模式的数据会保留。</p><div class="actions">${btn('cancel', '取消')}${btn('clear', '确认重置', '', 'solid')}</div>`,
      );
    case 'cancel':
      return closeModal();
    case 'clear':
      demo = { ...fresh(), host: demo.host };
      customerFilter = '全部';
      customerSearch = '';
      return choose('west');
  }
  render();
  persist();
});
const params = new URLSearchParams(location.search);
if (['bank', 'wecom'].includes(params.get('host'))) demo.host = params.get('host');
if (scenarios.some((s) => s.id === params.get('case'))) demo.caseId = params.get('case');
render();
if (params.get('mode') === 'field') fieldMode(true);

function previewSamples() {
  const s = current(),
    pending = s.clients.filter((c) => !done(c.id) && !demo.arrivals[c.id]);
  if (!pending.length)
    return modal(
      '案例已有记录',
      `<p class="hint">${s.title}的商户均已签到或拜访。可在足迹中回看，或选择其他案例。</p>${btn('gallery', '切换案例', '', 'solid wide')}`,
    );
  modal(
    '载入示例结果',
    `<p class="hint">为「${s.title}」中尚未签到的 ${pending.length} 家商户生成今日拜访记录。保留已签到和已填写的内容。</p><div class="note-box">${pending.map((c) => `<b>${c.name}</b><p>${c.product} · ${sampleOutcomes[c.index]}</p>`).join('')}</div>${btn('seed', '载入并查看今日进度', '', 'solid wide')}`,
  );
}
const sampleOutcomes = ['有意向', '需回访', '未见负责人'];
function seed() {
  current().clients.forEach((c, i) => {
    if (done(c.id) || demo.arrivals[c.id]) return;
    const at = Date.now();
    if (!planned(c.id)) demo.plan.push(c.id);
    if (!demo.clients.includes(c.id)) demo.clients.push(c.id);
    demo.arrivals[c.id] = at;
    demo.visits[c.id] = {
      at,
      day: today(),
      result: sampleOutcomes[i],
      note: [
        c.clue + ' 对方希望进一步了解' + c.product + '。',
        c.clue + ' 已约在非高峰时段沟通。',
        '负责人外出，暂未核实需求。',
      ][i],
      next: i === 2 ? '先联系负责人，预约上门时间。' : c.next,
      follow: today([1, 3, 0][i]),
    };
  });
  go('desk');
  persist();
}
function followDraft(id) {
  const c = byId(id),
    v = done(id);
  const date = v.follow ? '在' + v.follow : '之后';
  const message =
    v.result === '未见负责人'
      ? `您好，想和您约个方便的时间，了解一下贵店在${c.product}方面的需求。请问哪天合适？`
      : `您好，感谢您抽时间交流。关于之前聊到的${c.product}，我可以准备一份示例，${date}再和您沟通一下。您看什么时间方便？`;
  modal(
    '企微回访草稿',
    `<p class="hint">${c.name} · 可编辑后复制，演示不会向客户发送消息。</p><label class="field">回访内容<textarea id="draft" rows="6" maxlength="500">${esc(message)}</textarea></label>${btn('copy', '复制回访草稿', '', 'solid wide')}`,
  );
}
