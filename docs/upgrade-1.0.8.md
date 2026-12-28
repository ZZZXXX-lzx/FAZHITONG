# 法智通 v1.0.8

基于 v1.0.7。新增最高法 19 个、最高检 20 个公开案例，共 6,081 个。资料库另有 5,783 条法院原文索引，新增 56 份地方性法规，合计 2,932 份法规等资料、116,020 条编号正文。新版同步器可识别最高检部分以“案例一：案名”连续排列的公告，末段按原文摘录，不能据此推断案件已判决。

## 使用方法

- 进入案例检索，输入“李某伟 伪劣种子”，可阅读新增的[最高法农资打假案例](https://www.court.gov.cn/zixun/xiangqing/291091.html)。其他批次含[未成年人司法保护](https://www.court.gov.cn/zixun/xiangqing/288721.html)和[民生执行](https://www.court.gov.cn/zixun/xiangqing/13480.html)等主题。
- 展开法院实务专题，按年份、分类和多个关键词检索。试选基层治理，输入“亚运村 老龄”，打开正文并核对[最高法发布页](https://www.court.gov.cn/zixun/xiangqing/378541.html)。
- 专题为独立静态快照，收录 13 篇公告中的 199 份材料，含司法改革 78 篇、法庭建设 61 篇、基层治理 60 篇。专题不计入公开案件总数，也不参与案件定时同步。

## 升级

在干净的 v1.0.7 源码目录执行，补丁路径按解压位置调整。

    git apply --check v1.0.7-to-v1.0.8.patch
    git apply v1.0.7-to-v1.0.8.patch

备份数据库后使用原有配置运行增量导入。

    python3 scripts/database.py library

按项目 README 重新构建并发布前后端，重启资料同步进程。已提前同步的记录会影响新增数。离线 HTML 可直接打开，查看官方链接需联网。

## 可选扩充

运行 `python3 scripts/research_sync.py backfill` 低频补扫全国和地方目录，中断后可重跑。自动更新服务继续负责日常增量。

第三方整理案例单独导入，不计入上述官方快照。下载[指定版本案例库](https://raw.githubusercontent.com/wesky820/rmfy-case-reader/cd89999960bbde44e9ef7584b4feccefe03c196c/Resources/seed_cases.sqlite.gz)，解压后在项目根目录运行以下命令。先查看去重统计，确认后执行第二条。预览库实测新增 5,139 篇，具体数量随已有数据变化。整理来源及许可见 docs/research-library.md 和 docs/CaseReaderCN-LICENSE.txt。

    python3 scripts/import_reference_cases.py seed_cases.sqlite
    python3 scripts/import_reference_cases.py seed_cases.sqlite --apply
