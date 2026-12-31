# 法智通 v1.3.5 离线办案与跨设备归档

基线为 v1.3.4 的 fe77b2d，沿用已有账号及 79 张表。更新前备份配置、数据库、附件与原服务目录。请先导出重要档案，勿清除应用数据。源码升级可在干净的 v1.3.4 工作树依次执行 `git apply --check v1.3.4-v1.3.5.patch` 和 `git apply v1.3.4-v1.3.5.patch`。部署包已构建，可直接按下文部署。

## 在现场保存与恢复

1. 打开办案工作台的「卷宗证据」，选择「图片归档」或在手机选择「拍照归档」。支持 JPEG、PNG、WebP，单张输入上限 15 MiB。生成长边最多 1600 像素的 JPEG 预览，可填写来源、证明目的和正文。需要提取文字时可用原有「拍照识别」。压缩预览会损失细节，原始证据请另行保存。
2. 打开「报告归档」，输入至少 10 位的独立档案口令，点「保存离线副本」。看到保存编号后再关闭。每个服务地址和账号最多 10 份，访客共用访客列表。口令无法找回。本机存储保留密文、编号、时间、大小及归属信息，清除应用或浏览器数据会丢失副本。重要档案请另行加密下载。
3. 回到同一设备、同一浏览器或应用及同一账号，在上方输入口令，点「恢复离线副本」。单份本机档案加密前限 30 MB。网页首次加载需联网，离线重开依赖浏览器缓存。原生应用首次使用需联网绑定，重新登录也需要联网。
4. 联网后，在报告归档中核对账号版本。关联档案在本页可见时每 30 秒检查一次，重连会重新读取，失败可手动刷新。云端有新版本时，先「另存到账号」保留本机工作，再恢复另一设备版本。仅在主动上传时传输包含预览图的密文，限每份 8 MiB。删除本机副本不影响账号档案。团队任务、临时输入和原始附件独立管理。
5. 在手机「我的 → 本机设置」开启本机提醒后，可分别选择新消息和到期事项，也可设定跨午夜的免打扰时段。起止小时相同表示全天静音。仅作用于本机应用检测到的新提醒，网页推送单独设置。

## 客户端

- Android 调试 APK 首次填写受信任的 HTTPS 网关地址（含 /api）。本轮使用 Android 15 模拟器和单独信任本机测试 CA 的副本进行测试，交付 APK 未内置该证书。未做真机验收。
- Mac 为 Apple 芯片 DMG，临时签名、未公证。Windows x64 EXE 未签名，未在 Windows 实装。桌面端默认使用本机 8080，使用远端时在启动前设置 FZT_GATEWAY_URL 为 HTTPS 站点根地址，不加 /api。
- iOS 提供工程，编译签名需要完整 Xcode 和开发团队配置，未生成 IPA。
- 发布更新提示前先核对 downloads/1.3.5 下的安装包及摘要。管理员发布版本号后，桌面端可确认下载和校验，Android 可打开浏览器下载，仍需手动安装。正式分发前需完成平台签名并重新生成摘要。

## 在独立目录部署

准备 Java 17+、Python 3.11+、MySQL 8 和 mysql 命令行、Caddy 2.11。解压部署包并在其根目录执行。先核对 SHA256SUMS。仅在新的解压目录复制配置模板，已有配置须保留。

```sh
shasum -a 256 -c SHA256SUMS
umask 077
cp -n .env.example .env
```

在 .env 填写 DB_HOST、DB_PORT、DB_NAME、DB_USERNAME、DB_PASSWORD、JWT_SECRET。新环境使用独立的高强度随机密钥（至少 32 字节），首次建立管理员时设置 12 至 72 字节的随机 ADMIN_INITIAL_PASSWORD，建好后删除该项。保留 BIND_ADDRESS=127.0.0.1。验收时设置 LIBRARY_SYNC_ENABLED=false。将 CORS_ALLOWED_ORIGINS 设为实际门户来源、http://127.0.0.1:9494、https://localhost 和 capacitor://localhost，以英文逗号分隔，只保留需要的来源。

仅全新空库执行 `python3 scripts/database.py init` 导入内置资料，需建库、建表和索引权限。已有 v1.3.4 库直接执行以下两条命令，检查失败时先排查版本和权限。JAR 文件名中的 1.2.3 沿用后端 pom 版本。

```sh
python3 scripts/database.py check
python3 scripts/dev.py start
```

另开终端，在同一目录执行以下命令。若 9443 已由本机预览占用，改用其他空闲端口。管理员入口仅在服务器本机 http://127.0.0.1:9494/ 可用。

```sh
export FZT_SITE=https://localhost:9443 FZT_BIND=127.0.0.1
export FZT_WEB="$PWD/web" FZT_ADMIN="$PWD/admin" FZT_DOWNLOADS="$PWD/downloads"
export XDG_DATA_HOME="$PWD/.caddy-data" XDG_CONFIG_HOME="$PWD/.caddy-config"
caddy validate --config deploy/Caddyfile
caddy run --config deploy/Caddyfile
```

本机核验可用 `curl --cacert .caddy-data/caddy/pki/authorities/local/root.crt https://localhost:9443/api/user/system-config`，应返回 code 为 0。测试证书只用于本机。若自定义网关端口，需向 Caddy 和推送进程同时导出 GATEWAY_PORT。对外部署前清除测试账号、替换所有测试凭据并配置域名、监听地址、公信证书、防火墙和进程托管。仅开放必要站点，勿将整个解压目录设为网站根目录。回退时停止 Caddy 及推送进程，执行 `python3 scripts/dev.py stop`，切回备份程序与配置，保留期间新增数据。

## 可选网页推送

HTTPS 网页在浏览器支持且用户明确授权后可订阅通用提醒。未启用服务时可继续使用前台同步。原生 App 未接入 APNs 或 FCM 后台推送。

在 deploy/relay 下使用 Node 22.14+ 执行 `npm ci --omit=dev`。由运维在受保护环境通过 web-push 的 generateVAPIDKeys() 一次生成并保存密钥对，向进程提供 VAPID_PUBLIC、VAPID_PRIVATE、VAPID_CONTACT（mailto 地址）、DB_HOST、DB_PORT、DB_NAME、PUSH_DB_USER、PUSH_DB_PASSWORD 和 PUSH_FILE（网站目录外的独立 SQLite 绝对路径）。数据库账号仅需 notification 表读取权限。执行 `node start.mjs`，服务仅监听 127.0.0.1:8499。检查 /api/device/key 后在消息中心开启。每 30 秒检查新增未读消息，订阅有效期 30 天，过期需重开。网络、浏览器及推送提供商均会影响送达。本轮已验证订阅、撤销和模拟投递，未做外部真实投递。

## 重新制作部署目录

源码根目录完成门户、后台、后端、Android 调试版及两种桌面安装包构建后执行 `python3 deploy/package.py 新目录`。交付包不含运行配置、证书私钥、用户数据库、Node 依赖或系统运行环境。
