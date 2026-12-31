# 法智通 v1.3.3 多端测试版

基线为 GitHub 分支 v1.3.2 的 d051203。升级前备份配置、数据库、服务端和静态资源。此版未改表，沿用已有网关及账号。安装客户端不会同时安装服务器。

## 安装和连接

| 平台 | 使用方式 | 本轮验证 |
| --- | --- | --- |
| Windows x64 | 运行 NSIS 安装器，从菜单切换用户端和管理后台 | 构建成功，已核对 PE 架构，未签名，未在 Windows 实装 |
| Apple 芯片 Mac | 打开 DMG，将应用拖入应用程序目录 | 临时签名，已验证签名、磁盘映像和双窗口加载，未做 Apple 公证 |
| Android 7 及以上 | 安装调试 APK，首次填写可信的 HTTPS 网关地址，例如 https://服务域名/api | Android SDK 36、JDK 21 构建，APK v2 签名通过，未做真机验收 |
| iPhone 和 iPad | 解压移动端工程，用完整 Xcode 构建并配置开发团队 | iOS 工程、资源同步及 plist 校验通过，无 IPA |
| 微信小程序 | 以微信开发者工具导入 frontend/wechat，替换游客 AppID，在 config.js 设置 api，登记 request 合法域名 | 模拟 wx.request 调用隔离服务验证页面逻辑，未用开发者工具编译或发布 |

桌面端默认连接本机 8080 网关。可在启动进程前设置 FZT_GATEWAY_URL 为受信任的 HTTPS 站点根地址，不带 /api。未签名或未公证的安装包可能被系统阻止，正式分发应使用相应平台的签名流程。

手机无法连接电脑的 127.0.0.1。先部署可从设备访问的 HTTPS 网关，确保 /api/user/system-config 可访问，证书有效。网关 CORS_ALLOWED_ORIGINS 保留所需的网页来源，并按部署端加入 https://localhost 和 capacitor://localhost。首次绑定时请核实域名，切换服务前导出本机资料并清除应用数据。正式构建优先固定网关。请勿将测试账号、测试口令和本地预览服务公开到互联网。

## 使用入口

- 手机「我的」可启用应用锁和本机提醒。应用锁在启动和切回时调用生物识别或设备密码，账号仍需先登录。提醒依赖应用内的消息检查，应用关闭后没有远程推送。
- 「办案工作台 → 卷宗」拍照后使用本机中文 OCR，核对文字后可转入合同审查。智能咨询页的语音输入使用系统识别服务，可能联网，核对后手动提交。设备权限和系统识别服务会影响使用。
- 同一服务下的账号、在线文书、咨询、案件和消息复用现有接口。原件、未提交的编辑和本机资料不会自动上传。
- 管理端「系统配置」填写三段数字版本。低版本门户下次加载显示可关闭的提醒，清空即停用。安装包需另行分发。小程序使用微信更新管理器。
- 微信小程序支持法规按组阅读、案例检索、咨询及律师名下案件状态，登录令牌仅保留在内存中。

## 源码升级和复验

在干净的 v1.3.2 源码副本解压升级包，先校验清单，再执行以下命令。前端按 README 安装依赖。仅移动端工程包从 frontend/pc-portal 目录开始执行移动构建，跳过补丁和后端步骤。

```sh
git apply --check v1.3.2-v1.3.3.patch
git apply v1.3.2-v1.3.3.patch
npm --prefix frontend/pc-portal ci --ignore-scripts
npm --prefix frontend/admin ci --ignore-scripts
npm --prefix electron-app ci
npm --prefix frontend/pc-portal test
npm --prefix electron-app test
npm --prefix frontend/pc-portal run build
npm --prefix frontend/admin run build
python3 scripts/dev.py build
```

更新 user-service、后台和门户，按 README 启动。后台和服务内部构建号保持原值。回退时清空客户端版本提醒并恢复旧产物。移动端、桌面端按需构建。

```sh
cd frontend/pc-portal
npm ci --ignore-scripts
npm run mobile:setup
# 固定网关的构建可改用 VITE_API_BASE=https://example.org/api npm run mobile:sync
(cd android && ./gradlew assembleDebug)
# 安装 Xcode 的 Mac 可打开 ios/App/App.xcodeproj
cd ../../electron-app
npm run build:renderers
npx electron-builder --mac --arm64
npx electron-builder --win --x64
```

浏览器回归在 frontend/e2e 执行。clients.mjs 读取 mobile:setup 产物，通过浏览器模拟网关来源接入本机服务。wechat.mjs 和 playwright 的 client-version.spec.js 会创建测试数据或临时修改版本，限隔离库，环境变量见 README。硬件识别、推送及系统安装行为需另做真机验证。
