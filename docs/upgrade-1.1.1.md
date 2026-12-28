# 法智通 v1.1.1 单篇案例追踪

登录后从[案例检索](http://127.0.0.1:3000/cases)打开库内案例详情，点击「关注单篇」。每个账号最多关注 100 篇，重复关注同一篇会打开原有记录。原有[检索追踪](http://127.0.0.1:3000/case-watch)继续按条件提醒新入库案例，不自动关注单篇。

## 查看变动

- [单篇追踪](http://127.0.0.1:3000/case-follow)支持只看未读、立即检查、展开记录和标记已读。站内消息可直接打开对应的追踪记录，两处已读状态分开管理。
- 服务启动约一分钟后开始检查，默认每轮结束后等待 30 分钟再查。关闭网页后继续运行。可用 CASE_FOLLOW_DELAY 和 CASE_FOLLOW_INTERVAL 调整首次延迟和间隔，单位为毫秒。
- 按库内 ID 比较案由、法院、年份、关键词、来源、摘要、焦点、正文和裁判结果。下架或删除后隐藏摘要，原 ID 重新可用时提醒恢复。仅记录检查发现的变化，不保存历史正文。两次检查之间发生并撤销的修改可能无法发现。外部网站的变动需先同步进本库。
- 取消关注会清除该篇追踪记录，旧通知保留通用提示。重新关注从当前状态开始。

## 从 v1.1.0 升级

备份数据库并停止旧服务。在干净的 v1.1.0 工作区根目录放置解压后的补丁，已使用 v1.1.1 源码可跳过前两行。

    git apply --check v1.1.0-to-v1.1.1.patch
    git apply v1.1.0-to-v1.1.1.patch
    python3 scripts/database.py migrate
    python3 scripts/database.py check
    npm --prefix frontend/pc-portal ci
    npm --prefix frontend/admin ci
    npm --prefix frontend/pc-portal run build
    npm --prefix frontend/admin run build
    python3 scripts/dev.py build
    python3 scripts/dev.py start --preview

保留现有 CASE_INDEX_PYTHON 配置。新增表见 docs/phase21-case-follow.sql。scripts/case_follow_test.py 限本机隔离测试环境使用，需 FZT_TEST_MODE=isolated、DB_HOST=127.0.0.1、库名以 _test 结尾，测试服务的单篇检查延迟和间隔均设为 2000 毫秒。
