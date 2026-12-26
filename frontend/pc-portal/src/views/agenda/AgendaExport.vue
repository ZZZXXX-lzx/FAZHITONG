<template>
  <el-dialog v-model="visible" width="min(458px, 94vw)" title="导出日历" :show-close="!busy"
    :close-on-press-escape="!busy" :close-on-click-modal="false">
    <p class="scope">{{ scope }}</p>
    <p class="desc">当前筛选共 {{ total }} 项，下载时会重新查询全部匹配项，最多导出 1,000 项。</p>
    <el-alert v-if="tooMany" type="warning" :closable="false" title="超出导出上限，请按日期、来源或关键词缩小范围。" />
    <el-checkbox v-model="includeTitles" :disabled="busy || tooMany">在日历文件中包含事项名称</el-checkbox>
    <p class="privacy" :class="{ warn: includeTitles }">
      {{ includeTitles ? '名称可能含案名、客户或合同信息。请确认导入目标和日历的可见范围。' :
        '默认只导出日期和时间，名称统一显示为“法务日程”。' }}不会导出地点、备注和单独的关联信息。
    </p>
    <p class="desc">文件为一次性快照。导入其他日历后，后续调整不会自动同步。</p>
    <template #footer>
      <el-button :disabled="busy" @click="visible = false">取消</el-button>
      <el-button type="primary" :disabled="tooMany" :loading="busy" @click="download">下载 .ics</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, ref, onBeforeUnmount } from 'vue'
import { agendaApi } from '@/api'
import { downloadBlob } from '@/utils/docx'

const visible = ref(false), busy = ref(false), includeTitles = ref(false)
const scope = ref(''), total = ref(0)
const tooMany = computed(() => total.value > 1000)
let snapshot, active = true

function open(filters, label, count) {
  snapshot = { ...filters }
  scope.value = label
  total.value = count
  includeTitles.value = false
  visible.value = true
}

async function download() {
  if (busy.value || !active || tooMany.value) return
  busy.value = true
  try {
    const data = await agendaApi.export(snapshot, includeTitles.value)
    if (!active) return
    downloadBlob(new Blob([data.calendar], { type: 'text/calendar;charset=utf-8' }), '法智通日程.ics')
    visible.value = false
  } catch { /* Keep the selected options available for a retry. */ }
  finally { busy.value = false }
}
onBeforeUnmount(() => { active = false })
defineExpose({ open })
</script>

<style scoped>
.scope { color: var(--ink); font-size: 16px; font-weight: 600; overflow-wrap: anywhere; }
.desc, .privacy { line-height: 1.7; }
.desc { color: var(--muted); margin: 8px 0; }
.privacy { padding: 10px 14px; border-radius: 8px; background: #eff6f2; color: var(--deep); }
.warn { color: #8a471e; background: #fff5e5; }
</style>
