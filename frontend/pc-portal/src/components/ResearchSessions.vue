<template>
  <aside v-if="entries.length" class="sessions">
    <strong>本标签页保存的研究进度</strong>
    <div v-for="entry in entries" :key="entry.id">
      <router-link :to="{ path: '/case-insights', query: { id: entry.id } }">{{ entry.name }}</router-link>
      <span>{{ entry.scope }} · {{ entry.loaded }} / {{ entry.total }} 篇 · {{ new Date(entry.saved).toLocaleString() }}</span>
      <button @click="forget(entry.id)">删除进度</button>
    </div>
  </aside>
</template>
<script setup>
import { ref, watch } from 'vue'
import { useUserStore } from '@/store/user'
import { listSessions, ownerOf, removeSession } from '@/utils/researchSession'
const user = useUserStore()
const entries = ref([])
watch(() => ownerOf(user), owner => {
  try { entries.value = owner ? listSessions(sessionStorage, owner) : [] }
  catch { entries.value = [] }
}, { immediate: true })
function forget(id) {
  if (!window.confirm('删除这份研究进度？')) return
  removeSession(sessionStorage, id)
  entries.value = entries.value.filter(e => e.id !== id)
}
</script>
<style scoped>
.sessions { margin: 12px 0; padding: 14px; background: #eff7f4; color: #174b42; border-radius: 10px; overflow-wrap: anywhere; }
.sessions div { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; margin-top: 8px; font-size: 14px; }
.sessions a, .sessions button { color: #086759; }
.sessions button { cursor: pointer; background: white; border: 1px solid #b9d4cc; padding: 6px; border-radius: 6px; }
</style>
