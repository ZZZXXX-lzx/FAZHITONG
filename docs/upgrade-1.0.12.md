# 法智通 v1.0.12 法规账号订阅

登录后进入[法规追踪](http://127.0.0.1:3000/studio?tab=laws)，输入法规名称并点击“查看版本”。确认匹配标题后点击“订阅到账号”。一个账号可订阅 50 个标题，同名不同版本合并追踪。原有“关注此法规”仍保存在当前浏览器，不自动上传。

- 首次订阅记录当前收录情况，不追发历史消息。用户服务启动约一分钟后首次检查，此后每轮结束约 30 分钟再检查。也可点击“立即检查订阅”核对当前账号全部订阅。
- 即使浏览器关闭，运行中的用户服务仍会检查本库。新收录的版本、日期、效力标记、条文或部分资料字段变化可触发[站内消息](http://127.0.0.1:3000/notifications?type=BIZ_LAW)。资料库从来源网站更新的周期独立于订阅检查。
- 提醒仅含通用文案和编号。点击“查看订阅变化”可查看最近一次变化前后的版本、公布日期、施行日期、效力标记和条文数量。只保存最近一组摘要，历史消息也指向当前对照。正文有调整时摘要可能相同。取消订阅会移除对照，已发送的消息仍可保留。
- 订阅按库内同名标题匹配，法规改名后需另行订阅。同名不同地区的记录可能合并展示。补录或更正也可能触发提醒，不能据此认定法规发生修订。请以官方原文及适用日期为准。

## 资料增补

随包快照新增 423 份地方性法规、16,794 条编号正文，均附国家法律法规数据库来源链接。按版本计共 3,371 份法规等资料，按名称去重为 2,933 个标题，含 133,363 条编号正文，覆盖历史版本。自动同步后本机数量可能不同。来源与范围见 docs/research-library.md。

## 从 v1.0.11 升级

基于 f2690b2。在干净工作树应用补丁，先备份数据库和配置、停止原服务。

    git apply --check v1.0.11-to-v1.0.12.patch
    git apply v1.0.11-to-v1.0.12.patch
    python3 scripts/database.py migrate
    python3 scripts/database.py check
    python3 scripts/database.py library
    npm --prefix frontend/pc-portal ci
    npm --prefix frontend/admin ci
    npm --prefix frontend/pc-portal run build
    npm --prefix frontend/admin run build
    python3 scripts/dev.py build
    python3 scripts/dev.py start --preview

新增 law_watch 表见 docs/phase19-law-watch.sql。保留原 CASE_INDEX_PYTHON 设置。可用 LAW_WATCH_DELAY 和 LAW_WATCH_INTERVAL 调整用户服务启动后的首次检查延迟和后续检查间隔，单位毫秒。测试脚本 scripts/law_watch_test.py 仅用于隔离的本地测试库，需设置 FZT_TEST_MODE=isolated、DB_HOST=127.0.0.1、库名以 _test 结尾，并为测试服务设置 LAW_WATCH_DELAY=2000 和 LAW_WATCH_INTERVAL=2000。
