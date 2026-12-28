# 法智通 v1.1.6 · 全库裁判统计与类案报告

## 全库统计

从案例检索进入全库裁判统计。按图表或下拉搜索筛选，点击已选条件可移除。地址保留筛选和页码，可复制给使用同一资料库的同事。每页展示 20 篇及命中片段，可打开详情核对。

GET /case/analytics 支持 region、court、year、cause、label 和 page。首次请求流式读取公开且未被来源撤下的记录，后端缓存聚合所需信息 5 分钟。原文索引目录不计入。地区按法院名称前缀识别，最高人民法院和无法识别者单列。年份取案例收录字段。每篇在同一类别只计一次，类别可重叠。关键词规则可能漏判或命中诉求、不同审级表述，请核对原文，不能据此计算胜诉率。

## 条文和报告

案例深度分析可从依据栏前 1600 个字符解析最多 40 条引用，跳转条文或反查其他案例。匹配不表示所收录的版本适用于该案。Word 报告包括基准案例、样本范围、筛选条件、分类计数、相似度依据、命中片段和来源。报告使用当前筛选的类案样本，最多读取 180 篇候选。全库图表和类案报告的统计范围不同。

## 增量更新

沿用现有资料同步进程。LIBRARY_SYNC_ENABLED 默认开启，LIBRARY_SYNC_HOURS 默认 12 小时，实际运行取决于来源可用性、调度和重试。仅对自动增量批次增加去重。除原有来源、正文和来源标识检查外，对去掉空白后不少于 120 字的正文检查批内及库内重复。保留原记录，不删除历史重复项，不自动覆盖同来源修订。未接入的来源不会自动补全。

## 从 v1.1.5 升级

备份数据库并停服。将补丁置于干净的 v1.1.5 工作区根目录，已使用新版源码可跳过前两行。保留本地数据库、同步和 CASE_INDEX_PYTHON 配置。

    git apply --check v1.1.5-to-v1.1.6.patch
    git apply v1.1.5-to-v1.1.6.patch
    python3 scripts/database.py check
    npm --prefix frontend/pc-portal ci
    npm --prefix frontend/admin ci
    npm --prefix frontend/pc-portal run build
    npm --prefix frontend/admin run build
    python3 scripts/dev.py build
    python3 scripts/dev.py start --preview

本版没有新增数据库表。已有随包资料无需重新导入。空资料库需先按 docs/research-library.md 导入资料。

## 验证

在导入资料的本地隔离测试库运行 scripts/case_analytics_test.py，确认空白变体不重复发布、不同正文可新增并且组合筛选与统计一致。浏览器检查图表翻页、切换筛选、条文定位与反查，下载 Word 后核对样本数和来源。
