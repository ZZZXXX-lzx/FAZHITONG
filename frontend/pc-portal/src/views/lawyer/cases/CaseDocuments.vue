<template>
  <section class="fzt-panel documents" aria-label="关联文书">
    <div class="fzt-heading">
      <h2>关联文书</h2>
      <el-button :icon="Link" type="primary" plain size="small" @click="pick">关联文书</el-button>
    </div>
    <div v-loading="linked.loading" class="records">
      <el-button v-if="linked.error" link type="primary" @click="linked.load()">文书加载失败，点击重试</el-button>
      <p v-if="!linked.error && !linked.loading && !linked.rows.length" class="fzt-sub">从个人文书库中选择已保存的文书。</p>
      <div v-for="row in linked.rows" :key="row.id" class="record">
        <router-link :to="{ path: '/documents', query: { mode: 'records', recordId: String(row.id) } }">
          <strong>{{ row.docName || '历史文书' }}</strong>
          <small>#{{ row.id }} · {{ recordTime(row.linkedAt) }} 关联</small>
        </router-link>
        <el-button link :disabled="busy" @click="change(row, false)">移出</el-button>
      </div>
    </div>
    <el-pagination v-if="linked.total > linked.size" small :pager-count="5" layout="prev, pager, next" :page-size="linked.size"
      :total="linked.total" :current-page="linked.page" @current-change="linked.load" />
    <router-link class="draft" to="/lawyer/templates">起草新文书 ›</router-link>
    <el-dialog v-model="visible" title="从个人文书库关联" width="min(510px, 94vw)" :close-on-click-modal="false"
      :close-on-press-escape="!busy" :show-close="!busy" @closed="available.reset">
      <form class="search" @submit.prevent="search">
        <el-input v-model="keyword" placeholder="搜索已保存的文书" maxlength="100" clearable @clear="search" />
        <el-button native-type="submit">搜索</el-button>
      </form>
      <div class="choices" v-loading="available.loading">
        <el-button v-if="available.error" link type="primary" @click="available.load()">加载失败，点击重试</el-button>
        <el-empty v-else-if="!available.loading && !available.rows.length" :image-size="54" description="没有更多可关联的文书" />
        <div v-for="row in available.rows" :key="row.id" class="record">
          <div><strong>{{ row.docName || '历史文书' }}</strong><small>#{{ row.id }} · {{ recordTime(row.createTime) }}</small></div>
          <el-button :disabled="busy" type="primary" plain size="small" @click="change(row, true)">关联</el-button>
        </div>
      </div>
      <el-pagination v-if="available.total > available.size" small :pager-count="5" layout="prev, pager, next"
        :page-size="available.size" :total="available.total" :current-page="available.page" @current-change="available.load" />
      <template #footer><el-button :disabled="busy" @click="visible = false">完成</el-button></template>
    </el-dialog>
  </section>
</template>

<script setup>
import { onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { Link } from '@element-plus/icons-vue'
import { ElMessageBox, ElMessage } from 'element-plus'
import { matterApi } from '@/api'
import { usePagedQuery } from '@/composables/usePagedQuery'
import { recordTime } from '@/composables/useDocumentRecords'

const props = defineProps({ caseId: { type: Number, required: true } })
const emit = defineEmits(['changed'])
const keyword = ref(''), applied = ref(''), visible = ref(false), busy = ref(false)
const linked = reactive(usePagedQuery(params => matterApi.documents(props.caseId, params), 5))
const available = reactive(usePagedQuery(params => matterApi.documents(props.caseId,
  { ...params, linked: false, keyword: applied.value || undefined }), 6))
let active = true

function pick() { visible.value = true; keyword.value = ''; search() }
function search() { applied.value = keyword.value.trim(); available.load(1) }

async function change(row, add) {
  if (busy.value || !active) return
  busy.value = true
  try {
    if (add) await matterApi.link(props.caseId, row.id)
    else {
      await ElMessageBox.confirm('移出后，原文仍保存在个人文书库。确定移出这份文书？', '移出文书',
        { confirmButtonText: '移出', cancelButtonText: '取消' })
      if (!active) return
      await matterApi.unlink(props.caseId, row.id)
    }
    if (!active) return
    ElMessage.success(add ? '已关联文书' : '已移出文书')
  } catch (e) {
    if (!active || ![404, 409].includes(e?.response?.status)) return
  } finally { busy.value = false }
  emit('changed')
  linked.load(add ? 1 : linked.page)
  if (add) available.load()
}

onMounted(() => linked.load())
onBeforeUnmount(() => { active = false })
defineExpose({ load: linked.load })
</script>

<style scoped>
h2 { font-size: 17px; }
.records, .choices { min-height: 46px; }
.record, .search { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.record { padding: 12px 0; border-bottom: 1px solid var(--line); font-size: 14px; overflow-wrap: anywhere; }
.record > :first-child { min-width: 0; }
small { display: block; margin-top: 4px; color: var(--muted); font-size: 12px; }
.draft { display: inline-block; font-size: 14px; margin-top: 14px; }
a:hover { text-decoration: underline; }
.el-pagination { margin-top: 12px; }
</style>
