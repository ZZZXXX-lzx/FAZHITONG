<template>
  <div>
    <div class="fzt-heading">
      <div>
        <h1>操作日志</h1>
        <p>导出包含符合查询条件的所有记录，每次最多 5,000 条。</p>
      </div>
      <el-button type="primary" plain :icon="Download" :loading="exporting" :disabled="!canExport" @click="exportResults">
        导出查询结果
      </el-button>
    </div>
    <section class="fzt-panel">
      <form class="filters" @submit.prevent="search">
        <el-input v-model="keyword" placeholder="搜索操作内容 / 操作人" clearable maxlength="255" @clear="search" />
        <el-select v-model="type" aria-label="操作类型" placeholder="全部操作类型" clearable @change="search">
          <el-option v-for="(label, code) in types" :key="code" :label="label" :value="code" />
        </el-select>
        <el-select v-model="result" aria-label="操作结果" placeholder="全部结果" clearable @change="search">
          <el-option label="成功" value="成功" />
          <el-option label="失败" value="失败" />
        </el-select>
        <el-date-picker v-model="start" type="date" value-format="YYYY-MM-DD" placeholder="开始日期" @change="search" />
        <el-date-picker v-model="end" type="date" value-format="YYYY-MM-DD" placeholder="结束日期" @change="search" />
        <div class="fzt-actions">
          <el-button type="primary" native-type="submit" :disabled="invalid">查询</el-button>
          <el-button @click="reset">重置</el-button>
        </div>
      </form>
      <p v-if="invalid" role="alert" class="notice">开始日期不能晚于结束日期。</p>
      <p v-else-if="changed" role="status" class="notice">筛选条件已更改，点击查询后再导出。</p>
      <p v-else-if="total > 5000" role="status" class="notice">当前结果超过 5,000 条，请缩小日期范围后导出。</p>
      <el-button v-if="typesFailed" link type="primary" @click="loadTypes">操作类型加载失败，点击重试</el-button>
      <el-alert v-if="failed" type="error" :closable="false">
        日志查询失败 <el-button link type="primary" @click="fetchData(page)">重试</el-button>
      </el-alert>
      <el-table v-else :data="logs" stripe v-loading="loading" empty-text="暂无符合条件的操作日志">
        <el-table-column label="时间" width="174">
          <template #default="{ row }">{{ formatTime(row.createTime) }}</template>
        </el-table-column>
        <el-table-column prop="username" label="操作人" min-width="105">
          <template #default="{ row }">{{ row.username || '—' }}</template>
        </el-table-column>
        <el-table-column prop="actionType" label="操作类型" width="104" />
        <el-table-column prop="action" label="操作内容" min-width="210" />
        <el-table-column prop="ip" label="IP 地址" width="147">
          <template #default="{ row }">{{ row.ip || '—' }}</template>
        </el-table-column>
        <el-table-column prop="result" label="结果" width="76">
          <template #default="{ row }">
            <el-tag :type="row.result === '成功' ? 'success' : 'danger'" size="small">{{ row.result || '—' }}</el-tag>
          </template>
        </el-table-column>
      </el-table>
      <el-pagination v-if="total" background layout="total, prev, pager, next" :pager-count="5"
        :total="total" :page-size="pageSize" :current-page="page" @current-change="fetchData" />
    </section>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Download } from '@element-plus/icons-vue'
import { operationLogApi } from '@/api'

const keyword = ref(''), type = ref(''), result = ref(''), start = ref(''), end = ref('')
const types = ref({}), logs = ref([]), applied = ref({})
const typesFailed = ref(false), failed = ref(false), loading = ref(false), exporting = ref(false)
const page = ref(1), total = ref(0), pageSize = 20
const filters = computed(() => ({
  keyword: keyword.value.trim() || undefined, type: type.value || undefined, result: result.value || undefined,
  startDate: start.value || undefined, endDate: end.value || undefined,
}))
const invalid = computed(() => !!start.value && !!end.value && start.value > end.value)
const changed = computed(() => JSON.stringify(filters.value) !== JSON.stringify(applied.value))
const canExport = computed(() => !loading.value && !failed.value && !changed.value && total.value > 0 && total.value <= 5000)
const formatTime = value => value ? String(value).replace('T', ' ').slice(0, 19) : '—'
let sequence = 0, active = true

async function loadTypes() {
  typesFailed.value = false
  try { types.value = await operationLogApi.types() }
  catch { typesFailed.value = true }
}

async function fetchData(next) {
  const request = ++sequence
  page.value = next
  loading.value = true
  failed.value = false
  try {
    const data = await operationLogApi.list({ ...applied.value, page: next, size: pageSize })
    if (request !== sequence) return
    logs.value = data.list
    total.value = data.total
  } catch {
    if (request === sequence) { failed.value = true; logs.value = []; total.value = 0 }
  } finally {
    if (request === sequence) loading.value = false
  }
}

function search() {
  if (invalid.value) return
  applied.value = filters.value
  return fetchData(1)
}

function reset() {
  keyword.value = type.value = result.value = start.value = end.value = ''
  return search()
}

async function exportResults() {
  if (!canExport.value || exporting.value) return
  exporting.value = true
  try {
    const { csv, count } = await operationLogApi.export(applied.value)
    if (!active) return
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }))
    link.download = '操作日志-' + Date.now() + '.csv'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    ElMessage.success('已导出 ' + count + ' 条记录')
  } catch { /* 拦截器显示服务端返回的导出限制。 */ }
  finally { exporting.value = false }
}

onMounted(() => { loadTypes(); search() })
onBeforeUnmount(() => { sequence++; active = false })
</script>

<style scoped>
.filters { display: grid; grid-template-columns: minmax(190px, 1fr) 145px 114px 152px 152px auto; gap: 10px; margin-bottom: 17px; }
.filters :deep(.el-date-editor) { width: 100%; }
.notice { font-size: 13px; color: var(--gold); margin: 0 0 12px; }
.el-pagination { flex-wrap: wrap; }
@media(max-width: 1300px) {
  .filters { grid-template-columns: 1.4fr 1fr 1fr; }
}
@media(max-width: 700px) {
  .filters { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .filters > :first-child, .filters > :last-child { grid-column: 1 / -1; }
}
</style>
