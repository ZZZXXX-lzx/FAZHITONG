<template>
  <el-card shadow="never">
    <template #header>
      <div class="heading">
        <strong>最近文书</strong>
        <router-link :to="{ path: '/documents', query: { mode: 'records' } }">我的文书</router-link>
      </div>
    </template>
    <div v-loading="loading" class="records">
      <el-button v-if="error" link type="primary" @click="load()">文书加载失败，点击重试</el-button>
      <el-empty v-else-if="!loading && !records.length" description="暂无已保存的文书" :image-size="52" />
      <router-link v-for="record in records" :key="record.id" class="record"
        :to="{ path: '/documents', query: { mode: 'records', recordId: String(record.id) } }">
        <strong>{{ record.docName || '历史文书' }}</strong>
        <time>{{ recordTime(record.createTime) }}</time>
      </router-link>
    </div>
    <el-button text type="primary" @click="$router.push('/lawyer/templates')">起草新文书</el-button>
  </el-card>
</template>

<script setup>
import { useDocumentRecords, recordTime } from '@/composables/useDocumentRecords'

const { records, loading, error, load } = useDocumentRecords(5)
defineExpose({ load })
</script>

<style scoped>
.heading, .record { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; }
.records { min-height: 108px; }
.record { border-bottom: 1px solid var(--el-border-color-lighter); padding: 16px 0; overflow-wrap: anywhere; }
time { color: var(--muted); font-size: 13px; }
a { color: var(--green); font-size: 14px; text-decoration: none; }
a:hover { text-decoration: underline; }
.el-button { margin-top: 10px; }
</style>
