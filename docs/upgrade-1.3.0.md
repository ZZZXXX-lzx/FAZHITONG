# 法智通 v1.3.0 · 报告对比与团队审阅

## 核对修改

1. 登录[门户](http://127.0.0.1:3000/regulations)，在“检索报告”填写标题、说明和核对日期，选取法规或案例。点击“保存为新版本”。修改后再存一版，或保留当前工作稿。
2. 展开“对比报告版本”，选择原稿和新稿。编号与历史目录一致，支持跨标题对比。新稿也可选当前工作稿。新保存的版本可通过“重新加载版本”获取。
3. 点击“生成差异清单”。逐项核对标题、日期、说明、材料增删与排序、条文和勾选的案例段落。点击“导出差异 Word”保存文件。对比不会修改已存版本或提交本页草稿。

同名不同版本法规按材料编号分别列为移除和新增。同一材料的条文按库内编号匹配。差异数按变化项目统计。清单保留前后文本，曾在旧版勾选而在新版取消的内容仍可能显示在原稿一侧。清单不判断法律效力或修改理由。

## 提交团队审阅

在[团队看板](http://127.0.0.1:3000/studio?tab=board)打开本人发起且尚未关闭的任务。在“添加材料文字”中展开“从检索报告引入审阅材料”。选择指定版本或差异清单，预览后点击“填入材料，暂不共享”。

- 填入会将可见范围重置为仅发起人。已有编辑内容时会提示确认替换。系统尝试遮盖常见号码和邮箱。请再检查名称、地址、案号和其他敏感文字，超过 50000 字需自行删减。
- 选择允许查看的角色，点击“保存材料”并确认。经办人接收任务后、复核人收到提交后，才能按授权查看相应文字。通过任务现有意见、退回和复核流程办理。
- 共享的是选定时的文字副本。团队成员无法通过该副本浏览个人版本库。后续修改、删除个人归档不会同步更改已保存的任务材料。停止共享不能收回已复制的内容。
- 本版不支持多人实时编辑同一份报告或逐字定位批注。

## 升级与回退

从 v1.2.12 的 80f29b7 升级。本次仅需更新门户，沿用原后端和数据库。备份旧门户产物，在干净源码上执行以下命令。

~~~sh
git apply --check v1.2.12-v1.3.0.patch
git apply v1.2.12-v1.3.0.patch
npm --prefix frontend/pc-portal ci
npm --prefix frontend/pc-portal test
npm --prefix frontend/pc-portal run build
~~~

按原配置发布 frontend/pc-portal/dist 并刷新页面。回退时换回旧门户产物。已保存到团队任务的材料会保留，需要时由发起人管理授权。

## 验证

安装浏览器测试依赖，启动关闭外部模型的隔离测试服务，在 frontend/e2e 执行以下命令。用例会注册测试账号并保存模拟任务。

~~~sh
export FZT_TEST_MODE=isolated FZT_TEST_LIBRARY=1
for engine in chromium webkit firefox; do
  PLAYWRIGHT_BROWSER=$engine npx playwright test account-report report-quota research-session sample-range batch-research search-report
  PLAYWRIGHT_BROWSER=$engine npx playwright test board.spec.js -g '三方账号|另一标签页退出'
done
~~~
