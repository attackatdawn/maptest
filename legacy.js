'use strict';

// Real customer records and GPS traces keep their original v1 storage format.
const followStatuses = ['待拜访', '跟进中', '已合作', '暂不跟进'];

// Only swap top-level references, so a rejected write can restore the exact
// previous state without copying all historical GPS points.
function saveRecords(changes) {
  const previous = {};
  for (const key of Object.keys(changes)) previous[key] = data[key];
  Object.assign(data, changes);
  if (save()) return true;
  Object.assign(data, previous);
  if ($('dialog').open) {
    // The native dialog can obscure toasts outside the browser's top layer.
    let warning = $('writeWarning');
    if (!warning) {
      warning = document.createElement('p');
      warning.id = 'writeWarning';
      warning.className = 'banner';
      warning.setAttribute('role', 'alert');
      $('dialogBody').append(warning);
    }
    warning.textContent = $('toast').textContent || '写入失败，当前变更尚未保存。';
    warning.scrollIntoView({ block: 'nearest' });
  }
  return false;
}

function navigation(p) {
  return (
    'https://uri.amap.com/navigation?to=' +
    p.location.join(',') +
    ',' +
    encodeURIComponent(p.name) +
    '&mode=car&coordinate=gaode&callnative=1&src=xingfang'
  );
}

function showPoi(p) {
  if (!p) return;
  selectedPoi = p;
  const tel = String(p.tel || '')
    .split(';')[0]
    .trim();
  const phone = tel.replace(/[^+\d-]/g, '');
  modal(
    p.name,
    `
    <div class="dialogbody">
      <p>${esc(p.address || '暂无地址')}</p>
      <p>${esc(p.type || '商户 / 企业')}</p>
      <div class="mutedbox">可从${esc(hint(p))}切入，拜访时请先确认客户需求。</div>
      <p>商户电话　${phone ? `<a href="tel:${esc(phone)}">${esc(tel)}</a>` : '暂无电话'}</p>
    </div>
    <div class="actions">
      <a class="startbtn" style="text-decoration:none" target="_blank" rel="noopener noreferrer"
         href="${esc(navigation(p))}">导航前往 ↗</a>
      <button class="smallbtn" id="detailSave">收藏 / 跟进</button>
    </div>
    <button class="smallbtn wide" id="detailPlan">加入拜访计划</button>
    <button class="textbtn wide" id="detailCenter">以此为中心查周边</button>
  `,
  );
  $('detailSave').onclick = () => {
    if (data.clients.some((c) => c.id === p.id) || saveClient(p)) editClient(p.id);
  };
  $('detailPlan').onclick = () => {
    $('dialog').close();
    planReal(p);
  };
  $('detailCenter').onclick = () => {
    $('dialog').close();
    if (!requireMap()) return;
    setView('discover');
    setDestination(p);
  };
}

function saveClient(p) {
  if (data.clients.some((c) => c.id === p.id)) {
    toast('已在客户列表中');
    return true;
  }
  const now = Date.now();
  const record = {
    ...p,
    status: '待拜访',
    contact: '',
    note: '',
    nextDate: '',
    createdAt: now,
    updatedAt: now,
  };
  if (!saveRecords({ clients: [record, ...data.clients] })) return false;
  toast('已加入我的客户');
  renderPois();
  renderClients();
  return true;
}

