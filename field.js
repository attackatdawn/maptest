'use strict';
const $ = (id) => document.getElementById(id),
  icon = (n) => '<svg class="icon"><use href="#i-' + n + '"/></svg>',
  esc = (s) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
const STORE = 'xingfang-v1',
  categories = {
    all: { type: '050000|060000|170000|120100|100000' },
    dining: { type: '050000' },
    retail: { type: '060000' },
    company: { type: '170000' },
    park: { type: '', keyword: '产业园' },
    hotel: { type: '100000' },
  };
let data = { version: 1, clients: [], routes: [], active: null },
  map = null,
  destination = null,
  pois = [],
  category = 'all',
  page = 1,
  total = 0,
  searchSeq = 0,
  markers = [],
  destMarker = null,
  userMarker = null,
  ring = null,
  routeLines = [],
  watchId = null,
  locationGeneration = 0,
  lastLocation = null,
  wake = null,
  selectedPoi = null,
  nearbyBusy = false,
  recordStarting = false;
let storedVersion = null;
try {
  storedVersion = localStorage.getItem(STORE);
  const stored = JSON.parse(storedVersion || 'null');
  if (stored && Array.isArray(stored.clients) && Array.isArray(stored.routes)) data = stored;
} catch (e) {
  setTimeout(() => toast('无法读取本地数据，请在工作台检查备份。'), 500);
}
if (data.active) {
  data.active.running = false;
  data.active.since = null;
}

