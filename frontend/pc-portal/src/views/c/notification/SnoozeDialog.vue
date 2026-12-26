<template>
  <el-dialog v-model="visible" title="延后提醒" width="450px" :close-on-click-modal="false" :show-close="!saving"
    :close-on-press-escape="!saving" destroy-on-close>
    <template v-if="item">
      <h3>{{ item.title }}</h3>
      <p>事项日期 {{ item.itemDate }}，延后提醒不会改变原日期。</p>
      <div class="options">
        <button v-for="[value, caption] in options" :key="value" :aria-pressed="date === value"
          :disabled="saving" @click="date = value">{{ caption }}</button>
      </div>
      <label for="reminder-date">再次提醒日期</label>
      <input id="reminder-date" type="date" v-model="date" :min="tomorrow" :max="item.itemDate" :disabled="saving" />
      <p v-if="!valid" role="alert">请选择明天至事项当天的日期。</p>
      <p v-else class="hint">提醒暂存到“已延后”。从 {{ date }} 起，打开消息中心就能再次看到它。</p>
    </template>
    <template #footer>
      <el-button @click="visible = false" :disabled="saving">取消</el-button>
      <el-button type="primary" :loading="saving" :disabled="!valid" @click="save">确认延后</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, ref } from 'vue'
import { afterDays, laterOptions } from '@/utils/inbox'

const props = defineProps({ today: String, saving: Boolean })
const emit = defineEmits(['change'])
const visible = ref(false), item = ref(null), date = ref('')
const tomorrow = computed(() => afterDays(props.today, 1))
const options = computed(() => laterOptions(props.today, item.value?.itemDate))
const valid = computed(() => !!item.value && date.value >= tomorrow.value && date.value <= item.value.itemDate)

function open(row) {
  item.value = row
  date.value = tomorrow.value
  visible.value = true
}
function save() {
  if (!valid.value || props.saving) return
  emit('change', item.value, date.value)
}
defineExpose({ open, close: () => { visible.value = false } })
</script>

<style scoped>
h3 { color: var(--ink); font-size: 16px; }
p { font-size: 14px; line-height: 1.7; margin: 8px 0; }
.options { display: flex; flex-wrap: wrap; gap: 7px; margin: 16px 0; }
input, button { border: 1px solid #d6e3df; color: var(--ink); background: white; border-radius: 7px; padding: 6px 11px; }
.options [aria-pressed=true] { background: #e9f5f0; border-color: var(--green); color: var(--green); }
input { width: 100%; display: block; font-size: 16px; margin: 6px 0 10px; min-height: 41px; }
.hint { color: var(--muted); }
[role=alert] { color: #ac321d; }
</style>