function renderClients() {
  $('clientTotal').textContent = data.clients.length;
  $('followTotal').textContent = data.clients.filter((c) => c.status === '跟进中').length;
  const query = $('clientFilter').value.trim().toLowerCase();
  const status = $('statusFilter').value;
  const list = data.clients.filter(
    (c) =>
      (!status || c.status === status) &&
      [c.name, c.address, c.note, c.contact].join(' ').toLowerCase().includes(query),
  );
  $('clientList').innerHTML = list.length
    ? list
        .map(
          (c) => `
    <article class="card">
      <div class="poi-top">
        <div class="poi-icon">${icon('shop')}</div>
        <div class="poi-main"><h3>${esc(c.name)}</h3><p>${esc(c.address || '暂无地址')}</p></div>
      </div>
      <div class="tags">
        <span class="tag">${esc(c.status)}</span>
        ${c.nextDate ? `<span class="tag warm">下次跟进 ${esc(c.nextDate)}</span>` : ''}
      </div>
      ${c.note ? `<p class="sub">${esc(c.note)}</p>` : ''}
      <div class="cardfoot">
        <button class="textbtn" data-client-location="${esc(c.id)}">位置 / 导航</button>
        <button class="smallbtn" data-plan-client="${esc(c.id)}">加入计划</button>
        <button class="smallbtn primary" data-edit="${esc(c.id)}">记录跟进</button>
      </div>
    </article>
  `,
        )
        .join('')
    : `<div class="empty">${icon('users')}${
        data.clients.length
          ? '<strong>没有匹配的客户</strong>请更换关键词或跟进状态。'
          : '<strong>还没有收藏客户</strong>在地图搜索中收藏商户后，即可记录跟进情况。'
      }</div>`;
}

$('clientFilter').oninput = renderClients;
$('statusFilter').onchange = renderClients;
$('clientList').onclick = (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  const { edit, clientLocation, planClient } = button.dataset;
  if (edit) editClient(edit);
  if (clientLocation) showPoi(data.clients.find((c) => c.id === clientLocation));
  if (planClient) planReal(data.clients.find((c) => c.id === planClient));
};

function editClient(id) {
  const c = data.clients.find((item) => item.id === id);
  if (!c) return;
  modal(
    '客户跟进',
    `
    <form id="editForm">
      <p>${esc(c.name)}</p>
      <label class="field">跟进状态
        <select id="editStatus">
          ${followStatuses.map((s) => `<option${s === c.status ? ' selected' : ''}>${s}</option>`).join('')}
        </select>
      </label>
      <label class="field">联系人 / 联系方式
        <input id="editContact" maxlength="150" value="${esc(c.contact)}" placeholder="仅填写经客户同意留存的信息">
      </label>
      <label class="field">下次跟进日期
        <input id="editDate" type="date" value="${esc(c.nextDate)}">
      </label>
      <label class="field">拜访备注
        <textarea id="editNote" maxlength="2000" placeholder="沟通情况、需求与下一步安排">${esc(c.note)}</textarea>
      </label>
      <button class="startbtn wide">保存跟进记录</button>
      <button type="button" class="textbtn wide" id="removeClient">移除此客户</button>
    </form>
  `,
  );
  $('editForm').onsubmit = (event) => {
    event.preventDefault();
    const edited = {
      ...c,
      status: $('editStatus').value,
      contact: $('editContact').value.trim(),
      note: $('editNote').value.trim(),
      nextDate: $('editDate').value,
      updatedAt: Date.now(),
    };
    if (!saveRecords({ clients: data.clients.map((item) => (item.id === id ? edited : item)) })) return;
    $('dialog').close();
    toast('跟进记录已保存');
    renderClients();
  };
  $('removeClient').onclick = () => {
    if (!confirm(`移除“${c.name}”及其跟进备注？`)) return;
    if (!saveRecords({ clients: data.clients.filter((item) => item.id !== id) })) return;
    $('dialog').close();
    renderClients();
    renderPois();
  };
}

// Browser Geolocation yields WGS-84. AMap uses GCJ-02 in mainland China.
function toGCJ(lng, lat) {
  if (lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271) return [lng, lat];
  const pi = Math.PI,
    x = lng - 105,
    y = lat - 35;
  let dlat = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  let dlng = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  dlat += ((20 * Math.sin(6 * x * pi) + 20 * Math.sin(2 * x * pi)) * 2) / 3;
  dlat += ((20 * Math.sin(y * pi) + 40 * Math.sin((y / 3) * pi)) * 2) / 3;
  dlat += ((160 * Math.sin((y / 12) * pi) + 320 * Math.sin((y * pi) / 30)) * 2) / 3;
  dlng += ((20 * Math.sin(6 * x * pi) + 20 * Math.sin(2 * x * pi)) * 2) / 3;
  dlng += ((20 * Math.sin(x * pi) + 40 * Math.sin((x / 3) * pi)) * 2) / 3;
  dlng += ((150 * Math.sin((x / 12) * pi) + 300 * Math.sin((x / 30) * pi)) * 2) / 3;
  const rad = (lat / 180) * pi,
    sin = Math.sin(rad);
  const eccentricity = 0.00669342162296594323;
  const magic = 1 - eccentricity * sin * sin,
    sqrt = Math.sqrt(magic);
  return [
    lng + (dlng * 180) / ((6378245 / sqrt) * Math.cos(rad) * pi),
    lat + (dlat * 180) / (((6378245 * (1 - eccentricity)) / (magic * sqrt)) * pi),
  ];
}

