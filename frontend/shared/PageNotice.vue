<template>
  <div v-if="notice?.loading" role="status" class="page-notice loading">正在打开{{ notice.title }}…</div>
  <section v-else-if="notice" class="page-notice" role="alert" aria-label="页面加载失败">
    <div>
      <strong>未能打开{{ notice.title }}</strong>
      <p v-if="notice.login">暂时无法确认当前账号，请检查网络后重试或重新登录。</p>
      <p v-else>页面可能已更新或网络中断。请检查网络后重新打开。</p>
    </div>
    <div class="actions">
      <a :href="notice.href">重新打开</a>
      <a v-if="notice.login" :href="notice.login">重新登录</a>
      <a v-else-if="notice.initial && notice.href !== '/'" href="/">返回首页</a>
      <button v-else-if="!notice.initial" type="button" @click="dismiss">留在当前页</button>
    </div>
  </section>
</template>

<script setup>
import { pageNotice as notice } from '@/router'
function dismiss() {
  notice.value = null
}
</script>

<style scoped>
.page-notice {
  position: fixed;
  top: calc(env(safe-area-inset-top, 0px) + 14px);
  left: 50%;
  transform: translateX(-50%);
  z-index: 5000;
  width: max-content;
  max-width: calc(100vw - 24px);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px;
  padding: 16px 18px;
  border: 1px solid #e0c596;
  border-radius: 12px;
  color: var(--ink);
  background: #fffdf7;
  box-shadow: 0 6px 22px #1b392625;
  font-size: 14px;
}
p { color: var(--muted); margin-top: 4px; }
.actions { display: flex; gap: 14px; align-items: center; }
.actions a:first-child { background: var(--green); color: white; border-radius: 7px; padding: 9px 14px; }
button { color: var(--green); border: none; background: transparent; padding: 8px 0; }
.loading { pointer-events: none; border-color: var(--line); background: white; padding: 10px 16px; }
</style>