function toast(s) {
  $('toast').textContent = s;
  $('toast').hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => ($('toast').hidden = true), 5000);
}
function modal(title, html) {
  $('dialogTitle').textContent = title;
  $('dialogBody').innerHTML = html;
  if (!$('dialog').open) $('dialog').showModal();
  $('dialog').scrollTop = 0;
}
$('closeDialog').onclick = () => $('dialog').close();
$('dialog').addEventListener('click', (e) => {
  if (e.target === $('dialog')) {
    const r = e.target.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      e.target.close();
  }
});
function requireMap() {
  if (!map || !window.AMap?.PlaceSearch) {
    toast('地图尚未就绪，请在工作台配置地图服务。');
    return false;
  }
  return true;
}
function coords(p) {
  if (!p) return null;
  const a = Array.isArray(p)
    ? p
    : [
        typeof p.getLng === 'function' ? p.getLng() : p.lng,
        typeof p.getLat === 'function' ? p.getLat() : p.lat,
      ];
  return a.length >= 2 && a.every(Number.isFinite) ? a : null;
}
function distance(a, b) {
  const R = 6371000,
    d = Math.PI / 180,
    p = (b[1] - a[1]) * d,
    q = (b[0] - a[0]) * d;
  const h = Math.sin(p / 2) ** 2 + Math.cos(a[1] * d) * Math.cos(b[1] * d) * Math.sin(q / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(Math.min(1, h)));
}
function fmtDist(m) {
  return m < 1000 ? Math.round(m) + ' 米' : (m / 1000).toFixed(1) + ' 公里';
}
function normalPOI(p) {
  const loc = coords(p.location);
  return {
    id: String(p.id || loc?.join(',') || p.name),
    name: String(p.name || '未命名地点'),
    address: [p.pname, p.cityname, p.adname, p.address]
      .filter((v) => typeof v === 'string' && v)
      .join(' '),
    type: String(p.type || ''),
    tel: typeof p.tel === 'string' ? p.tel : '',
    location: loc,
  };
}
function hint(p) {
  if (/餐饮|购物|生活服务/.test(p.type)) return '收单 · 商户经营';
  if (/住宿|酒店/.test(p.type)) return '收单 · 企业结算';
  if (/产业园|工业园/.test(p.name)) return '园区走访 · 企业服务';
  return '对公结算 · 代发服务';
}
function readableError(value, fallback = '服务暂时不可用，请稍后重试。') {
  const message = typeof value === 'string' ? value : value?.info || value?.message || '';
  const hints = {
    INVALID_USER_KEY: '地图密钥无效，请检查配置。',
    INVALID_USER_SCODE: '地图安全密钥或域名配置不正确。',
    USERKEY_PLAT_NOMATCH: '地图密钥类型不匹配，请使用网页地图密钥。',
    USER_DAILY_QUERY_OVER_LIMIT: '地图服务今日调用额度已用完。',
    USERKEY_RECYCLED: '地图密钥已失效，请更新配置。',
    INVALID_USER_DOMAIN: '当前网址不在地图域名白名单中。',
  };
  return hints[message] || (!message || /[A-Za-z]/.test(message) ? fallback : message);
}
function failMap(message) {
  map = null;
  message = readableError(message, '地图连接失败，请检查网络和地图配置后重试。');
  $('mapStatus').textContent = '地图连接失败';
  $('mapServiceStatus').textContent = '未连接';
  $('mapNotice').hidden = false;
  $('mapNotice').innerHTML =
    '<strong>暂时无法连接地图</strong><p>' +
    esc(message) +
    '</p><button class="smallbtn" id="retryMap">重新连接</button>';
  $('retryMap').onclick = connectFieldMap;
}
async function initMap() {
  try {
    const { key, serviceHost } = readMapConfig();
    if (!key || !serviceHost) {
      showConnection();
      return;
    }
    window._AMapSecurityConfig = { serviceHost };
    await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src =
        'https://webapi.amap.com/maps?v=2.0&key=' +
        encodeURIComponent(key) +
        '&plugin=AMap.PlaceSearch,AMap.Scale';
      s.onload = resolve;
      s.onerror = () => reject(Error('地图脚本加载失败，请检查网络。'));
      document.head.appendChild(s);
      setTimeout(() => reject(Error('连接超时，请检查网络与高德域名白名单。')), 20000);
    });
    map = new AMap.Map('map', {
      zoom: 12,
      lang: 'zh_cn',
      viewMode: '2D',
      mapStyle: 'amap://styles/normal',
      showIndoorMap: false,
    });
    map.addControl(new AMap.Scale({ position: 'LB', offset: new AMap.Pixel(15, 8) }));
    $('mapNotice').hidden = true;
    $('mapStatus').textContent = '高德地图 · 待选择目的地';
    $('mapServiceStatus').textContent = '已连接';
    $('mapDot').classList.add('live');
    if (data.active) drawRoute(data.active);
    map.on('click', (e) => {
      if (selecting) {
        selecting = false;
        setDestination({ name: '地图选定位置', location: coords(e.lnglat) });
        toast('已选择地图位置');
      }
    });
  } catch (e) {
    failMap(e.message);
  }
}
let selecting = false;
$('useCenter').onclick = () => {
  if (!requireMap()) return;
  setView('discover');
  selecting = true;
  toast('点击地图上的位置，设为商机搜索中心');
  if (innerWidth <= 800) $('map').scrollIntoView({ behavior: 'smooth', block: 'center' });
};
$('zoomIn').onclick = () => map?.zoomIn();
$('zoomOut').onclick = () => map?.zoomOut();
let destinationSeq = 0;
$('destinationForm').onsubmit = (e) => {
  e.preventDefault();
  const q = $('destinationInput').value.trim();
  if (!q) return;
  if (!map) {
    const url = new URL('https://uri.amap.com/search');
    url.searchParams.set('keyword', q);
    url.searchParams.set('view', 'map');
    url.searchParams.set('src', 'xingfang');
    const city = $('cityInput').value.trim();
    if (city) url.searchParams.set('city', city);
    modal(
      '在高德地图中搜索',
      '<p class="hint">将把关键词「' +
        esc(q) +
        '」和所填城市提供给高德地图，在新页面查看结果。站内搜索需在工作台配置地图服务。</p><a class="solid wide" target="_blank" rel="noopener noreferrer" href="' +
        esc(url.href) +
        '">打开高德地图 ↗</a>',
    );
    return;
  }
  if (!requireMap()) return;
  const seq = ++destinationSeq;
  modal('选择拜访目的地', '<div class="empty loading">正在搜索地点…</div>');
  const ps = new AMap.PlaceSearch({
    city: $('cityInput').value.trim() || '全国',
    pageSize: 15,
    extensions: 'all',
  });
  const timer = setTimeout(() => {
    if (seq === destinationSeq) modal('搜索超时', '<div class="empty">请检查网络后重新搜索。</div>');
  }, 18000);
  ps.search(q, (status, result) => {
    clearTimeout(timer);
    if (seq !== destinationSeq) return;
    if (status !== 'complete') {
      modal(
        '未找到目的地',
        '<div class="empty">' +
          esc(
            status === 'no_data'
              ? '试试添加城市名或更换关键词。'
              : '地点查询失败：' + readableError(result, '请检查地图密钥权限、域名白名单和服务额度。'),
          ) +
          '</div>',
      );
      return;
    }
    const list = (result.poiList?.pois || []).map(normalPOI).filter((p) => p.location);
    modal(
      '选择拜访目的地',
      list.length
        ? list
            .map(
              (p, i) =>
                '<button class="result" data-dest="' +
                i +
                '"><strong>' +
                esc(p.name) +
                '</strong><small>' +
                esc(p.address) +
                '</small></button>',
            )
            .join('')
        : '<div class="empty">没有带坐标的地点，请换一个关键词。</div>',
    );
    document.querySelectorAll('[data-dest]').forEach(
      (b) =>
        (b.onclick = () => {
          $('dialog').close();
          setDestination(list[+b.dataset.dest]);
        }),
    );
  });
};
function setDestination(p) {
  if (!p?.location || !requireMap()) return;
  selecting = false;
  destination = p;
  $('destinationName').textContent = p.name;
  map.setZoomAndCenter(15, p.location);
  if (destMarker) map.remove(destMarker);
  destMarker = new AMap.Marker({
    position: p.location,
    content: '<div class="pin dest"><span>访</span></div>',
    offset: new AMap.Pixel(-15, -30),
  });
  map.add(destMarker);
  $('mapStatus').textContent = '以目的地为中心搜索';
  searchNearby();
}
let lastQuery = '';
function searchNearby(append = false) {
  if (!requireMap()) return;
  if (!destination) {
    toast('请先搜索目的地、地图选点或定位当前位置。');
    return;
  }
  const seq = ++searchSeq;
  nearbyBusy = true;
  const keyword = $('nearbyKeyword').value.trim();
  if (append && lastQuery !== keyword) append = false;
  if (!append) {
    lastQuery = keyword;
    page = 1;
    pois = [];
    map.remove(markers);
    markers = [];
    $('loadMore').hidden = true;
    renderPois();
  } else page++;
  const center = [...destination.location],
    radius = +$('radius').value,
    c = categories[category];
  $('loadMore').disabled = true;
  $('resultCount').textContent = '正在发现周边商机…';
  if (!append) $('poiList').innerHTML = '<div class="empty loading">正在查找附近的商户与企业…</div>';
  if (ring) map.remove(ring);
  ring = new AMap.Circle({
    center,
    radius,
    strokeColor: '#397bdf',
    strokeWeight: 1,
    strokeOpacity: 0.35,
    fillColor: '#83b2f4',
    fillOpacity: 0.07,
  });
  map.add(ring);
  const opts = {
    type: c.type,
    pageSize: 20,
    pageIndex: page,
    extensions: 'all',
    sortrule: 'distance',
  };
  const ps = new AMap.PlaceSearch(opts);
  let settled = false;
  const finish = (status, r) => {
    if (settled || seq !== searchSeq) return;
    settled = true;
    nearbyBusy = false;
    clearTimeout(timer);
    $('loadMore').disabled = false;
    if (status === 'complete') {
      const list = (r.poiList?.pois || []).map(normalPOI).filter((p) => p.location);
      const seen = new Set(pois.map((p) => p.id));
      list.forEach((p) => {
        p.distance = distance(center, p.location);
        if (!seen.has(p.id)) {
          pois.push(p);
          seen.add(p.id);
        }
      });
      total = Number(r.poiList?.count) || pois.length;
      pois.sort((a, b) => a.distance - b.distance);
      renderPois();
      $('resultCount').textContent = '已发现 ' + pois.length + ' 个地点';
      $('loadMore').hidden = page * 20 >= total || !list.length;
      renderMarkers();
    } else if (status === 'no_data') {
      if (append) page--;
      renderPois();
      $('resultCount').textContent = pois.length
        ? '已发现 ' + pois.length + ' 个地点'
        : '附近暂无匹配地点';
      $('loadMore').hidden = true;
    } else {
      if (append) page--;
      $('resultCount').textContent = '查询未成功';
      if (!append)
        $('poiList').innerHTML =
          '<div class="empty"><strong>暂时无法获取商机</strong>' +
          esc(readableError(r, '请检查网络、地图密钥权限、域名白名单与服务额度。')) +
          '</div>';
      toast('商机查询失败，请稍后重试。');
    }
  };
  const timer = setTimeout(() => finish('error', { info: '搜索超时，请检查网络后重试。' }), 18000);
  ps.searchNearBy($('nearbyKeyword').value.trim() || c.keyword || '', center, radius, finish);
}
$('nearbyForm').onsubmit = (e) => {
  e.preventDefault();
  searchNearby();
};
$('radius').onchange = () => {
  if (destination) searchNearby();
};
$('loadMore').onclick = () => {
  if (!nearbyBusy) searchNearby(true);
};
document.querySelectorAll('[data-category]').forEach(
  (b) =>
    (b.onclick = () => {
      category = b.dataset.category;
      document
        .querySelectorAll('[data-category]')
        .forEach((n) => n.classList.toggle('active', n === b));
      if (destination) searchNearby();
    }),
);
function poiCard(p, i) {
  const saved = data.clients.some((c) => c.id === p.id);
  return (
    '<article class="card"><div class="poi-top"><div class="poi-icon">' +
    icon('shop') +
    '</div><div class="poi-main"><h3>' +
    esc(p.name) +
    '</h3><p>' +
    esc(p.address || '暂无地址') +
    '</p></div><span class="distance">' +
    fmtDist(p.distance || 0) +
    '</span></div><div class="tags"><span class="tag">' +
    esc(p.type.split(';')[0] || '商户 / 企业') +
    '</span><span class="tag warm">' +
    esc(hint(p)) +
    '</span></div><div class="cardfoot"><button class="textbtn" data-detail="' +
    i +
    '">查看详情 ↗</button><button class="smallbtn ' +
    (saved ? '' : 'primary') +
    '" data-save="' +
    i +
    '">' +
    (saved ? '已收藏' : '＋ 收藏客户') +
    '</button></div></article>'
  );
}
function renderPois() {
  $('poiList').innerHTML = pois.length
    ? pois.map(poiCard).join('')
    : '<div class="empty">' +
      icon('search') +
      '<strong>这里还没有匹配的商机</strong>试试扩大范围或更换行业关键词。</div>';
  $('poiList')
    .querySelectorAll('[data-detail]')
    .forEach((b) => (b.onclick = () => showPoi(pois[+b.dataset.detail])));
  $('poiList')
    .querySelectorAll('[data-save]')
    .forEach((b) => (b.onclick = () => saveClient(pois[+b.dataset.save])));
}
function renderMarkers() {
  map.remove(markers);
  markers = pois.map((p, i) => {
    const m = new AMap.Marker({
      position: p.location,
      content: '<div class="pin"><span>' + (i + 1) + '</span></div>',
      offset: new AMap.Pixel(-15, -30),
    });
    m.on('click', () => showPoi(p));
    return m;
  });
  if (markers.length) map.add(markers);
}

