# 行访 · 客户经理外拓演示

[行内 App 演示](https://attackatdawn.github.io/maptest/?host=bank&case=west) · [企业微信演示](https://attackatdawn.github.io/maptest/?host=wecom&case=stone)

1. 在「切换案例」中选一条泉州示例路线，点击商户查看经营线索和开场问题。
2. 整条加入计划，模拟签到，填写纪要、结果和下次跟进日期。选择「填入本店示例」可以快速试用。
3. 进入「工作台」生成行内日报或企微简报。也可直接使用「载入示例结果」，为当前路线未签到的商户填入三种典型结果。
4. 企业微信模式下，打开有跟进需要的拜访记录，拟写并复制回访草稿。所有上报和归档仅在本机模拟。
5. 在工作台重置演示数据，可重新体验。实地模式的数据独立保留。

两个入口模拟宿主界面，共用当前浏览器的演示数据。没有接入真实账号、审批、消息或跨端同步。使用示例资料，避免录入真实客户信息。街区图与点位为示意，路线里程为分段直线距离，不能据此导航。

## 本地运行

```sh
git clone https://github.com/attackatdawn/maptest.git
cd maptest
node tests/check.cjs
npx --yes http-server@14.1.1 . -a 127.0.0.1 -p 8080 -c-1
```

在 Node.js 22 和 npm 10 下验证静态检查。服务启动后访问 http://127.0.0.1:8080/ 。静态页面也可直接打开 index.html 预览。无运行时依赖、环境变量或构建步骤。确认检查通过后，推送到 main 即由 GitHub Pages 发布仓库根目录。

## 实地模式

从「工作台」进入，可继续使用原浏览器的客户、轨迹及导入导出。定位需 HTTPS 或本机地址、用户授权和前台运行。记录仍存本机，请定期导出。未配置时搜索可跳转到高德地图查看，结果不会自动回填。

站内真实地图需要在「实地模式 → 工作台 → 配置地图服务」填写网页 JS Key 和可信 HTTPS 代理地址，仅用于当前标签页会话。安全密钥仅配置在服务端。GitHub Pages 无法托管代理。参见[高德代理接入指引](https://lbs.amap.com/api/javascript-api-v2/guide/abc/jscode)和[外部搜索接口](https://lbs.amap.com/api/uri-api/guide/search/search)。
