# 前端优化记录

本次调整集中在用户端和管理端的会话稳定性、依赖加载及 PWA 缓存行为。

## 改动

- 登录过期统一调用 Store 的 `logout()`，同步清理响应式状态和持久化数据，修复管理端登录守卫将用户重新带回受保护页面的问题。
- 并发过期请求仅提示和跳转一次；旧账号请求的 401 不会退出新账号；匿名请求的 401 不会清理当前账号。
- 请求取消不弹出错误，管理端保留后端返回的具体错误信息。
- 用户资料及权限缓存解析失败或格式不正确时回退到空值，避免启动失败。
- 权限加载合并并发请求，切换账号立即清空旧权限；退出或切换后，旧权限响应不再写入当前状态。
- Word 导出库改为在执行导出时动态加载。
- 管理看板按需注册饼图、柱状图、提示框、图例、坐标系及 Canvas 渲染器。
- PWA 的 `/api/` 请求使用 `NetworkOnly`，避免离线时回放其他登录会话的数据。离线状态下 API 请求会失败，静态资源仍按原有策略缓存；已打开页面需在新版 Service Worker 生效后使用此策略。

## 验证

在项目根目录运行：

```powershell
node --experimental-vm-modules --test frontend/tests/session.test.mjs
```

也可在 `frontend/admin` 或 `frontend/pc-portal` 执行 `npm test`。

16 项测试通过。测试执行实际 Store 和请求拦截器源码，用隔离替身模拟 Vue/Pinia、Axios、路由及浏览器存储，验证状态处理和请求竞争逻辑，不依赖服务端或安装 npm 包。它们不替代真实浏览器集成测试。

两端 `npm ci --ignore-scripts --no-audit --no-fund` 均因访问依赖仓库出现 `connect EACCES` 而失败。完整生产构建、图表渲染、Word 文件导出和 Service Worker 生命周期尚未验证，暂不提供包体积或加载速度的量化结果。

依赖可用后应分别执行 `npm ci`、`npm run build`，并检查两类图表、Word 导出及 PWA 更新后的离线行为。
