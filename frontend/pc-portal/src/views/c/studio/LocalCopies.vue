<template>
  <section aria-label="本机离线副本">
    <h2>本机离线副本</h2>
    <p>使用上方档案口令加密，最多保留 10 份。{{ owner === 'guest' ? '本浏览器的访客共用列表。' : '列表按账号区分。' }}清除应用或浏览器数据会删除副本，请另存重要档案。</p>
    <div class="row">
      <button class="primary" :disabled="saving || !ready" @click="save">保存离线副本</button>
      <button :disabled="saving || !ready" @click="refresh">刷新本机列表</button>
    </div>
    <p role="status">{{ message }}</p>
    <article v-for="item in copies" :key="item.id">
      <b>本机 #{{ item.id }}</b>　<small>{{ new Date(item.time).toLocaleString('zh-CN') }} · {{ Math.ceil(item.size / 1024) }} KiB</small>
      <div class="row">
        <button :disabled="saving" @click="open(item)">恢复离线副本</button>
        <button :disabled="saving" @click="remove(item)">删除本机副本</button>
      </div>
    </article>
  </section>
</template>
<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { useUserStore } from '@/store/user'
import { copyStore } from './localCopies'
import { seal } from './vault'
const props = defineProps({s:Object, password:String, linked:Object, saving:Boolean})
const emit = defineEmits(['saving','restore','saved'])
const user = useUserStore()
const session = user.token
const owner = session ? user.userInfo.userId : 'guest'
const ready = ref(false), copies = ref([]), message = ref('')
let store, disposed = false
const current = () => !disposed && session === user.token && (localStorage.getItem('token') || '') === session
async function refresh() {
  ready.value = false
  try {
    if (!owner) throw Error()
    store ||= await copyStore(owner)
    if (!current()) return store.close()
    copies.value = await store.list()
    ready.value = true
    message.value = copies.value.length ? '' : '本机暂无副本'
  } catch { message.value = '本机存储不可用，请检查浏览器权限或改用加密下载。' }
}
onMounted(refresh)
onBeforeUnmount(() => { disposed = true; store?.close() })
async function save() {
  emit('saving',true)
  try {
    const snapshot = JSON.stringify(props.s)
    const file = await seal({work:props.s, linked:props.linked}, props.password)
    const bytes = await file.arrayBuffer()
    if (!current()) return
    const id = await store.add(bytes)
    if (!current()) return
    emit('saved', snapshot)
    await refresh()
    if (ready.value) message.value = '已保存本机副本 #' + id + '，未上传。'
  } catch (e) {
    message.value = e instanceof DOMException ? '保存失败，请检查本机剩余空间。' : e.message
  } finally { emit('saving',false) }
}
async function open(item) {
  try {
    const file = await store.read(item.id)
    if (current() && !props.saving) emit('restore',file,null,true)
  } catch { message.value = '无法读取，请刷新本机列表。' }
}
async function remove(item) {
  if (!confirm('永久删除本机副本 #' + item.id + '？此操作不会删除账号档案。')) return
  try {
    await store.read(item.id,true)
    await refresh()
    if (ready.value) message.value = '已删除本机副本 #' + item.id
  } catch { message.value = '删除失败，请刷新本机列表。' }
}
</script>
