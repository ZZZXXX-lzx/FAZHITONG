# 法智通 1.0.1 升级说明

本版基于 1.0 应用代码，门户、管理端和服务端需要配套升级。旧版会话需要重新登录。所列测试均使用独立的本机测试环境。开发启动命令和端口见[项目说明](../README.md)。

## 用户可以做什么

| 场景 | 操作与结果 |
| --- | --- |
| 个人检索 | 在首页选择法规、案例或模板。案例支持条件回显、分页和按账号保存在当前浏览器的常用检索。法规来源显示域名，缺失来源、未标注效力或条号不明确时保留核对提示。 |
| 文书 | 在模板中填写字段，预览正文后生成 Word。支持 `${姓名}` 和 `{{姓名}}` 两种占位符。辅助起草区分模型、模板与规则，结果可编辑并保存到“我的文书”。 |
| 律师 | 提交资料后等待审核。通过后可接收公共咨询和委托。案件可按客户编号关联，姓名检索单独保留。删除客户后案件保留当事人姓名。 |
| 企业 | 注册或登录后进入独立工作空间。工作台显示合同、合规、知识产权、投融资和法律审核数据。提交企业资料后可查看审核状态。 |
| 合同 | 保存带正文的草稿生成 V1。修订产生新版本，支持逐版对比、保存审查结果和定位唯一匹配的条款。待签署时锁定正文，退回草稿后可继续修订。线下签署登记后可归档。 |
| 管理 | 看板展示实际统计与待办。后台支持律师和企业资质复核、模板编辑和上下架、法规来源录入、反馈与援助处理。系统配置仅提供生效的门户名称和客服电话。 |

## 接口与配置变化

- 网关依据请求方法和路径区分公开接口。业务服务在请求处理前验证 JWT、用户状态和角色，并依据实际登录账号限制数据范围。旧的身份请求头不会被当作授权依据。管理员角色配置中的功能码用于控制入口展示，服务端独立校验操作权限。
- `JWT_SECRET` 至少 32 字节，签发的会话有效期为 24 小时。密码通过 BCrypt 校验。账号停用或角色改变后，旧凭证不能继续访问受保护接口。旧系统中的非 BCrypt 密码需通过管理流程重设。首次创建管理员的配置不会覆盖已有账户。
- 个人、律师和企业接口从当前账号取得数据范围。分页请求使用 `page` 和 `size`，从第一页开始，单页最多 100 条。前端需要处理 401、403、404、409 等 HTTP 状态。
- 企业合同通过 `/api/contract/enterprise` 管理。提交正文版本时携带 `baseRevision`，状态变化携带 `revision`。冲突返回 409，编辑器保留草稿，可先复制再刷新。资料审核也检查提交版本。待回复咨询同时被两名律师处理时仅一次成功。
- 未配置 `AI_API_KEY` 时，合同、咨询和文书可使用规则或模板。案例详情读取不会触发模型调用，登录用户主动请求分析才会发送收录原文。模型不可用时提示失败，不替换已录入的判决依据。外部模型需单独评估隐私、授权、准确性和成本。法规、案例和生成内容需要人工复核。
- 会员套餐 `STANDARD`、`PRO` 分别对应 `MEMBER_STANDARD_PRICE`、`MEMBER_PRO_PRICE`。未配置价格时该套餐无法下单。下单金额由服务端计算。当前未接入支付渠道，客户端不能确认付款或自行开通权益。合同签署仅登记线下事实，不生成电子签章或证书。
- PWA 只预缓存静态资源，`/api/` 使用网络请求。升级后请关闭旧标签页再打开，确认新 Service Worker 生效。若旧版本曾经缓存接口数据，请在受控设备上核对并清理旧站点缓存。清理站点存储会影响登录状态和本地常用检索。

## 升级已有数据库

1. 记录当前代码版本、配置、上传目录和表记录数。停止写入，包括旧版桌面端和后台任务。备份 MySQL、上传文件和必要配置，并在独立环境演练恢复。
2. 在备份副本上配置 `DB_HOST`、`DB_PORT`、`DB_NAME`、`DB_USERNAME`、`DB_PASSWORD` 和 `MYSQL_BIN`。使用 `python3 scripts/database.py migrate` 升级，再执行 `python3 scripts/database.py check`。不要对已有库执行 `init` 或批量重放 `docs` 下的历史脚本。
3. 脚本识别包含用户表和企业合同表的 1.0 基础库。重复的企业资料或工作空间会在结构变更前阻止迁移，需查证归属并人工处理。新增表、缺失列和索引按结构检查补齐，保留旧记录。合规题库或权限表为空时会补充基础数据。脚本不把示例律师、案例和模板写入旧库。
4. 核对账号、企业资料、合同、审查记录、文书与上传文件。结构检查会校验基础表、关键列、企业账号唯一索引和新工作空间起始编号。检查通过仍需核对业务数据。确认副本结果后在停写窗口对目标库执行相同步骤。
5. 部署网关、七个服务与两端前端。用分属不同账号的样本验证数据隔离、管理员审核、文书下载和合同冲突处理，再恢复写入。通过 `scripts/dev.py` 启动时会自动加载项目根目录 `.env` 并在启动前检查数据库。用独立 Java 进程部署时要显式传入服务配置并单独执行结构校验。

### 历史资料处理

旧客户端可能将不同企业写入同一个 `enterprise_id`。本版通过 `enterprise_workspace.user_id` 唯一映射登录账号，新的空间编号从所有相关旧记录的最大编号之后分配。迁移不会猜测旧记录的归属。尚未确认归属的历史资料保留在库中，新工作台可能暂时看不到这些记录。

