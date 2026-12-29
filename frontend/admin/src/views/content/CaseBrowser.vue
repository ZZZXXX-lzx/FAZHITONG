<template>
  <LibraryUpdates @updated="load()" />
  <form class="fzt-actions" @submit.prevent="search">
    <el-input v-model.trim="keyword" placeholder="搜索案例" aria-label="搜索案例" :prefix-icon="Search" maxlength="256" clearable @clear="search" />
    <el-input v-model.trim="court" placeholder="法院名称" aria-label="法院名称" maxlength="128" clearable @clear="search" />
    <el-date-picker v-model="year" type="year" value-format="YYYY" placeholder="裁判或发布年份" aria-label="裁判或发布年份" @change="search" />
    <el-button type="primary" native-type="submit">查询</el-button>
    <el-button @click="reset">重置</el-button>
  </form>
  <el-alert v-if="failed" type="error" :closable="false">
    案例加载失败 <el-button link type="primary" @click="load()">重试</el-button>
  </el-alert>
  <ResponsiveTable :data="rows" :loading="loading" row-key="id" empty-text="暂无符合条件的案例" label="案例记录" :columns="recordColumns">
    <template #title="{ row }">{{ titleOf(row) }}</template>
    <template #court="{ row }">{{ row.courtName || publisher(row) }}</template>
    <template #source="{ row }">
      <a v-if="linkOf(row)" :href="linkOf(row)" target="_blank" rel="noopener noreferrer">{{ publisher(row) }} ↗</a>
      <span v-else>{{ row.source }}</span>
    </template>
    <template #actions="{ row }">
      <el-button link type="primary" @click="open(row)">详情</el-button>
    </template>
  </ResponsiveTable>
  <el-pagination v-if="total" :current-page="page" :page-size="size" :total="total" :pager-count="5"
    layout="total, prev, pager, next" @current-change="load" />

  <el-dialog v-model="dialog" title="案例详情" width="700px" destroy-on-close>
    <template v-if="selected">
      <h3>{{ titleOf(selected) }}</h3>
      <p class="fzt-sub">{{ selected.courtName || publisher(selected) }} · {{ selected.caseYear || '年份不详' }}
        <a v-if="linkOf(selected)" :href="linkOf(selected)" target="_blank" rel="noopener noreferrer">发布原文 ↗</a>
        <span v-if="selected.retired"> · 不再参照</span>
      </p>
      <div class="content">
        <template v-for="[key, title] in fields" :key="key">
          <section v-if="selected[key]">
            <h4>{{ title }}</h4>
            <p>{{ selected[key] }}</p>
          </section>
        </template>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
import ResponsiveTable from '../../../../shared/ResponsiveTable.vue'
import LibraryUpdates from './LibraryUpdates.vue'
import { ref } from 'vue'
import { Search } from '@element-plus/icons-vue'
import { caseApi } from '@/api'
import { usePagedList } from '@/utils/usePagedList'

const recordColumns = [
  { prop: 'title', label: '案例名称与主题', minWidth: 230 },
  { prop: 'court', label: '法院或发布机关', minWidth: 145 },
  { prop: 'caseYear', label: '年份', width: 80 },
  { prop: 'source', label: '来源', minWidth: 120 },
  { prop: 'actions', label: '操作', width: 86 },
]

function linkOf(row) {
  return /^https:\/\/www\.(court|spp)\.gov\.cn\/[\w/]+\.s?html(?:#(?:case|procuratorial)-[a-f0-9]{32})?$/.test(row.source) ? row.source.split('#')[0] : ''
}
function publisher(row) {
  return linkOf(row) ? row.source.includes('www.spp.') ? '最高人民检察院' : '最高人民法院' : '—'
}
function titleOf(row) {
  return linkOf(row) ? row.abstractText?.split('\n')[0] || row.causeName : row.causeName
}
const keyword = ref('')
const year = ref('')
const court = ref('')
const { rows, page, total, size, failed, loading, search, load } = usePagedList(caseApi.search, () => ({
  keyword: keyword.value || undefined, courtName: court.value || undefined, caseYear: year.value || undefined,
}))
const dialog = ref(false)
const selected = ref(null)
const fields = [
  ['abstractText', '摘要'], ['focusPoints', '案例要点'], ['judgmentBasis', '相关法条'],
  ['judgmentResult', '案件办理与结果'], ['fullText', '案例全文'],
]

function reset() {
  keyword.value = court.value = year.value = ''
  search()
}
function open(row) {
  selected.value = row
  dialog.value = true
}
</script>

<style scoped>
.fzt-actions { margin-bottom: 18px; }
.fzt-actions .el-input { width: 210px; }
.fzt-actions .el-date-editor { width: 140px; }
.content { max-height: 55vh; overflow-y: auto; }
section { margin-top: 16px; }
section p { white-space: pre-wrap; margin-top: 6px; line-height: 1.8; }
@media(max-width: 560px) {
  .fzt-actions .el-input { width: 100%; }
  .fzt-actions .el-date-editor { flex: 1 1 110px; }
}
</style>
