# 案例检索和法律法规

本地门户从数据库检索，后台进程独立检查新发布的材料。首次导入使用 2026 年 12 月 26 日的公开资料快照，收录 5,714 个案例、1,442 份法规等资料和 62,556 条编号正文。覆盖范围有限，请根据案件发生时间、地区和适用版本核对官方原文。

## 从用户端开始

默认本地门户启动后，可直接打开[案例检索](http://127.0.0.1:3000/cases)或[法律法规](http://127.0.0.1:3000/regulations)。自定义端口时请调整链接。

- 从四个来源筛选案例，或试搜[检例第262号](http://127.0.0.1:3000/cases?sourceType=procuratorial&keyword=检例第262号)。检索页显示每个来源的成功检查时间。来自同一篇公告的多个案例可以分别打开，链接指向整批官方原文。未单列审理时间的案例展示发布年份。
- 搜[指导案例237号](http://127.0.0.1:3000/cases?keyword=指导案例237号)，查看裁判要点、基本案情、相关法条及[最高人民法院原文](https://www.court.gov.cn/shenpan/xiangqing/450721.html)。点击关联的劳动合同法第七条，再返回案例检索，原筛选条件会保留。旧案可能引用历史法律及旧条号，关联条文只供查找，需核对原裁判适用的版本。
- 搜[民法典第577条](http://127.0.0.1:3000/regulations?keyword=民法典第577条)或“《公司法》第四十七条”。点击命中片段定位正文。在详情内输入条号或内容可以缩小目录范围。目录保留增订条的“之一”等后缀。
- 可按资料类别筛选，也可以直接输入“工伤保险条例”“劳动合同 经济补偿”等。管理端的法规检索和用户端使用同一套法规筛选、排序规则。

## 收录内容和来源

| 材料 | 数量 | 说明 |
| --- | ---: | --- |
| 最高法指导性案例 | 272 | [最高人民法院指导性案例](https://www.court.gov.cn/shenpan/gengduo/77.html) |
| 最高法典型案例 | 3,057 | [最高人民法院典型案例](https://www.court.gov.cn/zixun/gengduo/104.html) |
| 最高检指导性案例 | 261 | [最高人民检察院指导性案例](https://www.spp.gov.cn/spp/jczdal/index.shtml) |
| 最高检典型案例 | 2,124 | [最高人民检察院典型案例](https://www.spp.gov.cn/spp/zgjdxal/index.shtml) |
| 法律 | 303 | 含宪法、[民法典](https://flk.npc.gov.cn/detail?id=ff808081729d1efe01729d50b5c500bf)、[公司法](https://flk.npc.gov.cn/detail?id=ff8081818c9108eb018cb6922f750c07)等 |
| 行政法规 | 599 | 含工伤保险条例、住房公积金管理条例等 |
| 司法解释 | 348 | 含最高人民法院相关司法解释 |
| 部门规章 | 23 | [国家网信办部门规章](https://www.cac.gov.cn/wxzw/zcfg/bmgz/A09370303index_1.htm)及[劳务派遣](https://rsj.sh.gov.cn/trlzyhshbzbgz_17256/20240813/t0035_1427021.html)、[职工年休假](https://rsj.sh.gov.cn/trlzyhshbzbgz_17256/20200617/t0035_1388390.html)、[明码标价和禁止价格欺诈](https://scjgj.cq.gov.cn/zz/spbq/zwgk/fdzdgknr_146781/lzyj_146821/gz_201630/gjbwgz/202206/t20220602_10775190.html) |
| 地方性法规 | 142 | [国家法律法规数据库](https://flk.npc.gov.cn/)所载部分地方性法规及[北京](https://www.beijing.gov.cn/zhengce/dfxfg/202208/t20220823_2797935.html)、[上海](https://www.shanghai.gov.cn/bzxzlzfjbzcsjzc/20230418/8a0798aa5f444182a33065910f5b272c.html)住房租赁条例 |
| 国际条约 | 27 | 25 项[外交部多边条约目录](https://treaty.mfa.gov.cn/web/duobian.jsp)及两份带条文的公约，即[儿童权利公约](https://www.pwccw.gd.gov.cn/gjzc/content/post_11487.html)、[消除对妇女一切形式歧视公约](https://www.pwccw.gd.gov.cn/fgzc/gjws/content/post_1275213.html) |

统计单位是能够分开的独立案例。典型案例使用发布机关提供的案情、办理结果或意义等公开文本，部分没有完整判决书。检索主题供筛选使用。根据[第一批清理通知](https://www.court.gov.cn/fabu/xiangqing/282441.html)和[后续清理通知](https://www.court.gov.cn/fabu/xiangqing/508031.html)，本包排除了第 9、20、123、136、139、204 号，条目编号不连续。原有演示记录继续保留并标注“模拟案例”，不计入以上公开案例数。

法规等资料按版本统计。其中 1,414 份有编号条文，3 份批复按整篇展示，25 项“条约索引”有目录资料和官方原件入口。前述索引不计入条文数。全国性资料使用国家库新发布的版本和[国家法律法规数据库](https://flk.npc.gov.cn/)公开文本的[2026 年 10 月整理快照](https://github.com/YuleBest/chinese-laws/tree/0e93eb68278075f50e6d78ec77c4c7e303203017)，每份资料保留对应版本的官方详情链接。[刑法](https://fgk.chinatax.gov.cn/zcfgk/c100009/c5212248/content.html)采用 2023 年修正文本。收录时合并排版断行、按条号拆分，保留增订条，未系统收录附件、表格、前言、非条文化文件和历次版本。原文若有排版、条号或版本差异，请以发布机关为准。未提供施行日的记录留空，公约标注国际生效日期。版本标签只说明所收文本。

## 自动检查

运行 `python3 scripts/dev.py run --web` 或 `python3 scripts/dev.py start --preview` 时，服务就绪后会自动启动 `scripts/research_sync.py worker`。进程退出会在一分钟后尝试重启，日志在 `.runtime/library-sync.log`。服务停机期间保留数据与下次检查时间，重启后检查已到期的来源。独立 HTML 是静态资料快照。

- 默认间隔为 12 小时。可在项目 `.env` 中设置 `LIBRARY_SYNC_HOURS=6` 等整数（1 至 168 小时）并重启。新间隔随下次检查生效。设置 `LIBRARY_SYNC_ENABLED=false` 可关闭自动检查。查询已有资料不需要连接发布网站。
- 登录[管理后台的法规管理](http://127.0.0.1:3001/regulation-manage)，点“更新明细”查看每个来源的上次成功时间、下次计划、最近新增数量及待复核原文。时间均显示为北京时间。“立即检查更新”交给在线进程执行，同一来源两分钟内不会重复排队。普通账号无权触发。刷新门户检索页可看到最新数据。
- 如果部署时直接运行 Java 服务，请在项目根目录用相同的目标库配置单独常驻运行 `python3 -Bu scripts/research_sync.py worker`。更新进程需要 MySQL 客户端和访问下列官方来源及国家库官方文档存储的 HTTPS 出站连接。可执行 `python3 -B scripts/research_sync.py once` 做一次检查，或加 `--feed court` 只检查一个来源。无需另设定时任务。
- 九项检查包含四个案例栏目、[最高法有关不再参照的通知](https://www.court.gov.cn/fabu/gengduo/17.html)、国家库全国性资料和地方性法规、网信办部门规章、外交部多边条约目录。逐项名称为 `guidance`、`court`、`procuratorial`、`spp`、`notices`、`national`、`local`、`rules` 和 `treaties`。同步请求仅传递公共目录查询条件或公开资料标识，不上传用户检索、案件、笔记或账号信息。
- 增量检查面向近期发布，逐页至已处理区间，单次最多查 4 页目录、取 8 个新详情。规章与通知检查最新一页。超出单批的内容记录继续位置，约一小时后再查。无法保证覆盖长期停机期间的所有公告、追溯补发的旧材料或同一链接下的静默修改。
- 国家库全国和地方两个栏目每轮还会分别抽取最多 12 个至少 3 天未复查的收录版本，按上次检查时间轮换。只有版本和标题一致的官方结果才能触发效力变更提示。系统按收录版本与施行日期提示“历史版本”“尚未施行”，已识别到停用通知的指导案例显示“不再参照”。标签没有替代官方效力认定的作用。
- 各栏目独立加锁、失败重试。网络失败通常在两小时内重试，写库异常通常在半小时内重试，均不超过配置间隔。任务被中断后，其他进程在 15 分钟租约过期后可以接手。无法确认的文档、条号异常或无法分案的页面留待复核。若仍出现在所检查的目录范围，满 7 天可再次核验。官网失联时保留已有内容。

## 导入和校验

在完整的法智通项目根目录运行。沿用项目的 `.env` 或进程环境变量，先确认 `DB_HOST`、`DB_PORT`、`DB_NAME` 确实指向目标库。需要 Python 3.9+、MySQL 8 和项目要求的客户端。除常规读写权限外，导入账号需要创建临时表的权限。

仅校验离线包时无需数据库连接。

```sh
python3 -B -m unittest discover -s scripts -p 'test_research*.py'
```

新空库随初始化自动导入。需要模拟律师和 8 个模拟案例时可给第一条命令加 `--demo`。

```sh
python3 scripts/database.py init
python3 scripts/database.py check
```

已有库先备份，在副本验证并安排停写。迁移将新建 3 张同步表，并扩展案例来源字段。单独迁移结构不会导入资料。

```sh
python3 scripts/database.py migrate
python3 scripts/database.py check
python3 scripts/database.py library
```

- `data/research/manifest.json` 记录版本、记录数与 SHA-256。导入器会在写入前校验案例、法规和来源目录三个压缩包、来源、字段及条号。数据使用 UTF-8 JSON Lines，法条按 `[条号, 正文]` 保存。
- 通过临时表和事务合并到 `case_government`、`regulation` 和 `regulation_article`。对旧库只升级与项目原始 13 份法规及其 29 条示例逐项相符且未经编辑的记录，保留法规和已有条文的主键。脚本只读取项目原始 SQL 的示例值，请勿在已有库中直接重放这些 SQL。
- 相同来源的法规及同名人工记录保留。国家库同名不同发布日期的版本独立入库，不向旧版混入新条文。案例按来源、原文或案情标识去重，已下架记录保持下架。若整条记录被物理删除，再次导入可能补回该记录。执行结果列出新增、升级及保留数。包含人工数据的库合计可能不同。
- 验证可再次运行 `library`，预期新增和升级均为 0。管理端法规检查可查看未分条、空来源等记录。需回退时停写，按导入前备份恢复相同时间点的数据，避免单独删除条文造成引用失效。
- 更新运行中的环境还需重新构建并启动 `case-service`、`user-service`、`pc-portal` 和 `admin`，参照项目根目录的启动说明。