确权时请按业务凭据逐笔核对 `enterprise_contract`、`contract_record`、`ip_record`、`investment_record`、`legal_review`、`compliance_answer` 和 `compliance_report`。记录原编号、目标空间、记录主键、核对依据和审批人。先在副本验证关联记录的一致性，再按批准清单迁移。不要将所有旧编号 1 的记录整体划给同一个账号。旧合同无正文字段时不会自动生成虚构的 V1 或历史审查来源。

### 回滚

MySQL 结构变更可能隐式提交，服务启动失败时先停止相关进程和写入。按已演练的备份恢复到独立库，核对记录、上传文件和账号权限后，再回切配套的旧版代码和配置。若新版已产生业务写入，须先保留增量数据并确认补录或回放方案。不要直接删除新表、快照或列来尝试回滚。

## 旧版隧道配置

项目启动不依赖 NATAPP。旧版批处理曾内嵌隧道令牌，已改用进程环境变量 `NATAPP_AUTHTOKEN`。Git 历史中可能仍留有旧值，如原令牌有效，请在提供方控制台轮换。不要把开发端口或管理后台直接暴露给公网。

## 桌面和移动客户端

- Electron 开发前先运行 `python3 scripts/dev.py start --web`。需要安装 Electron 二进制时，在相应项目运行完整的 `npm ci`。Web 开发使用的 `--ignore-scripts` 会跳过部分安装步骤。
- 双端桌面项目使用 `npm --prefix electron-app ci`，再用 `npm --prefix electron-app run dev:portal` 或 `npm --prefix electron-app run dev:admin`。`npm --prefix electron-app run build:renderers` 只构建静态资源，`npm --prefix electron-app run build` 调用打包器。
- 桌面应用通过内置协议加载本地页面，同源转发 `/api`。默认使用本机网关，也可通过进程环境变量 `GATEWAY_PORT` 修改端口，或将 `FZT_GATEWAY_URL` 指向 HTTPS 站点根地址，例 `https://gateway.example.org`。
- Android 工程使用 Capacitor 8。准备 JDK 21 和 Android SDK 36，设置进程环境变量 `VITE_API_BASE` 为手机可访问的 HTTPS 地址，例 `https://gateway.example.org/api`，并在网关 `CORS_ALLOWED_ORIGINS` 中加入 `https://localhost`。运行 `npm --prefix frontend/pc-portal run mobile:sync`，再用 Android Studio 打开 `frontend/pc-portal/android`。仅验证静态资源可运行 `mobile:build`。客户端配置不应含数据库、JWT 或模型密钥。
- 桌面和移动资源分别生成在 `dist/desktop` 和 `dist/mobile`。常规 Web 构建会清理 `dist`，各渠道按需分别构建。原生签名、安装、真机联网和平台发布需要在目标系统单独验证。

## 验收记录

在隔离的 MySQL 8.4 环境完成新建库、旧库升级、重复执行、资料重复拦截和历史合同保留检查。新库包含 42 张表。`init --demo` 初始化后有 46 个不重复的模板和 8 个演示案例。`docs/seed_cases.py` 默认只显示模拟数据数量，`--apply` 才写入测试库。历史法规脚本的覆盖风险见[导入说明](seed_regulations/README.md)。

| 验证项 | 本地结果 |
| --- | --- |
| Maven Wrapper 和 JUnit | 10 个 Maven 工程构建成功，11 项测试通过 |
| 前端 Node 测试 | 97 项通过，包括检索竞争、会话、客户关联、条款唯一定位和版本对比 |
| 网关和七个服务 | 12 项集成测试通过，使用真实 MySQL，关闭外部模型 |
| 生产构建与浏览器 | 两端构建通过，8 条 Playwright 场景通过，覆盖登录回跳、跨角色审核、文书、合同及检索 |
| 客户端 | 5 项桌面协议测试通过，桌面和 Android 网页资源构建通过 |

在 Chrome 中额外检查了四类账号的 46 个页面，375 像素宽度下未发现整页横向溢出。验证了离线首页可打开，浏览器缓存中没有 `/api/` 条目，断网后已登录的权限请求无法取回旧响应。网关所用框架启动时仍有集合参数校验注解的弃用警告，集成与浏览器测试未受影响。

以上结果来自本机测试数据。未连接生产库、支付渠道、电子签章或外部模型，也未完成原生客户端安装和签名验收。

## 首页插画

使用内置 imagegen 生成，项目使用的 JPEG 文件位于 `frontend/pc-portal/src/assets/justice.jpg`。以下为生成提示词。

> Create a landscape 3:2 hero illustration for 法智通, a Chinese legal research platform. Standalone art, no lettering or UI. A finely detailed brushed champagne brass balance scale with two symmetrical hanging pans, standing on two closed green leather law books with gilded page edges, on a deep petrol green desktop. Place the complete iconic scale and books around x=65% in the frame, fully visible including top and base with breathing room. Behind them a layered Chinese mountain landscape in atmospheric, dark teal ink wash, a few fine mist lines, and a single large, subtle softly lit pale gold sun behind the upper right of the balance. An elegant thin dark pine branch at the far right edge. The left third fades to a nearly solid, deep forest green teal #073e3e with almost no detail, for extending the background in a website header. Quiet, premium editorial still life, meticulously crafted photographic brass and leather textures against a fine art ink landscape, gentle sunrise light on gold highlights, beautifully controlled shadows, tonal depth. Keep it dark overall, restrained and modern. No text, no writing on the books, no graphics, no icons, no people, no watermark, no border.
