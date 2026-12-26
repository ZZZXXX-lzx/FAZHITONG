<template>
  <section class="fzt-panel activity" aria-label="办案进展">
    <div class="fzt-heading">
      <h2>进展与笔记</h2>
      <el-button type="primary" :icon="EditPen" @click="open()">写笔记</el-button>
    </div>
    <form class="search" @submit.prevent="search">
      <el-select v-model="kind" aria-label="按进展类型筛选" @change="search">
        <el-option v-for="(label, value) in kinds" :key="value" :value="value" :label="label" />
      </el-select>
      <el-input v-model="keyword" placeholder="搜索笔记或进展" maxlength="100" clearable @clear="search" />
      <el-button native-type="submit" :icon="Search" aria-label="搜索进展" />
    </form>
    <div v-loading="loading" class="history">
      <el-button v-if="error" link type="primary" @click="load()">进展加载失败，点击重试</el-button>
      <el-empty v-else-if="!loading && !rows.length" :description="applied || kind !== 'ALL' ? '未找到相应记录' : '还没有进展，写下第一条办案笔记'" :image-size="60" />
      <ol v-else>
        <li v-for="item in rows" :key="item.id" :class="{ note: item.kind === 'NOTE' }">
          <span class="marker"><el-icon :size="15"><component :is="icons[item.kind]" /></el-icon></span>
          <div class="event">
            <div class="meta">
              <strong>{{ kinds[item.kind] }}</strong>
              <time>{{ recordTime(item.createTime) }}</time>
              <span v-if="item.editTime">更新于 {{ recordTime(item.editTime) }}</span>
            </div>
            <p>{{ item.content }}</p>
            <div v-if="item.kind === 'NOTE'" class="fzt-actions">
              <el-button link type="primary" :disabled="busy" @click="open(item)">编辑笔记</el-button>
              <el-button link :disabled="busy" @click="remove(item)">删除笔记</el-button>
            </div>
          </div>
        </li>
      </ol>
    </div>
    <el-pagination v-if="total > size" small :pager-count="5" layout="prev, pager, next" :page-size="size"
      :total="total" :current-page="page" @current-change="load" />
    <el-dialog v-model="visible" :title="editing ? '编辑笔记' : '写办案笔记'" width="min(540px, 94vw)"
      :close-on-click-modal="false" :show-close="!busy" :close-on-press-escape="!busy">
      <el-input v-model="content" type="textarea" :rows="7" aria-label="笔记内容" placeholder="记录沟通结论、材料缺口或下一步安排"
        maxlength="4000" show-word-limit :readonly="busy" />
      <el-alert v-if="conflict" title="笔记已变化，你的输入已保留。请复制需要的内容，关闭后查看最新记录。" type="warning" :closable="false" />
      <template #footer>
        <el-button :disabled="busy" @click="visible = false">取消</el-button>
        <el-button type="primary" :disabled="!content.trim() || conflict" :loading="busy" @click="save">保存笔记</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { ElMessageBox, ElMessage } from 'element-plus'
import { Briefcase, CircleCheck, Document, EditPen, Search } from '@element-plus/icons-vue'
import { matterApi } from '@/api'
import { recordTime } from '@/composables/useDocumentRecords'
import { usePagedQuery } from '@/composables/usePagedQuery'

const props = defineProps({ caseId: { type: Number, required: true } })
const emit = defineEmits(['changed'])
const kinds = { ALL: '全部进展', NOTE: '办案笔记', CASE: '案件状态', TASK: '待办动态', DOCUMENT: '文书动态' }
const icons = { NOTE: EditPen, CASE: Briefcase, TASK: CircleCheck, DOCUMENT: Document }
const kind = ref('ALL'), keyword = ref(''), applied = ref('')
const busy = ref(false), conflict = ref(false), visible = ref(false), editing = ref(null), content = ref('')
const { rows, page, size, total, load, error, loading } = usePagedQuery(params =>
  matterApi.activities(props.caseId, { ...params, kind: kind.value === 'ALL' ? undefined : kind.value, keyword: applied.value || undefined }), 8)
let active = true

function search() { applied.value = keyword.value.trim(); return load(1) }
function notes() { kind.value = 'NOTE'; keyword.value = ''; search() }
function open(note) {
  if (busy.value) return
  editing.value = note || null
  content.value = note?.content || ''
  conflict.value = false
  visible.value = true
}

async function save() {
  if (!active || !content.value.trim() || busy.value || conflict.value) return
  busy.value = true
  try {
    if (editing.value) await matterApi.updateNote(props.caseId, editing.value, content.value.trim())
    else await matterApi.addNote(props.caseId, content.value.trim())
    if (!active) return
    visible.value = false
    emit('changed')
    ElMessage.success('笔记已保存')
    if (editing.value) await load()
    else { kind.value = 'ALL'; keyword.value = ''; await search() }
  } catch (e) {
    if (active && e.response?.status === 409) { conflict.value = true; await load(); emit('changed') }
  } finally { busy.value = false }
}

async function remove(note) {
  if (busy.value) return
  busy.value = true
  try {
    await ElMessageBox.confirm('删除后无法恢复这条办案笔记。确定删除？', '删除笔记', { confirmButtonText: '删除', cancelButtonText: '取消' })
    if (!active) return
    await matterApi.deleteNote(props.caseId, note)
    if (active) { await load(); emit('changed') }
  } catch (e) {
    if (active && e?.response?.status === 409) { await load(); emit('changed') }
  } finally { busy.value = false }
}

onMounted(() => load())
onBeforeUnmount(() => { active = false })
defineExpose({ load, notes })
</script>

<style scoped>
h2 { font-size: 19px; }
.search { display: grid; grid-template-columns: 125px minmax(0, 1fr) 44px; gap: 8px; }
.history { min-height: 120px; margin-top: 22px; }
ol { list-style: none; padding: 0; }
li { position: relative; display: flex; align-items: flex-start; gap: 14px; padding: 0 0 20px; }
li:not(:last-child)::before { content: ''; position: absolute; top: 30px; bottom: 0; left: 14px; width: 1px; background: var(--line); }
.marker { display: grid; place-content: center; width: 30px; height: 30px; flex-shrink: 0; background: var(--paper); color: var(--muted); border: 1px solid var(--line); border-radius: 50%; }
.note .marker { color: white; background: var(--green); border-color: var(--green); }
.event { flex: 1; min-width: 0; }
.meta { display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 10px; font-size: 12px; color: var(--muted); }
.meta strong { font-size: 14px; color: var(--ink); }
.note .meta strong { color: var(--green); }
p { font-size: 14px; white-space: pre-wrap; margin-top: 3px; }
.note p { background: #f3f8f6; border-radius: 8px; line-height: 1.8; margin: 8px 0; padding: 12px 14px; }
.el-alert { margin-top: 10px; }
@media (max-width: 540px) {
  .search { grid-template-columns: 102px minmax(0, 1fr) 34px; gap: 5px; }
  .search :deep(.el-select__wrapper), .search :deep(.el-input__wrapper) { padding-inline: 7px; }
  li { gap: 9px; }
}
</style>