function fromGCJ(p) {
  let guess = [...p];
  for (let i = 0; i < 5; i++) {
    const projected = toGCJ(...guess);
    guess = [guess[0] + p[0] - projected[0], guess[1] + p[1] - projected[1]];
  }
  return guess;
}

function geoError(e) {
  if (e.code === 1) return '定位权限被拒绝，请在浏览器或系统设置中允许定位。';
  if (e.code === 3) return '定位超时，请到信号良好的位置重试。';
  return '暂时无法定位，请开启系统定位并检查网络。';
}

function geoAvailable() {
  if (!window.isSecureContext) {
    toast('定位需要安全连接或本机预览地址。');
    return false;
  }
  if (!navigator.geolocation) {
    toast('当前浏览器不支持定位，请使用手机系统浏览器。');
    return false;
  }
  return true;
}

function showUser(p) {
  lastLocation = p;
  if (!map) return;
  if (userMarker) userMarker.setPosition(p);
  else {
    userMarker = new AMap.Marker({
      position: p,
      content: '<div class="userpin"></div>',
      offset: new AMap.Pixel(-9, -9),
      zIndex: 150,
    });
    map.add(userMarker);
  }
}

const geoOptions = { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 };

$('locateBtn').onclick = () => {
  if (!geoAvailable() || !requireMap()) return;
  $('locateBtn').disabled = true;
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      $('locateBtn').disabled = false;
      const point = toGCJ(pos.coords.longitude, pos.coords.latitude);
      showUser(point);
      if (pos.coords.accuracy > 200) toast('定位精度较低，可通过地图选点调整搜索中心。');
      setDestination({ name: '我的当前位置', location: point });
    },
    (error) => {
      $('locateBtn').disabled = false;
      toast(geoError(error));
    },
    { ...geoOptions, timeout: 15000 },
  );
};

function routeLength(r) {
  let meters = 0;
  for (const segment of r.segments) {
    for (let i = 1; i < segment.length; i++) {
      meters += distance(segment[i - 1].location, segment[i].location);
    }
  }
  return meters;
}

function duration(r) {
  const current = r.running && r.since ? Math.max(0, Date.now() - r.since) : 0;
  return (r.elapsed || 0) + current;
}

function timeText(ms) {
  const seconds = Math.floor(ms / 1000);
  return (
    String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0')
  );
}

// The clock ticks once a second. Recalculate distance only on actual fixes.
let displayedRoute, displayedRunning;
function updateRecord() {
  const r = data.active;
  $('liveTime').textContent = r ? timeText(duration(r)) : '00:00';
  if (r === displayedRoute && r?.running === displayedRunning) return;
  displayedRoute = r;
  displayedRunning = r?.running;
  $('liveKm').textContent = r ? (routeLength(r) / 1000).toFixed(2) : '0.00';
  $('recordStatus').textContent = r
    ? r.running
      ? '正在记录拜访路线'
      : '路线已暂停'
    : '开启今天的拜访';
  $('recordHint').textContent = r
    ? r.running
      ? '保持页面在前台，持续记录定位'
      : '点击继续，记录下一段路线'
    : '记录路线，回顾每次拜访';
  const action = r ? (r.running ? '暂停' : '继续记录') : '开始记录';
  $('recordBtn').innerHTML = icon(r?.running ? 'pause' : 'play') + '<span>' + action + '</span>';
  $('finishBtn').hidden = !r;
}

