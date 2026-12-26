<template>
  <el-button size="small" plain type="primary" @click="open">套用清单</el-button>
  <el-dialog v-model="visible" title="套用办案清单" width="min(610px, 95vw)" append-to-body
    :close-on-click-modal="false" :show-close="!busy" :close-on-press-escape="!busy">
    <p class="case">{{ name }} · #{{ caseId }}</p>
    <el-radio-group v-model="selected" :disabled="busy" aria-label="清单类型">
      <el-radio-button v-for="(group, key) in groups" :key="key" :value="key">{{ group.label }}</el-radio-button>
    </el-radio-group>
    <p class="fzt-sub">只添加当前清单勾选的事项。日期选填，请按实际安排填写。</p>
    <div class="entries">
      <div v-for="(row, i) in rows" :key="selected + i" class="entry">
        <el-checkbox v-model="row.checked" :disabled="busy" :aria-label="'选择事项 ' + (i + 1)" />
        <el-input v-model="row.title" :aria-label="'事项名称 ' + (i + 1)" :disabled="!row.checked || busy" maxlength="200" />
        <el-date-picker v-model="row.dueDate" type="date" :aria-label="'到期日 ' + (i + 1)"
          :disabled="!row.checked || busy" placeholder="到期日" value-format="YYYY-MM-DD" />
      </div>
    </div>
    <el-button type="primary" link :disabled="busy || rows.length >= 20" @click="rows.push(make(''))">＋ 自定义事项</el-button>
    <p class="fzt-sub">同案中已有的同名待办会自动跳过，原到期日保持不变。</p>
    <template #footer>
      <el-button :disabled="busy" @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="busy" :disabled="!ready" @click="save">添加 {{ checked.length }} 项待办</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { consultationApi } from '@/api'

const props = defineProps({ caseId: { type: Number, required: true }, name: String })
const emit = defineEmits(['applied'])
const groups = {
  start: { label: '接案准备', titles: ['确认委托范围和联系人', '核对当事人信息及授权材料', '梳理事实时间线', '列出待补材料并与客户确认'] },
  review: { label: '庭前准备', titles: ['核对通知及时间安排', '复查证据原件和目录', '整理争议焦点及关联法条', '与委托人核对出庭安排'] },
  close: { label: '结案交接', titles: ['向委托人说明办理结果', '核对材料归还及签收记录', '整理结案文书与沟通纪要', '确认尚需跟进的事项'] },
}
const selected = ref('start'), visible = ref(false), busy = ref(false), lists = ref({})
const rows = computed(() => lists.value[selected.value] || [])
const checked = computed(() => rows.value.filter(row => row.checked))
const ready = computed(() => checked.value.length > 0 && checked.value.every(row => row.title.trim()))
let active = true

function make(title) { return { checked: true, title, dueDate: null } }
function open() {
  selected.value = 'start'
  lists.value = Object.fromEntries(Object.entries(groups).map(([key, group]) => [key, group.titles.map(make)]))
  visible.value = true
}

async function save() {
  if (busy.value || !ready.value || !active) return
  busy.value = true
  try {
    const result = await consultationApi.applyChecklist(props.caseId,
      checked.value.map(row => ({ title: row.title.trim(), dueDate: row.dueDate || null })))
    if (!active) return
    visible.value = false
    ElMessage.success('已添加 ' + result.created + ' 项待办' + (result.skipped ? '，跳过 ' + result.skipped + ' 项同名待办' : ''))
    emit('applied')
  } catch { /* Keep the titles and dates available after a failed import. */ }
  finally { busy.value = false }
}
onBeforeUnmount(() => { active = false })
</script>

<style scoped>
.case { color: var(--deep); font-size: 15px; font-weight: 600; margin-bottom: 12px; overflow-wrap: anywhere; }
.fzt-sub { margin-top: 10px; }
.entries { overflow: auto; max-height: 45vh; margin: 8px 0; padding: 1px; }
.entry { display: grid; grid-template-columns: 20px minmax(0, 1fr) 156px; align-items: center; gap: 8px; padding: 8px 0; }
.entry :deep(.el-date-editor) { width: 100%; min-width: 0; }
@media (max-width: 560px) {
  .entry { grid-template-columns: 18px minmax(0, 1fr); gap: 6px; }
  .entry :deep(.el-date-editor) { grid-column: 2; }
  :deep(.el-radio-button__inner) { padding: 8px; }
}
</style>
