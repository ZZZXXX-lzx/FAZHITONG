<template>
  <el-dialog v-model="visible" :title="existing ? '编辑研究资料' : '保存到研究资料夹'" width="min(550px, 94vw)"
    append-to-body :show-close="!busy" :close-on-click-modal="false" :close-on-press-escape="!busy" @closed="reset">
    <el-skeleton v-if="loading" animated :rows="4" />
    <el-result v-else-if="error" title="无法加载资料夹" sub-title="请关闭后重新打开。" />
    <template v-else>
      <p class="title">{{ source.title }}</p>
      <el-form :disabled="busy" label-position="top" @submit.prevent="save">
        <el-form-item label="资料分组">
          <el-input v-model="folder" maxlength="48" placeholder="输入新分组，留空归入未分组" clearable />
          <div class="folders" v-if="options.length" aria-label="选用现有分组">
            <button type="button" v-for="option in options" :key="option.name" :disabled="busy"
              :aria-pressed="option.name === folder" @click="folder = option.name">{{ option.name }}</button>
          </div>
        </el-form-item>
        <el-form-item label="我的批注">
          <el-input type="textarea" v-model="note" :rows="5" maxlength="4000" show-word-limit
            placeholder="记录引用目的、争议要点或需要核对的问题" />
        </el-form-item>
      </el-form>
      <el-alert v-if="conflict" type="warning" :closable="false" title="资料已变化。输入已保留，请复制需要的内容，关闭后重新打开。" />
      <p v-else class="fzt-sub">{{ existing ? '更新会同步到当前账号关联的案件。' : '保存到当前账号，可在其他设备登录后查看。' }}只记录资料来源和批注。</p>
    </template>
    <template #footer>
      <el-button :disabled="busy" @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="busy" :disabled="error || loading || conflict" @click="save">
        {{ existing ? '更新批注' : '保存资料' }}
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useUserStore } from '@/store/user'
import { researchApi } from '@/api'

const emit = defineEmits(['changed'])
const user = useUserStore(), router = useRouter(), route = useRoute()
const visible = ref(false), error = ref(false), loading = ref(false), busy = ref(false), conflict = ref(false)
const source = ref({}), existing = ref(null), note = ref(''), folder = ref(''), options = ref([])
let epoch = 0

function reset() {
  epoch++
  visible.value = error.value = loading.value = busy.value = conflict.value = false
  source.value = {}
  existing.value = null
  folder.value = note.value = ''
  options.value = []
}

async function open(kind, targetId, title, row) {
  if (!user.isLoggedIn) return router.push({ path: '/login', query: { redirect: route.fullPath } })
  reset()
  const request = epoch
  source.value = { kind, targetId, title }
  loading.value = visible.value = true
  try {
    const [entry, groups] = await Promise.all([row || researchApi.find({ kind, targetId }), researchApi.folders()])
    if (epoch !== request) return
    existing.value = entry
    folder.value = entry?.folder || ''
    note.value = entry?.note || ''
    options.value = groups.filter(group => group.name)
  } catch { if (epoch === request) error.value = true }
  finally { if (epoch === request) loading.value = false }
}

async function save() {
  if (busy.value || conflict.value || loading.value || error.value || !visible.value) return
  const request = epoch
  const body = { folder: folder.value.trim(), note: note.value.trim() }
  const { kind, targetId } = source.value
  busy.value = true
  try {
    if (existing.value) await researchApi.edit(existing.value, body)
    else await researchApi.save({ kind, targetId }, body)
    if (epoch !== request) return
    visible.value = false
    ElMessage.success(existing.value ? '研究批注已更新' : '已保存到研究资料夹')
    emit('changed')
  } catch (e) {
    if (epoch === request && e.response?.status === 409) { conflict.value = true; emit('changed') }
  } finally { if (epoch === request) busy.value = false }
}
watch(() => user.token, reset, { flush: 'sync' })
onBeforeUnmount(reset)
defineExpose({ open })
</script>

<style scoped>
.title { color: var(--deep); font-weight: 600; margin: 0 0 14px; overflow-wrap: anywhere; }
.folders { display: flex; gap: 6px; margin-top: 8px; flex-wrap: wrap; max-height: 90px; overflow-y: auto; }
.folders button { border-radius: 5px; font-size: 13px; padding: 3px 9px; line-height: 1.5; background: var(--paper); color: var(--green); border: 1px solid var(--line); overflow-wrap: anywhere; }
.folders button[aria-pressed=true] { border-color: var(--green); background: #e6f5ef; }
</style>