async function holdScreen() {
  const generation = locationGeneration;
  try {
    const lock = await navigator.wakeLock?.request('screen');
    if (generation !== locationGeneration) await lock?.release();
    else wake = lock;
  } catch {
    // The browser may decline a wake lock. Foreground recording still works.
  }
}

function releaseScreen() {
  wake?.release().catch(() => {});
  wake = null;
}

function validFix(pos) {
  return (
    Number.isFinite(pos.coords.accuracy) &&
    pos.coords.accuracy <= 100 &&
    Number.isFinite(pos.timestamp) &&
    Date.now() - pos.timestamp <= 30000
  );
}

function gpsPoint(pos) {
  const { longitude, latitude, accuracy } = pos.coords;
  return { location: toGCJ(longitude, latitude), time: pos.timestamp, accuracy };
}

function capture(pos, generation) {
  if (generation !== locationGeneration || !data.active?.running) return;
  if (!validFix(pos)) {
    $('recordHint').textContent = '定位精度不足，等待更准确的位置';
    return;
  }
  const point = gpsPoint(pos);
  const r = data.active;
  let segment = r.segments[r.segments.length - 1];
  const last = segment[segment.length - 1];
  if (last) {
    const dt = (point.time - last.time) / 1000;
    if (dt <= 0) return;
    const meters = distance(last.location, point.location);
    // Do not connect the path across gaps or count GPS jumps as travel.
    if (dt > 90) {
      segment = [];
      r.segments.push(segment);
    } else if (meters / dt > 55 || meters < Math.max(8, Math.min(point.accuracy, 30) / 2)) {
      return;
    }
  }
  segment.push(point);
  showUser(point.location);
  $('recordHint').textContent = `定位精度约 ${Math.round(point.accuracy)} 米 · 记录中`;
  if (segment.length === 1) map?.setZoomAndCenter(16, point.location);
  drawRoute(r);
  r.elapsed = duration(r);
  r.since = Date.now();
  $('liveKm').textContent = (routeLength(r) / 1000).toFixed(2);
  if (!save()) {
    // Retain unsaved fixes in memory for export, but stop collecting new data.
    stopTracking();
    return;
  }
  updateRecord();
}

function startWatch() {
  const generation = ++locationGeneration;
  watchId = navigator.geolocation.watchPosition(
    (pos) => capture(pos, generation),
    (error) => {
      if (generation !== locationGeneration) return;
      if (pauseRoute()) toast(geoError(error));
    },
    geoOptions,
  );
  holdScreen();
}

function stopTracking() {
  const r = data.active;
  if (!r?.running) return;
  r.elapsed = duration(r);
  r.running = false;
  r.since = null;
  locationGeneration++;
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
  releaseScreen();
  updateRecord();
  renderRoutes();
}

function pauseRoute() {
  if (!data.active?.running) return true;
  stopTracking();
  return save();
}

function toggleRecord() {
  if (recordStarting) return;
  if (data.active?.running) {
    if (pauseRoute()) toast('已暂停，继续后将记录新的一段');
    return;
  }
  if (!geoAvailable()) return;
  if (data.active) {
    const resumed = {
      ...data.active,
      running: true,
      since: Date.now(),
      segments: [...data.active.segments.filter((s) => s.length), []],
    };
    if (!saveRecords({ active: resumed })) return;
    startWatch();
    updateRecord();
    renderRoutes();
    return;
  }
  modal(
    '开始一段新的拜访',
    `
    <p class="dialogbody">记录将获取你的位置，保存在当前浏览器。请保持页面在前台，切换应用或锁屏可能中断记录。</p>
    <label class="field">路线名称
      <input id="routeName" maxlength="80" value="${esc(destination?.name ? destination.name + '拜访' : '我的拜访路线')}">
    </label>
    <button id="confirmStart" class="startbtn wide">允许定位并开始记录</button>
  `,
  );
  $('confirmStart').onclick = () => {
    const name = $('routeName').value.trim() || '我的拜访路线';
    $('dialog').close();
    recordStarting = true;
    $('recordBtn').disabled = true;
    toast('正在获取起点位置…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        recordStarting = false;
        $('recordBtn').disabled = false;
        if (document.hidden) return toast('页面已切到后台，请回到页面重新开始。');
        if (data.active) return toast('已有未结束的路线，请先处理。');
        if (!validFix(pos)) return toast('定位精度不足或位置已过时，请到开阔处重试。');
        const point = gpsPoint(pos);
        const now = Date.now();
        const active = {
          id: crypto.randomUUID(),
          name,
          startedAt: now,
          elapsed: 0,
          since: now,
          running: true,
          segments: [[point]],
        };
        if (!saveRecords({ active })) return;
        showUser(point.location);
        map?.setZoomAndCenter(16, point.location);
        drawRoute(active);
        startWatch();
        updateRecord();
        renderRoutes();
        toast('已开始记录真实拜访路线');
      },
      (error) => {
        recordStarting = false;
        $('recordBtn').disabled = false;
        toast(geoError(error));
      },
      geoOptions,
    );
  };
}

