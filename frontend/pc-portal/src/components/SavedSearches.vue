<template>
  <section class="saved-searches" aria-label="常用检索">
    <div class="saved-header">
      <strong>常用检索</strong>
      <router-link v-if="account" to="/research">研究资料夹 ›</router-link>
      <span class="saved-hint">本机保存的条件按登录账号区分</span>
      <el-button v-if="account" size="small" :disabled="!canSave || prompting" @click="saveCurrent">保存已提交条件</el-button>
      <router-link v-else :to="{ path: '/login', query: { redirect: $route.fullPath } }">登录后保存常用检索</router-link>
    </div>
    <p v-if="storageError" class="saved-error" role="status">{{ storageError }}</p>
    <div v-if="account && items.length" class="saved-list">
      <div v-for="item in items" :key="item.id" class="saved-item">
        <el-button size="small" :title="item.name" @click="apply(item)">{{ item.name }}</el-button>
        <el-button size="small" text type="danger" :aria-label="'删除常用检索：' + item.name" @click="remove(item)">删除</el-button>
      </div>
    </div>
    <p v-else-if="account && !storageError" class="saved-hint">提交筛选条件后保存，下次点击名称即可重新检索。</p>
    <AccountSearches v-if="account" :key="userStore.token + ':' + account + ':' + kind"
      :kind="kind" :fields="fields" :filters="filters" :local-items="items" @apply="emit('apply', $event)" />
  </section>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useUserStore } from '@/store/user'
import AccountSearches from './AccountSearches.vue'
import { readSearchState } from '@/utils/searchQuery'
import { savedSearchKey, readSavedSearches, saveSearch, removeSavedSearch } from '@/utils/savedSearches'

const props = defineProps({
  kind: { type: String, required: true },
  filters: { type: Object, required: true },
  fields: { type: Object, required: true },
})
const emit = defineEmits(['apply'])
const userStore = useUserStore()
const account = computed(() => userStore.isLoggedIn && savedSearchKey(userStore.userInfo?.userId, props.kind)
  ? String(userStore.userInfo.userId) : '')
const items = ref([])
const storageError = ref('')
const prompting = ref(false)
const canSave = computed(() => Object.keys(readSearchState(props.filters, props.fields).filters).length > 0)

function failed() {
  storageError.value = '无法读写浏览器存储，请检查浏览器设置或可用空间后重试。'
}

function reload() {
  items.value = []
  storageError.value = ''
  if (!account.value) return
  try {
    items.value = readSavedSearches(localStorage, account.value, props.kind, props.fields)
  } catch { failed() }
}

watch(() => [account.value, props.kind], reload, { immediate: true })

async function saveCurrent() {
  if (!account.value || !canSave.value || prompting.value) return
  const owner = account.value, kind = props.kind
  const filters = readSearchState(props.filters, props.fields).filters
  prompting.value = true
  let name
  try {
    const result = await ElMessageBox.prompt('为这组已提交的筛选条件命名', '保存常用检索', {
      inputPlaceholder: '例如：北京劳动合同纠纷',
      inputValidator: value => (typeof value === 'string' && value.trim().length > 0 && value.trim().length <= 40) || '名称请填写 1～40 个字符',
      confirmButtonText: '保存', cancelButtonText: '取消',
    })
    name = result.value
  } catch {
    return
  } finally {
    prompting.value = false
  }
  // A prompt opened by a previous account must not save into the new one.
  if (owner !== account.value || kind !== props.kind) return
  try {
    const result = saveSearch(localStorage, owner, kind, props.fields, name, filters)
    items.value = result.items
    storageError.value = ''
    if (result.duplicate) ElMessage.info('这组条件已在常用检索中')
    else ElMessage.success('已保存到当前浏览器')
  } catch (error) {
    if (['QuotaExceededError', 'SecurityError'].includes(error.name)) {
      failed()
      ElMessage.error(storageError.value)
    } else {
      ElMessage.error(error.message || '保存失败，请检查浏览器存储')
    }
  }
}

function apply(item) {
  if (!account.value) return
  try {
    const current = readSavedSearches(localStorage, account.value, props.kind, props.fields)
    items.value = current
    const found = current.find(entry => entry.id === item.id)
    if (found) emit('apply', { ...found.filters })
  } catch { failed() }
}

function remove(item) {
  if (!account.value) return
  try {
    items.value = removeSavedSearch(localStorage, account.value, props.kind, props.fields, item.id)
    storageError.value = ''
  } catch { failed() }
}

function onStorage(event) {
  if (event.key === null || event.key === savedSearchKey(account.value, props.kind)) reload()
}
onMounted(() => window.addEventListener('storage', onStorage))
onBeforeUnmount(() => window.removeEventListener('storage', onStorage))
</script>

<style scoped>
.saved-searches { margin: 18px 0; padding: 14px 16px; border: 1px solid #e4e7ed; border-radius: 10px; background: #fff; }
.saved-header, .saved-list, .saved-item { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; }
.saved-header strong { color: #303133; }
.saved-header a { color: var(--green); font-size: 13px; }
.saved-hint { color: var(--muted); font-size: 12px; line-height: 1.6; }
.saved-list { margin-top: 12px; }
.saved-item { gap: 2px; max-width: 100%; }
.saved-item :deep(.el-button:first-child) { max-width: 260px; }
.saved-item :deep(.el-button:first-child span) { overflow: hidden; text-overflow: ellipsis; }
.saved-error { color: #b45309; font-size: 13px; }
</style>
