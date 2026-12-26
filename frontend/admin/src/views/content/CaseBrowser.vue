<template>
  <form class="fzt-actions" @submit.prevent="search">
    <el-input v-model.trim="keyword" placeholder="搜索案例" aria-label="搜索案例" :prefix-icon="Search" maxlength="256" clearable @clear="search" />
    <el-input v-model.trim="court" placeholder="法院名称" aria-label="法院名称" maxlength="128" clearable @clear="search" />
    <el-date-picker v-model="year" type="year" value-format="YYYY" placeholder="裁判年份" aria-label="裁判年份" @change="search" />
    <el-button type="primary" native-type="submit">查询</el-button>
    <el-button @click="reset">重置</el-button>
  </form>
  <el-alert v-if="failed" type="error" :closable="false">
    案例加载失败 <el-button link type="primary" @click="load()">重试</el-button>
  </el-alert>
  <el-table :data="rows" v-loading="loading" row-key="id" empty-text="暂无符合条件的案例">
    <el-table-column prop="causeName" label="案由" min-width="160" />
    <el-table-column prop="courtName" label="法院" min-width="165" />
    <el-table-column prop="caseYear" label="年份" width="80" />
    <el-table-column prop="source" label="来源" min-width="120" show-overflow-tooltip />
    <el-table-column label="操作" width="86">
      <template #default="{ row }">
        <el-button link type="primary" @click="open(row)">详情</el-button>
      </template>
    </el-table-column>
  </el-table>
  <el-pagination v-if="total" :current-page="page" :page-size="size" :total="total" :pager-count="5"
    layout="total, prev, pager, next" @current-change="load" />

  <el-dialog v-model="dialog" title="案例详情" width="700px" destroy-on-close>
    <template v-if="selected">
      <h3>{{ selected.causeName }}</h3>
      <p class="fzt-sub">{{ selected.courtName }} · {{ selected.caseYear || '年份不详' }} · {{ selected.source || '来源不详' }}</p>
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
import { ref } from 'vue'
import { Search } from '@element-plus/icons-vue'
import { caseApi } from '@/api'
import { usePagedList } from '@/utils/usePagedList'

const keyword = ref('')
const year = ref('')
const court = ref('')
const { rows, page, total, size, failed, loading, search, load } = usePagedList(caseApi.search, () => ({
  keyword: keyword.value || undefined, courtName: court.value || undefined, caseYear: year.value || undefined,
}))
const dialog = ref(false)
const selected = ref(null)
const fields = [
  ['abstractText', '摘要'], ['focusPoints', '争议焦点'], ['judgmentBasis', '判决依据'],
  ['judgmentResult', '裁判结果'], ['fullText', '案例全文'],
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