$('recordBtn').onclick = toggleRecord;
$('finishBtn').onclick = () => {
  if (!data.active || !pauseRoute()) return;
  const r = data.active;
  modal(
    '保存本次拜访',
    `
    <p class="dialogbody">${esc(r.name)}<br>${fmtDist(routeLength(r))} · ${timeText(r.elapsed)}</p>
    <label class="field">拜访小结
      <textarea id="routeNote" maxlength="2000" placeholder="今天拜访了哪些客户，有什么收获？"></textarea>
    </label>
    <button class="startbtn wide" id="confirmFinish">保存到拜访足迹</button>
  `,
  );
  $('confirmFinish').onclick = () => {
    const finished = {
      ...r,
      note: $('routeNote').value.trim(),
      endedAt: Date.now(),
      segments: r.segments.filter((s) => s.length),
      running: false,
    };
    delete finished.since;
    const routes = [finished, ...data.routes.filter((route) => route.id !== r.id)];
    if (!saveRecords({ routes, active: null })) return;
    $('dialog').close();
    toast('本次路线已保存');
    updateRecord();
    renderRoutes();
  };
};

function drawRoute(r) {
  if (!map) return;
  if (routeLines.length) map.remove(routeLines);
  routeLines = [];
  for (const segment of r.segments) {
    if (segment.length > 1) {
      routeLines.push(
        new AMap.Polyline({
          path: segment.map((point) => point.location),
          strokeColor: '#246cda',
          strokeWeight: 6,
          strokeOpacity: 0.9,
          lineJoin: 'round',
          showDir: true,
        }),
      );
    } else if (segment.length === 1) {
      routeLines.push(
        new AMap.CircleMarker({
          center: segment[0].location,
          radius: 5,
          fillColor: '#246cda',
          fillOpacity: 1,
          strokeColor: '#fff',
          strokeWeight: 2,
        }),
      );
    }
  }
  if (routeLines.length) map.add(routeLines);
}

function renderRoutes() {
  $('routeTotal').textContent = data.routes.length;
  const total = data.routes.reduce((meters, r) => meters + routeLength(r), 0);
  $('routeKm').textContent = (total / 1000).toFixed(1);
  $('activeRouteInfo').innerHTML = data.active
    ? `
    <div class="banner">有一段${data.active.running ? '正在记录' : '已暂停'}的拜访路线。
      <button class="textbtn" id="backRecord">返回记录 →</button>
    </div>`
    : '';
  if ($('backRecord')) $('backRecord').onclick = () => setView('discover');
  $('routeList').innerHTML = data.routes.length
    ? data.routes
        .map(
          (r) => `
    <article class="card">
      <div class="poi-top">
        <div class="poi-icon">${icon('route')}</div>
        <div class="poi-main">
          <h3>${esc(r.name)}</h3>
          <p>${new Date(r.startedAt).toLocaleString('zh-CN', {
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })}</p>
        </div>
      </div>
      <div class="tags">
        <span class="tag">${fmtDist(routeLength(r))}</span>
        <span class="tag">${timeText(r.elapsed)}</span>
        <span class="tag">${r.segments.reduce((n, segment) => n + segment.length, 0)} 个定位点</span>
      </div>
      ${r.note ? `<p class="sub">${esc(r.note)}</p>` : ''}
      <div class="cardfoot">
        <button class="textbtn" data-replay="${esc(r.id)}">地图回看 ↗</button>
        <button class="smallbtn" data-export-route="${esc(r.id)}">导出路线文件</button>
      </div>
    </article>
  `,
        )
        .join('')
    : `
    <div class="empty">${icon('route')}<strong>还没有完成的路线</strong>在地图页点击“开始记录”，完成后在这里回看。</div>`;
}

