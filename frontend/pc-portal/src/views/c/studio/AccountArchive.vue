<template>
  <section>
    <h2>个人档案同步</h2>
    <p>
      使用上方档案口令在本机加密。只上传密文，其他团队成员无法读取。换设备后用同一账号和口令恢复，修改后请主动更新。每个账号可保存
      20 份，每份最多 8 MiB。
    </p>
    <p v-if="!online" role="status">当前离线，请先保存本机副本。联网后会重新检查账号版本。</p>
    <p v-if="linked">
      本页关联档案 #{{ linked.id }} · 版本 {{ linked.revision }}。更新时须使用原口令，服务器只保留最新版。
    </p>
    <div class="row">
      <button class="primary" v-if="linked" @click="upload(linked)" :disabled="busy">更新关联档案</button>
      <button @click="upload()" :disabled="busy">另存到账号</button>
      <button @click="list(true)" :disabled="busy">刷新档案列表</button>
    </div>
    <p role="status">{{ cancelled }}{{ message }}</p>
    <p v-if="!busy && !message && !items.length">账号中暂无个人档案。</p>
    <article v-for="item in items" :key="item.id">
      <b>档案 #{{ item.id }} · 版本 {{ item.revision }}</b
      >　<small>{{ item.updatedAt }} · {{ Math.ceil(item.size / 1024) }} KiB</small>
      <mark v-if="item.id === linked?.id && linked.revision !== item.revision">其他设备已有更新</mark>
      <p v-if="item.id === linked?.id && linked.revision !== item.revision">若要保留两份，请先另存到账号，再恢复其他设备的版本。</p>
      <div class="row">
        <button :disabled="busy" @click="retrieve(item, false)">恢复到本页</button>
        <button :disabled="busy" @click="retrieve(item, true)">下载密文</button>
        <button :disabled="busy" @click="remove(item)">删除账号副本</button>
      </div>
    </article>
  </section>
</template>
<script setup>
import { onMounted, onBeforeUnmount, ref, computed, watch } from 'vue'
import { useUserStore } from '@/store/user'
import request from '@/api/request'
import { seal, unseal } from './vault'
import { messageOf } from './board'
const props = defineProps({ s: Object, password: String, linked: Object, saving: Boolean, active: Boolean })
const emit = defineEmits(['saving', 'saved', 'restore', 'removed'])
const items = ref([]),
  cancelled = ref(''),
  message = ref(''),
  loading = ref(false)
const busy = computed(() => loading.value || props.saving || !online.value)
const base = '/user/studio-archives'
const user = useUserStore()
const session = user.token
let disposed = false,
  pendingRestore = null
onBeforeUnmount(() => {
  disposed = true
  pendingRestore?.abort()
})
function sameSession() {
  return !disposed && session === user.token && session === localStorage.getItem('token')
}
const online = ref(navigator.onLine)
function checkRemote() {
  online.value = navigator.onLine
  if (online.value && !document.hidden && props.active && !busy.value) list()
}
let timer, retry
onMounted(() => {
  window.addEventListener('online',checkRemote)
  window.addEventListener('offline',checkRemote)
  document.addEventListener('visibilitychange',checkRemote)
  timer = setInterval(() => {
    if (props.linked) checkRemote()
  }, 30000)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  clearTimeout(retry)
  window.removeEventListener('online',checkRemote)
  window.removeEventListener('offline',checkRemote)
  document.removeEventListener('visibilitychange',checkRemote)
})
async function list(manual = false, retried = false) {
  clearTimeout(retry)
  if (!online.value) return
  if (manual) cancelled.value = ''
  loading.value = true
  message.value = ''
  try {
    items.value = await request.get(base, { quiet: true })
  } catch (e) {
    message.value = messageOf(e, '无法读取档案列表，请重试')
    // The online event may precede a usable network path. Only retry this GET.
    if (!retried && !disposed && !e.response) {
      retry = setTimeout(() => {
        if (sameSession() && props.active && !busy.value) list(false, true)
      }, 1200)
    }
  } finally {
    loading.value = false
  }
}
async function fetchFile(item, signal) {
  const data = await request.get(base + '/' + item.id, { quiet: true, signal })
  if (data.revision !== item.revision) throw Error('档案已变化，请先加密下载本页内容，再刷新列表核对。')
  const raw = atob(data.payload)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return new Blob([bytes])
}
async function upload(existing) {
  cancelled.value = ''
  message.value = ''
  const pass = props.password
  if (pass.length < 10) {
    message.value = '请在上方输入至少 10 位档案口令'
    return
  }
  if (
    !confirm(
      existing
        ? '确认替换关联档案 #' + existing.id + '？如需保留原版，请先下载密文。'
        : '确认使用当前口令加密并上传本页工作档案？请妥善保管口令。',
    )
  )
    return
  emit('saving', true)
  try {
    const snapshot = JSON.stringify(props.s)
    if (existing) await unseal(await fetchFile(existing), pass)
    const payload = await seal(JSON.parse(snapshot), pass)
    if (!sameSession()) return
    if (payload.size > 8 * 1024 * 1024) throw Error('加密档案超过 8 MiB，请改用本地加密下载。')
    const config = { headers: { 'Content-Type': 'application/octet-stream' }, quiet: true }
    let current
    if (existing) {
      await request.put(base + '/' + existing.id, payload, {
        ...config,
        params: { revision: existing.revision },
      })
      current = { id: existing.id, revision: existing.revision + 1 }
    } else {
      current = { id: await request.post(base, payload, config), revision: 1 }
    }
    emit('saved', current, snapshot)
    await list()
    message.value = '已同步到个人档案 #' + current.id + '，版本 ' + current.revision + '。' + message.value
  } catch (e) {
    message.value = messageOf(e, '同步结果未知，请先刷新核对')
  } finally {
    emit('saving', false)
  }
}
async function retrieve(item, download) {
  cancelled.value = ''
  message.value = ''
  if (!download && !props.password) {
    message.value = '请先在上方输入档案口令'
    return
  }
  const controller = download ? null : new AbortController()
  pendingRestore = controller
  loading.value = true
  try {
    const file = await fetchFile(item, controller?.signal)
    if (!sameSession() || controller?.signal.aborted) return
    if (download) {
      const { save } = await import('./files')
      save(file, '法智通档案-' + item.id + '-v' + item.revision + '.fzt')
      message.value = '已请求下载，请确认文件已保存。'
    } else emit('restore', file, { id: item.id, revision: item.revision })
  } catch (e) {
    if (!controller?.signal.aborted) message.value = messageOf(e, '档案读取失败，请刷新重试')
  } finally {
    if (pendingRestore === controller) pendingRestore = null
    loading.value = false
  }
}
async function remove(item) {
  if (!confirm('删除账号中档案 #' + item.id + ' 的密文？不能撤销，请确认已备份。')) return
  cancelled.value = ''
  loading.value = true
  try {
    await request.delete(base + '/' + item.id, { params: { revision: item.revision }, quiet: true })
    emit('removed', item.id)
    await list()
    message.value = '已删除账号副本。' + message.value
  } catch (e) {
    message.value = messageOf(e, '删除结果未知，请刷新列表核对')
  } finally {
    loading.value = false
  }
}
watch(
  () => props.active,
  (active) => {
    if (!active && pendingRestore) {
      pendingRestore.abort()
      cancelled.value = '已切换工具，本次恢复已取消。请核对本页内容后重试。'
    } else if (active && !busy.value) list()
  },
  { immediate: true },
)
</script>