const MAP_SESSION = 'xingfang-map-session';
let fieldClock = null;
let mapConnecting = false;

function save() {
  try {
    if (localStorage.getItem(STORE) !== storedVersion) {
      toast('其他页面已修改记录。请先导出本页备份，再刷新页面，避免覆盖新记录。');
      return false;
    }
    const record = { ...data };
    if (Array.isArray(data.fieldPlan)) {
      const ids = new Set(data.clients.map((c) => c.id));
      record.fieldPlan = [...new Set(data.fieldPlan)].filter((id) => ids.has(id));
    }
    const next = JSON.stringify(record);
    localStorage.setItem(STORE, next);
    storedVersion = next;
    if (record.fieldPlan) data.fieldPlan = record.fieldPlan;
    refreshPlanCount();
    return true;
  } catch {
    toast('写入失败，浏览器存储不可用或已满。请导出备份。');
    return false;
  }
}

function plannedIds() {
  return Array.isArray(data.fieldPlan) ? data.fieldPlan : [];
}

function refreshPlanCount() {
  $('fieldPlan').textContent = '实地拜访计划 · ' + plannedIds().length;
}

function planReal(p) {
  if (!p) return;
  if (!data.clients.some((c) => c.id === p.id) && !saveClient(p)) return;
  if (plannedIds().includes(p.id)) {
    showFieldPlan();
    return;
  }
  if (saveRecords({ fieldPlan: [...plannedIds(), p.id] })) {
    toast('已加入实地拜访计划，可在“工作台”查看。');
  }
}

