# 法智通 v1.3.4 多端测试版

从 v1.3.3（925a6a5）升级。沿用 79 张表和已有账号。先备份配置、数据库、附件及旧服务目录。源码升级可在干净的 v1.3.3 工作树执行 `git apply --check v1.3.3-v1.3.4.patch`，通过后执行 `git apply v1.3.3-v1.3.4.patch`。部署包已经构建好，无需再应用补丁。

## 直接使用客户端

- 这台 Mac 的门户为 http://127.0.0.1:3000/ ，后台为 http://127.0.0.1:3001/ 。本轮本机 HTTPS 使用 https://localhost:9443/ 和独立测试 CA，浏览器可能显示证书警告。未向系统添加信任。服务仅绑定回环地址。
- Android 15 模拟器使用单独构建的测试副本信任本机 CA，经 https://10.0.2.2:9443/api 验证首页及民法典第 577 条。交付的调试 APK 使用系统信任，已验证签名和首次启动。首次填写可访问且证书受信任的 https://域名/api 。切换服务器前备份设备数据。真机无法使用上述模拟器地址。
- Apple 芯片 Mac 用 DMG，Windows x64 用 EXE。默认连接本机 8080。远程连接须在启动进程前设置 FZT_GATEWAY_URL 为 HTTPS 站点根地址，末尾不加 /api。Mac 为临时签名，未公证。Windows 未签名、未实装。iOS 只提供同步过资源配置的工程，需完整 Xcode 和开发签名，无 IPA。
- 在两台设备登录同一账号，打开消息中心。可见页面每 20 秒核对消息或提醒，弹窗操作期间暂停，联网或切回后重新检查。断网保留当前页面上次结果，刷新或关闭页面后不保证保留。
- 后台发布更高的三段版本号前，先将对应安装包放入 downloads/版本号/，文件名为 windows.exe、mac.dmg、android.apk。每个文件附 .sha256 文件，内容仅为小写十六进制摘要。自本版起，桌面用户确认下载后会校验 SHA-256 并打开文件所在目录，Android 会打开浏览器下载，均需手动安装。同源摘要用于检查文件完整性，正式分发还须使用平台签名。v1.3.3 升至本版请直接使用交付文件。

## 在独立目录部署

准备 Java 17+、Python 3.11+、MySQL 8 和 mysql 命令行、Caddy 2.11。解压部署包并在其根目录执行。先核对 SHA256SUMS。仅在新的解压目录复制配置模板，已有配置须保留。

```sh
shasum -a 256 -c SHA256SUMS
umask 077
cp -n .env.example .env
```

在 .env 填写 DB_HOST、DB_PORT、DB_NAME、DB_USERNAME、DB_PASSWORD、JWT_SECRET。新环境使用独立的高强度随机密钥（至少 32 字节），首次建立管理员时设置 12 至 72 字节的随机 ADMIN_INITIAL_PASSWORD，建好后删除该项。保留 BIND_ADDRESS=127.0.0.1。验收时设置 LIBRARY_SYNC_ENABLED=false。将 CORS_ALLOWED_ORIGINS 设为实际门户来源、http://127.0.0.1:9494、https://localhost 和 capacitor://localhost，以英文逗号分隔，只保留需要的来源。

仅全新空库执行 `python3 scripts/database.py init` 导入内置资料，需建库、建表和索引权限。已有 v1.3.3 库直接执行以下两条命令，检查失败时先排查版本和权限。JAR 文件名中的 1.2.3 沿用后端 pom 版本。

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
