<template>
  <div class="account-search">
    <button class="toggle" type="button" :aria-expanded="expanded" @click="toggle">
      {{ expanded ? '收起账号检索' : '跨设备使用常用检索' }}
      <span aria-hidden="true">{{ expanded ? '▴' : '▾' }}</span>
    </button>
    <section v-if="expanded" aria-label="账号检索">
      <p class="fzt-sub">只上传你确认保存的名称和检索条件。同一账号可在其他设备上查看和删除，请避免包含个人隐私。</p>
      <div class="tools">
        <el-button size="small" type="primary" plain :disabled="!canSave || busy" @click="save()">保存到账号</el-button>
        <el-select v-if="localItems.length" v-model="selected" size="small" placeholder="选择本机检索" clearable
          aria-label="选择本机检索" :disabled="busy">
          <el-option v-for="item in localItems" :key="item.id" :label="item.name" :value="item.id" />
        </el-select>
        <el-button v-if="localItems.length" size="small" :disabled="!localItem || busy" @click="save(localItem)">从本机导入</el-button>
        <el-button size="small" text :disabled="busy" :loading="loading" @click="load">刷新账号检索</el-button>
      </div>
      <p v-if="failed" role="status" class="failed">加载失败，请刷新账号检索。</p>
      <template v-else-if="!loading">
        <p v-if="!entries.length" class="fzt-sub">账号中还没有保存的{{ kind === 'cases' ? '案例' : '法规' }}检索。</p>
        <div v-for="entry in entries" :key="entry.id" class="entry">
          <button type="button" class="apply" @click="apply(entry)">
            <strong>{{ entry.name }}</strong>
            <span>{{ describe(entry.filters) }}</span>
          </button>
          <router-link v-if="kind === 'cases'" :to="{path:'/case-watch',query:{search:entry.id}}">管理追踪</router-link>
          <el-button size="small" text type="danger" :disabled="busy"
            :aria-label="'删除账号检索：' + entry.name" @click="remove(entry)">删除</el-button>
        </div>
        <p v-if="entries.length" class="fzt-sub">已保存 {{ entries.length }} / {{ MAX_SAVED_SEARCHES }} 组</p>
      </template>
    </section>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { savedSearchApi } from '@/api'
import { readSearchState } from '@/utils/searchQuery'
import { MAX_SAVED_SEARCHES } from '@/utils/savedSearches'

const props = defineProps({
  kind: { type: String, required: true },
  filters: { type: Object, required: true },
  fields: { type: Object, required: true },
  localItems: { type: Array, required: true },
})
const emit = defineEmits(['apply'])
const expanded = ref(false), entries = ref([]), selected = ref('')
const busy = ref(false), loading = ref(false), failed = ref(false)
const localItem = computed(() => props.localItems.find(item => item.id === selected.value))
const clean = filters => readSearchState(filters || {}, props.fields).filters
const canSave = computed(() => Object.keys(clean(props.filters)).length > 0)
const sources = { guidance: '最高法指导性案例', court: '最高法典型案例', procuratorial: '最高检指导性案例', spp: '最高检典型案例', reference: '入库参考案例' }
const labels = { sourceType: '来源', keyword: '关键词', causeName: '案由', courtName: '法院', courtLevel: '法院层级', lawArticle: '法条', caseYear: '年份', lawType: '法规类型' }
const levels = { BASE: '基层', INTERMEDIATE: '中级', HIGH: '高级', SUPREME: '最高' }
let active = true, sequence = 0

function describe(filters) {
  return Object.entries(clean(filters)).map(([field, value]) =>
    labels[field] + ' ' + (field === 'courtLevel' ? levels[value] : field === 'sourceType' ? sources[value] : value)).join(' · ')
}

function toggle() {
  expanded.value = !expanded.value
  if (expanded.value) return load()
}

async function load() {
  const request = ++sequence
  loading.value = true
  failed.value = false
  entries.value = []
  try {
    const result = await savedSearchApi.list(props.kind)
    if (request === sequence) entries.value = result
  } catch {
    if (request === sequence) failed.value = true
  } finally {
    if (request === sequence) loading.value = false
  }
}

async function save(local) {
  if (!active || busy.value) return
  const filters = clean(local ? local.filters : props.filters)
  if (!Object.keys(filters).length) return
  busy.value = true
  try {
    const { value } = await ElMessageBox.prompt(describe(filters), local ? '将本机检索复制到账号' : '保存检索到账号', {
      inputValue: local?.name || '', inputPlaceholder: '为检索命名',
      inputValidator: value => (!!value?.trim() && value.trim().length <= 40) || '名称请填写 1～40 个字符',
      confirmButtonText: '确认保存到账号', cancelButtonText: '取消',
    })
    if (!active) return
    await savedSearchApi.create({ kind: props.kind, name: value.trim(), filters })
    if (!active) return
    selected.value = ''
    ElMessage.success('已保存到账号')
    await load()
  } catch (error) {
    if (active && error?.response?.status === 409) await load()
  } finally { busy.value = false }
}

function apply(entry) {
  const filters = clean(entry.filters)
  if (active && Object.keys(filters).length) emit('apply', filters)
}

async function remove(entry) {
  if (!active || busy.value) return
  busy.value = true
  try {
    await ElMessageBox.confirm('将从账号中删除「' + entry.name + '」，其他设备也会同步删除。相关追踪与阅读记录会清除，本机副本会保留。', '删除账号检索', {
      type: 'warning', confirmButtonText: '确认删除', cancelButtonText: '取消',
    })
    if (!active) return
    await savedSearchApi.remove(entry.id)
    if (active) await load()
  } catch (error) {
    if (active && error?.response?.status === 404) await load()
  } finally { busy.value = false }
}

onBeforeUnmount(() => { active = false; sequence++ })
</script>

<style scoped>
.account-search { border-top: 1px solid var(--line); margin-top: 10px; padding-top: 9px; }
.toggle, .apply { border: 0; color: var(--green); background: transparent; padding: 0; text-align: left; font-size: 13px; }
.toggle span { margin-left: 4px; }
section { margin-top: 8px; }
.tools, .entry { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 10px 0; }
.tools .el-select { width: 156px; }
.tools .el-button { margin: 0; }
.entry { border-top: 1px solid var(--line); }
.apply { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.apply span { display: block; color: var(--muted); font-size: 12px; }
.apply:hover strong, .toggle:hover { text-decoration: underline; }
.failed { color: #a43429; font-size: 13px; }
@media(max-width: 620px) {
  .toggle, .entry .el-button, .tools .el-button { min-height: 34px; }
  .tools { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  .tools .el-select { width: 100%; }
  .tools .el-select :deep(.el-select__wrapper) { min-height: 34px; }
  .tools .el-button:last-child { grid-area: 1 / 2; }
}
</style>
