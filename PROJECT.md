# 行访

面向行内 App 和企业微信的银行外拓微应用原型。页面入口为 `index.html`，使用原生 HTML、CSS 和 JavaScript。

- `app.js` 和 `app.css` 管理案例地图、计划、客户、足迹、工作台和模拟宿主。
- `cases.js` 包含六组虚构案例，`block-map.svg` 是本地街区示意底图。
- `field.js` 管理地图接入、地点搜索、实地计划和本地存储，`legacy.js` 管理原有客户、轨迹和备份，`base.css` 提供基础样式。
- `tests/check.cjs` 提供无依赖静态检查。
