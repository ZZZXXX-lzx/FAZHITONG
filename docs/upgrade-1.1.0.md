# 法智通 v1.1.0 案例追踪

登录后进入[案例追踪](http://127.0.0.1:3000/case-watch)，输入关键词和名称，选择“保存并追踪”。名称和条件会保存在账号中，请勿填写个人隐私。每个账号最多保存 20 组案例检索。

## 追踪已有检索

1. 在[案例检索](http://127.0.0.1:3000/cases)提交条件。可组合关键词、案由、法院、法院层级、年份、来源与法条。
2. 展开“跨设备使用常用检索”，保存到账号。已存在本机的检索可在此手动导入。
3. 选择“管理追踪”，确认条件并开启。旧检索不会默认开启。

## 发现新案例

案例服务启动约一分钟后首次检查，之后每轮结束约 30 分钟再检查。无需保持网页打开。每组每次最多处理 500 篇，超出部分留到后续检查。可在页面手动检查。

同一组一次检查命中多篇时发一条[站内消息](http://127.0.0.1:3000/notifications?type=BIZ_CASE_MATCH)。消息只含固定文案和追踪编号。点击“查看新增案例”进入当前组。消息和案例的已读状态分开记录。可逐篇阅读，或勾选最多 8 篇送入办案工作台对比。下架的记录不在结果中展示。

追踪使用开启时的最大站内案例编号作为起点，仅匹配后续新增编号的在架案例。补录的旧案可能命中。已存在编号的修订、法院外链目录和工作台语义检索不在范围内。停止追踪会清除本组匹配与阅读记录，保留账号检索。重新开启会设置新起点。删除账号检索会同时删除关联追踪。

## 资料快照

本次增补 88 份地方性法规、3,679 条编号正文，保留国家法律法规数据库来源链接。快照按版本计共 3,459 份法规等资料，3,021 个标题，137,042 条编号正文。含历史版本，引用前请核实官方原文。资料库自动更新独立运行，实际数量以本机为准。

## 从 v1.0.12 升级

补丁基于提交 3158185。备份数据库与配置，停止原服务后在干净工作树执行。

    git apply --check v1.0.12-to-v1.1.0.patch
    git apply v1.0.12-to-v1.1.0.patch
    python3 scripts/database.py migrate
    python3 scripts/database.py check
    python3 scripts/database.py library
    npm --prefix frontend/pc-portal ci
    npm --prefix frontend/admin ci
    npm --prefix frontend/pc-portal run build
    npm --prefix frontend/admin run build
    python3 scripts/dev.py build
    python3 scripts/dev.py start --preview

新增表见 docs/phase20-case-watch.sql。保留原 CASE_INDEX_PYTHON 和法规订阅设置。可用 CASE_WATCH_DELAY 与 CASE_WATCH_INTERVAL 调整案例服务首次检查延迟和后续检查间隔，单位毫秒。scripts/case_watch_test.py 仅供隔离的本地测试库使用，需设置 FZT_TEST_MODE=isolated、DB_HOST=127.0.0.1、库名以 _test 结尾，案例服务测试间隔与首次延迟均设置为 2000。
