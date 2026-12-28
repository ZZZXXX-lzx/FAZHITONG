# 法智通 v1.0.11 协作通知和待办

登录后打开[协作审批](http://127.0.0.1:3000/studio?tab=team)。经办人在[消息中心](http://127.0.0.1:3000/notifications)收到通知，选择“查看协作进度”可直接打开对应记录。“返回全部协作”可切换到待我办理、我发起的、已退回、已完成或已撤回，并按标题查询。

| 操作 | 收到站内消息的人 |
| --- | --- |
| 发起 | 经办人 |
| 经办通过且有复核人 | 复核人和发起人 |
| 完成或退回 | 发起人，若由复核人操作也会通知经办人 |
| 撤回 | 经办人和已指定的复核人 |

通知与业务更新一起提交，只显示固定提示和编号。业务标题、正文和意见留在原协作中。撤回后接收人无法通过历史通知打开记录，发起人仍可查阅。旧记录保留，在升级后的下一次办理时才产生新通知。

## 桌面提醒

在消息中心手动开启并允许浏览器通知。当前标签页转入后台后约每分钟检查一次，未读或到期数量增加时显示通用提示。浏览器可能延迟或暂停后台计时，数量不变时可能漏报。点击提醒让页面回到前台。关闭、刷新、退出登录后停止。请以消息中心记录为准，未接入离线推送、短信或邮件。

## 从 v1.0.10 升级

本补丁基于 2b4bee8。备份数据库和配置，停止旧服务，在干净工作树内执行以下命令。

    git apply --check v1.0.10-to-v1.0.11.patch
    git apply v1.0.10-to-v1.0.11.patch
    python3 scripts/database.py migrate
    python3 scripts/database.py check
    npm --prefix frontend/pc-portal ci
    npm --prefix frontend/admin ci
    npm --prefix frontend/pc-portal run build
    npm --prefix frontend/admin run build
    python3 scripts/dev.py build
    python3 scripts/dev.py start --preview

新增表 studio_reference 见 docs/phase18-studio-inbox.sql。保留原有 CASE_INDEX_PYTHON 配置，索引与 OCR 部署细节见 docs/upgrade-1.0.10.md。回退时可保留新增表，旧版无法跳转新消息。测试脚本 scripts/studio_test.py 和 frontend/e2e/specs/inbox.spec.js 仅应在独立测试环境运行。
