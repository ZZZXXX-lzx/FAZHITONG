<template>
  <div class="workspace">
    <nav aria-label="案件导航" class="fzt-actions">
      <router-link to="/lawyer">律师工作台</router-link><span>／</span>
      <router-link v-if="route.query.from === 'agenda'" :to="backToAgenda(route.query)">我的日程</router-link>
      <router-link v-else :to="{ path: '/lawyer/cases', query: route.query }">案件管理</router-link>
      <span>／</span>
      <router-link v-if="valid" :to="{path:'/studio',query:{tab:'files',matter:route.params.id}}">卷宗和证据目录</router-link>
      <router-link v-if="valid" :to="{path:'/studio',query:{tab:'analysis',matter:route.params.id}}">办案分析与质证</router-link>
      <span>案件工作台</span>
    </nav>
    <CaseFile v-if="valid && user.token && user.userInfo.userId" :key="scope" :case-id="Number(route.params.id)" />
    <el-result v-else title="无法打开案件" sub-title="请从案件管理中选择可访问的案件。" />
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { backToAgenda } from '@/utils/agenda'
import { useRoute } from 'vue-router'
import { useUserStore } from '@/store/user'
import CaseFile from './CaseFile.vue'

const user = useUserStore()
const route = useRoute()
const valid = computed(() => /^[1-9][0-9]*$/.test(route.params.id) && Number.isSafeInteger(Number(route.params.id)))
const scope = computed(() => [user.userInfo.userId, user.token, route.params.id].join('/'))
</script>

<style scoped>
.workspace { width: min(1180px, calc(100% - 48px)); margin: 20px auto 52px; overflow-wrap: anywhere; }
nav { font-size: 14px; gap: 8px; color: var(--muted); margin-bottom: 18px; }
nav a:hover { text-decoration: underline; }
@media (max-width: 620px) {
  .workspace { width: calc(100% - 28px); margin-top: 14px; }
  nav { font-size: 13px; gap: 4px; }
}
</style>