function showFieldPlan() {
  const clients = new Map(data.clients.map((c) => [c.id, c]));
  const plan = plannedIds()
    .map((id) => clients.get(id))
    .filter(Boolean);
  modal(
    '实地拜访计划',
    plan.length
      ? plan
          .map(
            (c, i) => `
    <article class="card">
      <div class="poi-top">
        <div class="poi-main">
          <h3>${i + 1}. ${esc(c.name)}</h3>
          <p>${esc(c.address || '暂无地址')}</p>
        </div>
        <span class="tag">${esc(c.status)}</span>
      </div>
      <div class="cardfoot">
        <button class="textbtn" data-remove-stop="${i}">移出计划</button>
        <a class="textbtn" target="_blank" rel="noopener noreferrer" href="${esc(navigation(c))}">导航 ↗</a>
        <button class="smallbtn primary" data-follow-stop="${i}">记录跟进</button>
      </div>
    </article>`,
          )
          .join('')
      : '<div class="empty"><strong>尚未添加拜访客户</strong>在客户列表或商户详情中点击“加入计划”。</div>',
  );
  $('dialogBody')
    .querySelectorAll('[data-remove-stop]')
    .forEach((button) => {
      button.onclick = () => {
        const c = plan[Number(button.dataset.removeStop)];
        if (saveRecords({ fieldPlan: plannedIds().filter((id) => id !== c.id) })) showFieldPlan();
      };
    });
  $('dialogBody')
    .querySelectorAll('[data-follow-stop]')
    .forEach((button) => {
      button.onclick = () => editClient(plan[Number(button.dataset.followStop)].id);
    });
}