$('routeList').onclick = (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  const { replay, exportRoute: exportId } = button.dataset;
  const r = data.routes.find((item) => item.id === (replay || exportId));
  if (!r) return;
  if (exportId) return exportRoute(r);
  if (!requireMap()) return;
  setView('discover');
  drawRoute(r);
  if (routeLines.length) {
    requestAnimationFrame(() => map.setFitView(routeLines, false, [60, 60, 140, 60]));
  } else {
    toast('这条路线没有有效定位点');
  }
  $('mapStatus').textContent = '历史路线 · ' + r.name;
};

function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function safeName(s) {
  return s.replace(/[\\/:*?"<>|]/g, '_').slice(0, 70);
}

function exportRoute(r) {
  const features = r.segments
    .filter((s) => s.length)
    .map((segment, i) => ({
      type: 'Feature',
      properties: {
        name: r.name,
        segment: i + 1,
        startedAt: new Date(segment[0].time).toISOString(),
        note: r.note || '',
        coordinateSystem: 'WGS84 (converted from GCJ02)',
      },
      geometry:
        segment.length > 1
          ? { type: 'LineString', coordinates: segment.map((p) => fromGCJ(p.location)) }
          : { type: 'Point', coordinates: fromGCJ(segment[0].location) },
    }));
  download(
    safeName(r.name) + '.geojson',
    JSON.stringify({ type: 'FeatureCollection', features }, null, 2),
    'application/geo+json',
  );
}

$('exportAll').onclick = () => {
  const exportedAt = new Date().toISOString();
  const active = data.active
    ? { ...data.active, elapsed: duration(data.active), since: null, running: false }
    : null;
  download(
    '行访备份-' + exportedAt.slice(0, 10) + '.json',
    JSON.stringify({ ...data, active, exportedAt }, null, 2),
    'application/json',
  );
};

$('exportClients').onclick = () => {
  const cell = (value) =>
    '"' +
    String(value ?? '')
      .replace(/^(?:\s*[=+@\-]|[\t\r\n])/, "'$&")
      .replace(/"/g, '""') +
    '"';
  const rows = [
    ['客户名称', '地址', '类型', '商户电话', '状态', '联系人', '下次跟进', '备注'],
    ...data.clients.map((c) => [
      c.name,
      c.address,
      c.type,
      c.tel,
      c.status,
      c.contact,
      c.nextDate,
      c.note,
    ]),
  ];
  download(
    '行访客户.csv',
    '\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n'),
    'text/csv;charset=utf-8',
  );
};

function validateBackup(b) {
  if (
    !b ||
    b.version !== 1 ||
    !Array.isArray(b.clients) ||
    !Array.isArray(b.routes) ||
    b.clients.length > 5000 ||
    b.routes.length > 1000
  ) {
    throw Error('不是有效的行访备份文件');
  }
  const str = (s, max) => typeof s === 'string' && s.length <= max;
  if (
    b.fieldPlan !== undefined &&
    (!Array.isArray(b.fieldPlan) ||
      b.fieldPlan.length > 5000 ||
      b.fieldPlan.some((id) => !str(id, 200)))
  )
    throw Error('实地拜访计划格式不正确');
  const loc = (p) =>
    Array.isArray(p) &&
    p.length === 2 &&
    p.every(Number.isFinite) &&
    Math.abs(p[0]) <= 180 &&
    Math.abs(p[1]) <= 90;
  const validTime = (t) => Number.isFinite(t) && Number.isFinite(new Date(t).getTime());
  for (const c of b.clients) {
    if (
      !c?.id ||
      !str(c.id, 200) ||
      !str(c.name, 200) ||
      !loc(c.location) ||
      !followStatuses.includes(c.status)
    ) {
      throw Error('客户数据格式不正确');
    }
    for (const key of ['address', 'type', 'tel', 'contact', 'note', 'nextDate']) {
      if (!str(c[key] ?? '', 3000)) throw Error('客户文本格式不正确');
    }
  }
  for (const r of [...b.routes, ...(b.active ? [b.active] : [])]) {
    if (
      !r?.id ||
      !str(r.id, 200) ||
      !str(r.name, 200) ||
      !validTime(r.startedAt) ||
      !Number.isFinite(r.elapsed) ||
      r.elapsed < 0 ||
      !Array.isArray(r.segments) ||
      r.segments.length > 10000
    )
      throw Error('路线数据格式不正确');
    if (r.note !== undefined && !str(r.note, 3000)) throw Error('路线备注格式不正确');
    for (const segment of r.segments) {
      if (!Array.isArray(segment) || segment.length > 100000) throw Error('路线数据过大');
      for (const p of segment) {
        if (!loc(p?.location) || !validTime(p.time)) throw Error('定位点格式不正确');
      }
    }
  }
  return b;
}

function mergeRecords(current, incoming, reservedId) {
  const ids = new Set(current.map((row) => row.id));
  if (reservedId) ids.add(reservedId);
  const rows = [...current];
  for (const row of incoming) {
    if (ids.has(row.id)) continue;
    rows.push(row);
    ids.add(row.id);
  }
  return rows;
}

$('importBtn').onclick = () => $('importFile').click();
$('importFile').onchange = async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size > 20 * 1024 * 1024) throw Error('备份文件不能超过 20 MB');
    const b = validateBackup(JSON.parse(await file.text()));
    // A route can be unfinished on this device and complete on another.
    // Reserve its ID so the current version wins regardless of its status.
    const clients = mergeRecords(data.clients, b.clients);
    const routes = mergeRecords(data.routes, b.routes, data.active?.id);
    let active = data.active;
    if (b.active && !active && !routes.some((r) => r.id === b.active.id)) {
      active = { ...b.active, running: false, since: null };
    }
    const newClients = clients.length - data.clients.length;
    const newRoutes = routes.length - data.routes.length;
    const newActive = active !== data.active;
    const clientIds = new Set(clients.map((c) => c.id));
    const fieldPlan = [...new Set([...plannedIds(), ...(b.fieldPlan || [])])].filter((id) =>
      clientIds.has(id),
    );
    const newStops = fieldPlan.length - plannedIds().length;
    if (!newClients && !newRoutes && !newActive && !newStops)
      return toast('没有可合并的新记录，当前记录已保留。');
    const summary = `将新增 ${newClients} 个客户、${newStops} 个计划地点、${newRoutes} 条已完成路线${newActive ? '和 1 条暂停路线' : ''}。`;
    if (!confirm(summary + '相同编号及当前未结束的路线优先保留本机记录。确认合并？')) return;
    if (!saveRecords({ clients, routes, active, fieldPlan })) return;
    toast('备份已合并');
    renderClients();
    renderRoutes();
    updateRecord();
    if (pois.length) renderPois();
  } catch (error) {
    toast('导入失败，' + readableError(error, '请选择有效的行访备份文件。'));
  } finally {
    $('importFile').value = '';
  }
};

document.addEventListener('visibilitychange', () => {
  if (document.hidden && data.active?.running && pauseRoute()) {
    toast('页面进入后台，路线已暂停。返回后点击继续。');
  }
});
window.addEventListener('pagehide', pauseRoute);
window.addEventListener('beforeunload', (event) => {
  if (!data.active?.running) return;
  pauseRoute();
  event.preventDefault();
  event.returnValue = '';
});
window.addEventListener('online', () => toast('网络已恢复，可重新搜索商机'));
window.addEventListener('offline', () => toast('当前无网络，地图搜索暂不可用，本地记录仍保留。'));
