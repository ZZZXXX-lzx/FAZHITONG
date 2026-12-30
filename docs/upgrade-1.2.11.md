# 法智通 v1.2.11 · 检索报告账号草稿

## 换设备继续写报告

1. 登录门户，在[法规检索](http://127.0.0.1:3000/regulations?keyword=劳动合同法第七条&edition=recent)选取条文，也可以从案例详情加入案例。打开“检索报告”，填写标题、核对日期和研究说明。
2. 点击“保存并开启自动保存”。看到“已保存到账号”后再离开。此后停止编辑约一秒会自动保存，点击“立即保存”可提前提交。若网络失败，保留当前页并重试。登录过期、退出或切换账号会清除本页内容。
3. 在连接同一服务的另一台设备上登录同一账号，打开“检索报告”，点击“读取账号草稿”。本页有内容时需确认替换。读取成功也会开启自动保存。localhost 仅在本机可用。
4. 需要暂时停止上传时点击“暂停同步”，恢复时会提交本页修改。“清空报告”断开同步并清空本页。“删除账号草稿”删除服务器上的当前草稿，保留本页内容。

每账号一份私有草稿，最多 200 份材料，序列化正文不超过 1 MiB。保存范围包括所选材料快照、顺序、案例段落勾选、核验提示和研究说明。类案分析进度仍保存在当前标签页。草稿不提供团队共享或历史版本。账号草稿以普通文本存储在服务数据库中，敏感内容请按所在机构规定处理。

## 多端冲突

每次保存分配新版本号。服务按登录账号和版本号核对更新与删除。其他窗口修改、删除或重建后，当前窗口的旧版本无法覆盖。先导出本页 Word 或另行复制说明，再读取账号草稿，核对后合并。没有自动合并或后台实时推送。

## 升级

从干净的 v1.2.9（6c2c6bf）或 v1.2.10（2f60ab7）选择对应起点的一个补丁。先用 git apply --check 检查，再用 git apply 应用。备份数据库和旧产物，先在副本验证。暂停服务后在项目根目录执行以下命令。

~~~sh
python3 scripts/database.py migrate
python3 scripts/database.py check
python3 scripts/dev.py build
npm --prefix frontend/pc-portal ci
npm --prefix frontend/pc-portal run build
~~~

标准库增至 77 张表。新表定义见 docs/phase25-report.sql，初始化与升级共用。使用原启动方式重启服务和门户，保持原数据库配置。回退前停写并备份新增草稿，恢复旧门户和后端，保留新表供后续恢复。

## 验证

门户单元测试使用 npm --prefix frontend/pc-portal test。浏览器测试需使用独立测试库、关闭外部模型，启动门户和后端，在 frontend/e2e 中执行以下命令。测试会注册临时账号。

~~~sh
for engine in chromium webkit firefox; do
  FZT_TEST_MODE=isolated FZT_TEST_LIBRARY=1 PLAYWRIGHT_BROWSER=$engine npx playwright test account-report research-session sample-range batch-research search-report
done
~~~
