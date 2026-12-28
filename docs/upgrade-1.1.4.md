# 法智通 v1.1.4 · 法律时光机

从法规库、法规详情或工作台的法规追踪进入。输入法规名称，选择核对日期和可选的对比日期。以随包《公司法》为例，选 2024-06-30 和 2024-07-01，可查看对应的两个版本并打开条文对照。查询链接包含本库记录编号和日期，适合同一环境复查。TXT 核验单保留查询时的结果和来源。原有法规订阅仍按名称追踪。

## 如何理解结果

时间线只覆盖库内收录版本。系统按标题、类别归组，地方性法规还区分发布机关。改名、缺失版本或机关名称差异可能导致历史不完整。最近收录版依据所载施行日期筛选。日期缺失、同日多版或来源状态异常时请按提示复核。只有两个日期均能定位到不同版本时才提供双日期条文对照。文本差异不能确定法律适用，请另查正式原文、修废决定及过渡规定。

## 从 v1.1.3 升级

备份数据库并停服。将补丁置于干净的 v1.1.3 工作区根目录，已使用新版源码可跳过前两行。保留本地数据库、同步和 CASE_INDEX_PYTHON 配置。

    git apply --check v1.1.3-to-v1.1.4.patch
    git apply v1.1.3-to-v1.1.4.patch
    python3 scripts/database.py check
    npm --prefix frontend/pc-portal ci
    npm --prefix frontend/admin ci
    npm --prefix frontend/pc-portal run build
    npm --prefix frontend/admin run build
    python3 scripts/dev.py build
    python3 scripts/dev.py start --preview

本版没有新增数据库表。已有随包资料无需重新导入。空资料库需先按 docs/research-library.md 导入资料。

## 验证

前端日期规则用 node --test frontend/tests/law-timeline.test.mjs 验证。scripts/law_timeline_test.py 用于已导入随包法规的隔离测试库。此环境下设置 FZT_TEST_LIBRARY=1 可在 Playwright 中运行 timeline.spec.js，覆盖手机布局、对照、下载和查询链接。