function parseMapConfig(key, address) {
  if (typeof key !== 'string' || !/^[a-zA-Z0-9_-]{8,100}$/.test(key)) return null;
  if (typeof address !== 'string' || !/^https:\/\//i.test(address)) return null;
  try {
    const url = new URL(address);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
      return null;
    return { key, serviceHost: url.href.replace(/\/+$/, '') };
  } catch {
    return null;
  }
}

function readMapConfig() {
  try {
    const config = JSON.parse(sessionStorage.getItem(MAP_SESSION));
    return parseMapConfig(config?.key, config?.serviceHost) || {};
  } catch {
    return {};
  }
}

function showConnection() {
  $('mapStatus').textContent = '外部搜索';
  $('mapServiceStatus').textContent = '未配置';
  $('mapDot').classList.remove('live');
  $('mapNotice').hidden = false;
  $('mapNotice').innerHTML = `
    <strong>实地走访</strong>
    <p>可直接搜索并跳转高德地图，或记录轨迹。站内地图需要配置服务。</p>
    <button class="smallbtn primary" id="setupMap">配置地图服务</button>`;
  $('setupMap').onclick = mapConnect;
}

function mapConnect() {
  if (mapConnecting) return toast('地图正在连接，请稍候。');
  const config = readMapConfig();
  modal(
    '配置地图服务',
    `
    <form id="mapConfigForm" autocomplete="off">
      <div class="mutedbox">仅在本标签页会话中保存。请使用可信的 HTTPS 代理，在服务端配置安全密钥。不要在此填写安全密钥。</div>
      <label class="field">高德 JavaScript API Key
        <input id="mapKey" type="password" maxlength="100" required autocomplete="off" placeholder="网页端 JS Key">
      </label>
      <label class="field">地图代理地址
        <input id="mapProxy" type="url" required placeholder="https://example.org/_AMapService" autocomplete="off">
      </label>
      <p class="privacy" role="alert" id="configMessage"></p>
      <button class="startbtn wide">保存并连接</button>
      ${config.key ? '<button type="button" class="textbtn wide" id="forgetMap">清除此标签页配置</button>' : ''}
    </form>`,
  );
  $('mapKey').value = config.key || '';
  $('mapProxy').value = config.serviceHost || '';
  const change = (next) => {
    const needsReload = Boolean(map || window.AMap);
    if (needsReload && (data.active?.running || recordStarting)) {
      $('configMessage').textContent = '请先暂停轨迹记录，再更改已连接的地图配置。';
      return;
    }
    if (needsReload && !confirm('切换地图配置需要刷新页面。确认继续？')) return;
    try {
      if (next) sessionStorage.setItem(MAP_SESSION, JSON.stringify(next));
      else sessionStorage.removeItem(MAP_SESSION);
    } catch {
      $('configMessage').textContent = '当前浏览器无法使用会话存储，请检查隐私设置。';
      return;
    }
    $('dialog').close();
    if (needsReload) return location.reload();
    if (!next) return showConnection();
    setView('discover');
    connectFieldMap();
  };
  $('mapConfigForm').onsubmit = (event) => {
    event.preventDefault();
    const next = parseMapConfig($('mapKey').value.trim(), $('mapProxy').value.trim());
    if (!next) {
      $('configMessage').textContent =
        '请核对网页端 JS Key 和 HTTPS 代理地址，地址中请勿包含账号、密码、查询参数或锚点。';
      return;
    }
    change(next);
  };
  if ($('forgetMap')) $('forgetMap').onclick = () => change(null);
}

async function connectFieldMap() {
  if (map || mapConnecting) return;
  if (!readMapConfig().key) return showConnection();
  mapConnecting = true;
  $('mapStatus').textContent = '正在连接高德地图';
  $('mapServiceStatus').textContent = '正在连接';
  $('mapNotice').hidden = false;
  $('mapNotice').innerHTML = '<strong>正在连接高德地图…</strong>';
  try {
    await initMap();
  } finally {
    mapConnecting = false;
  }
}

$('mapConnect').onclick = mapConnect;
$('fieldPlan').onclick = showFieldPlan;
$('helpBtn').onclick = () =>
  modal(
    '实地模式使用说明',
    `
  <div class="dialogbody">
    <p>在工作台配置地图服务后，搜索目的地或地图选点，按行业和半径筛选商户。</p>
    <p>收藏商户并加入实地拜访计划，在工作台查看计划、发起导航、记录跟进。</p>
    <p>点击“开始记录”并允许定位，结束后在足迹页查看或导出路线。</p>
    <div class="mutedbox">定位需要安全连接和设备授权。切到后台会暂停路线，返回后请点击继续。</div>
    <p>实地数据与演示案例分开，仅保存在当前浏览器。请在工作台定期备份。</p>
  </div>`,
  );

function setView(name) {
  document.body.dataset.view = name;
  const field = $('field');
  field.querySelectorAll('[data-discover]').forEach((el) => (el.hidden = name !== 'discover'));
  for (const key of ['clients', 'routes', 'settings']) $(key + 'View').hidden = key !== name;
  field.querySelectorAll('.nav button').forEach((button) => {
    const active = button.dataset.view === name;
    button.classList.toggle('active', active);
    button.setAttribute('aria-current', active ? 'page' : 'false');
  });
  selecting = false;
  if (name === 'clients') renderClients();
  if (name === 'routes') renderRoutes();
  if (name === 'settings') refreshPlanCount();
  if (name === 'discover') requestAnimationFrame(() => map?.resize());
  field.querySelector('.sidebar').scrollTop = 0;
  if (innerWidth <= 800) window.scrollTo({ top: 0, behavior: 'instant' });
}

$('field')
  .querySelectorAll('.nav button')
  .forEach((button) => {
    button.onclick = () => setView(button.dataset.view);
  });

function openField() {
  if (fieldClock === null) {
    renderRoutes();
    updateRecord();
    fieldClock = setInterval(updateRecord, 1000);
  }
  setView('discover');
  connectFieldMap();
}
