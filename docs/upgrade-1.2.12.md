# 法智通 v1.2.12 · 我的报告与历史版本

## 保存多份报告

1. 登录后在[法规检索](http://127.0.0.1:3000/regulations?keyword=劳动合同法第七条&edition=recent)或案例检索打开“检索报告”。选择材料，填写标题和研究说明。
2. 点击“保存为新版本”。每次点击都会保留独立快照。同一标题的快照归在一起，最新版本排在前面。用不同标题区分不同报告。保存时不改变自动保存开关。
3. 打开“我的报告与历史版本”，按标题搜索，展开报告，点击“预览版本”。换设备后需登录同一服务的同一账号，可用“刷新列表”查看最新记录。
4. 如本页还有未保存的内容，请先另存或导出。确认“载入本页并断开同步”后，旧版的标题、说明、核对日期、材料和段落勾选会替换本页内容。此操作会停止自动保存，账号草稿与归档不受影响。继续修改后可另存新版本。
5. “删除此版”只删除确认的版本，无法撤销。删除最后一个版本后该标题从目录消失。

账号保留一份自动保存草稿，另有最多 100 个手动归档版本，所有标题共享额度。每版上限为 200 份材料和 1 MiB。达到上限后需要手动清理。默认仅本人可访问，服务端以普通文本保存。历史快照不会自动更新法规或案例，引用前请重新核对。

## 从 v1.2.11 升级

在干净的 6244b6c 源码上检查并应用补丁。备份数据库和产物，先在副本上验证，停写后再升级。已有草稿无需转换。新增表 research_report_version 已接入初始化、迁移和结构检查。

~~~sh
git apply --check v1.2.11-v1.2.12.patch
git apply v1.2.11-v1.2.12.patch
python3 scripts/database.py migrate
python3 scripts/database.py check
python3 scripts/dev.py build
npm --prefix frontend/pc-portal ci
npm --prefix frontend/pc-portal run build
~~~

按原配置重启门户和后端。标准库现有 78 张表。回退时停写、备份新增版本，恢复旧门户与后端，保留新表。

## 回归

在关闭外部模型的隔离测试库运行，测试会注册临时账号。安装浏览器测试依赖后进入 frontend/e2e 运行。

~~~sh
FZT_TEST_MODE=isolated npx playwright test report-quota
for engine in chromium webkit firefox; do
  FZT_TEST_MODE=isolated FZT_TEST_LIBRARY=1 PLAYWRIGHT_BROWSER=$engine npx playwright test account-report research-session sample-range batch-research search-report
done
~~~
