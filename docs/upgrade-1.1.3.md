# 法智通 v1.1.3 资料扩容、历史补录与质检

## 随包资料

| 分类 | 本次增补 | 合计 |
| --- | ---: | ---: |
| 法规等资料（含历史版本、目录） | 265 | 3,724 |
| 编号正文 | 10,386 | 147,428 |
| 可独立阅读的公开案例 | 16 | 6,097 |
| 法院原文索引 | 3 | 5,786 |

新增地方性法规 255 份、行政法规 3 份、司法解释 7 份。案例增补最高法指导性案例第 280 至 291 号、最高检典型案例 4 篇。第 290、291 号按调解案例展示，保留原始调解指引及结果。随包资料未覆盖所有历史版本及案例，第 45 号未在本轮目录中找到独立条目。索引只提供原文入口。公开案例中部分为案情和要点，未附完整裁判文书。另行导入的第三方参考案例及本地同步新增内容不包含在这些数字中。

## 日常使用

- [法规管理](http://127.0.0.1:3001/regulation-manage)的“资料质检”按需汇总法规版本、编号条文、在架案例、原文索引、待补录和待复核数量。检查缺失来源或内容、孤立条文、同版本条号重复及在架案例正文完全相同的情况。重复按组计数，最多展示 10 个示例 ID。只检查数据结构，不判断资料效力、真实性或语义重复。
- “更新明细”显示续查页码和待复核来源。网络失败保留进度，原文结构无法识别时转人工复核。不要将“已检查”理解为所有原文都已收录。
- 四个案例来源继续按既有同步周期自动运行。能识别尾页时，检查首页后回看上一页并继续历史目录，不因连续遇到已知案例提前停止。每轮最多 4 页和 8 个新详情。不能识别分页时保留原有增量模式。
- 集中补扫可运行 `python3 scripts/research_sync.py backfill-cases`。法规补扫沿用 `python3 scripts/research_sync.py backfill`。可中断后续跑。不要并行启动同一补扫命令。
- 资料来源、语义索引刷新和已知限制详见 docs/research-library.md 及 docs/upgrade-1.0.10.md。

## 从 v1.1.2 升级

备份数据库并停服。将补丁置于干净的 v1.1.2 工作区根目录，已使用新版源码可跳过前两行。保留本地数据库、同步和 CASE_INDEX_PYTHON 配置。

    git apply --check v1.1.2-to-v1.1.3.patch
    git apply v1.1.2-to-v1.1.3.patch
    python3 scripts/database.py check
    python3 scripts/database.py library
    npm --prefix frontend/pc-portal ci
    npm --prefix frontend/admin ci
    npm --prefix frontend/pc-portal run build
    npm --prefix frontend/admin run build
    python3 scripts/dev.py build
    python3 scripts/dev.py start --preview

本版无新增表。导入会跳过本库已有资料，实际新增量取决于已同步的内容。scripts/library_quality_test.py 仅用于隔离的本地测试库。
