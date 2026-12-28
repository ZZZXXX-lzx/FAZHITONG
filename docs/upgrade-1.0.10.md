# 法智通 v1.0.10 办案工作台

从服务页进入[办案工作台](http://127.0.0.1:3000/studio)。可从案例详情选入类案，也可在律师案件和企业合同详情带入已有资料。建议用虚拟材料先走一次导入、核对、导出和恢复。

| 模块 | 可以完成的工作 | 使用范围 |
| --- | --- | --- |
| 类案研究 | 按关键词、案情扩词或语义检索，按来源、法院、年份、法条筛选，对比至多 8 篇，检查法条引用 | 语义检索按公开案例词语共现关系选取至多 300 篇，再筛选并对部分争点重排。分布图仅统计当前结果，不能推算胜诉率 |
| 法规追踪 | 查指定日期前最近收录版本，关注标题及状态变化 | 同一浏览器本地保存，工作台打开期间每半小时检查。关注列表可能被同一浏览器的其他使用者看到，关闭后不会推送。版本需核实 |
| 卷宗证据 | 导入 PDF、DOCX、文本和图片，中文 OCR、卷内搜索、时间线、证据编号与页码、核对标记 | 浏览器提取文字，扫描识别会误读数字。请逐页核对原件。PDF 每份至多 100 页 |
| 庭审与维权 | 按常见场景提示证据线索、庭前问题，准备文书草稿 | 规则提示需要人工复核。提交草稿前检查脱敏预览。模型未配置时使用模板或规则 |
| 工时与交接 | 名单冲突初筛、分工、计时、时薪和收款标记 | 不能覆盖关联企业和全部潜在冲突。收款标记只用于记账 |
| 合同审阅 | 比较版本、标记增删、检查风险词 | 需要人工复核条款上下文 |
| 协作审批 | 登录后指定经办人和可选复核人，提交、退回、撤回并查询历史 | 接收人从提交起可读共享文字。请核对账号和编号。审批不授予原案权限，不产生电子签章 |
| 报告归档 | 自选章节导出 Word，打印或另存 PDF，打包案例文字，以口令加密导出和恢复 .fzt | 档案包含提取文字，不含原件。遗失口令无法找回。加密功能要求 HTTPS 或本机安全环境 |

页面中的临时材料在刷新或关闭后丢失。检索词会发送给服务器并可能进入访问日志，仅输入脱敏信息。发起协作会把提交的文字保存到服务器。起草服务可能调用部署者配置的外部模型，请先核实服务配置和数据授权。自动脱敏不能保证覆盖姓名及所有可识别信息。

## 从 v1.0.9 升级

基于 c5f6b0f，在干净工作树应用补丁。备份数据库并保留环境配置，停止旧服务后执行下列命令。

    git apply --check v1.0.9-to-v1.0.10.patch
    git apply v1.0.9-to-v1.0.10.patch
    python3 scripts/database.py migrate
    python3 scripts/database.py check
    npm --prefix frontend/pc-portal ci
    npm --prefix frontend/admin ci
    npm --prefix frontend/pc-portal run build
    npm --prefix frontend/admin run build
    python3 scripts/dev.py build

新增表结构见 docs/phase17-workflow.sql。部署网页时保留 dist/ocr 和全部静态资源。升级包不含用户资料、外部模型、密钥、第三方参考案例或本机数据库。资料导入见 docs/research-library.md。

## 启用本地语义检索

先导入公开案例。以下示例适用于 macOS 或 Linux，使用 Python 3.9 至 3.12。在项目根目录执行。

    python3 -m venv .runtime/search
    .runtime/search/bin/python -m pip install -r scripts/requirements-search.txt
    .runtime/search/bin/python scripts/build_case_index.py
    CASE_INDEX_PYTHON="$PWD/.runtime/search/bin/python" python3 scripts/dev.py start --preview

也可将 CASE_INDEX_PYTHON 的绝对路径写入本机 .env。设置后，启动脚本在索引缺失或达到 12 小时时重建，失败保留原索引，日志见 .runtime/case-index.log。单独部署时请设置 CASE_INDEX 为索引绝对路径，并定时运行构建脚本。默认文件为 .runtime/case-lsa.bin。算法为字符二元组 TF-IDF 和截断奇异值分解，仅使用在架的指定公开来源，新增资料在重建后纳入。未安装依赖时可直接用 python3 scripts/dev.py start --preview，关键词和案情匹配仍可用。

## 尚未接入

当前版本没有完成真实支付对账与开票、可信电子签章和存证、音视频咨询、站外通知、商业数据库授权接入或全量历史覆盖。上线前还需完成生产环境权限、备份恢复、隐私与安全验收。
