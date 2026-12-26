<template>
  <div class="detail">
    <div class="fzt-actions">
      <router-link :to="listPath">‹ 返回模板库</router-link>
      <router-link v-if="userStore.isLoggedIn" to="/documents?mode=records">我的文书</router-link>
    </div>
    <div v-if="loading" class="fzt-panel"><el-skeleton :rows="6" animated /></div>
    <el-empty v-else-if="!template" description="暂时无法查看该模板，请检查网络或选择其他模板">
      <el-button @click="load">重新加载</el-button>
    </el-empty>
    <template v-else>
      <div class="fzt-heading">
        <div>
          <h1>{{ template.name }}</h1>
          <p>{{ template.category || '法律文书' }} · {{ fields.length ? '共 ' + fields.length + ' 项可填写' : '无需填写额外信息' }}</p>
        </div>
        <router-link v-if="!userStore.isLoggedIn" class="login" :to="{ path: '/login', query: { redirect: route.fullPath } }">登录并继续填写文书</router-link>
      </div>
      <div class="workspace" :class="{ split: userStore.isLoggedIn && fields.length }">
        <el-form v-if="userStore.isLoggedIn && fields.length" class="fzt-panel" label-position="top" @submit.prevent="generate">
          <h2>填写文书信息</h2>
          <p class="fzt-sub">留空的项目会保留原有占位符。</p>
          <el-form-item v-for="field in fields" :key="field.key" :label="field.key">
            <el-input v-model="field.value" type="textarea" :autosize="{ minRows: 1, maxRows: 5 }"
              :placeholder="`请输入${field.key}`" :disabled="generating" />
          </el-form-item>
        </el-form>
        <section class="fzt-panel preview">
          <h2>正文预览</h2>
          <div class="paper">{{ preview }}</div>
          <template v-if="userStore.isLoggedIn">
            <p class="fzt-sub">生成后将自动保存到「我的文书」，可随时重新下载。</p>
            <el-button type="primary" size="large" :loading="generating" @click="generate">生成并下载 Word 文档</el-button>
          </template>
        </section>
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { documentApi } from '@/api'
import { useUserStore } from '@/store/user'
import { readSearchState, searchQuery } from '@/utils/searchQuery'
import { canSave, downloadWord } from './documents'

const route = useRoute()
const userStore = useUserStore()
const template = ref(null)
const fields = ref([])
const loading = ref(true)
const generating = ref(false)
const placeholder = /\$\{([^{}]+)\}|\{\{([^{}]+)\}\}/g
const listPath = computed(() => {
  const filters = { keyword: null, category: null }
  const state = readSearchState(route.query, filters)
  return {
    path: route.query.from === 'templates' ? '/templates' : '/documents',
    query: searchQuery(state.filters, state.page, filters),
  }
})
const values = computed(() => new Map(fields.value.filter(f => f.value.trim()).map(f => [f.key, f.value])))
const preview = computed(() => template.value?.content?.replace(placeholder, (match, a, b) => values.value.get(a ?? b) ?? match))
let sequence = 0

async function load() {
  const request = ++sequence
  loading.value = true
  template.value = null
  fields.value = []
  try {
    const result = await documentApi.getTemplate(route.params.id)
    if (request !== sequence) return
    const keys = new Set([...result.content.matchAll(placeholder)].map(m => m[1] ?? m[2]))
    fields.value = [...keys].map(key => ({ key, value: '' }))
    template.value = result
  } catch { /* 加载失败时展示重试入口。 */ }
  finally { if (request === sequence) loading.value = false }
}

watch(() => route.params.id, id => { if (id && route.name === 'DocumentDetail') load() }, { immediate: true })

async function generate() {
  if (generating.value || !template.value || !canSave(preview.value)) return
  generating.value = true
  try {
    const data = Object.fromEntries(values.value)
    const record = await documentApi.generate({ templateId: template.value.id, data })
    ElMessage.success('已保存到我的文书')
    await downloadWord(record.docName, record.data)
  } catch { /* 请求错误由统一拦截器提示。 */ }
  finally { generating.value = false }
}
</script>

<style scoped>
.detail { width: min(1100px, calc(100% - 36px)); margin: 25px auto; overflow-wrap: anywhere; }
.fzt-actions { justify-content: space-between; margin-bottom: 18px; font-size: 14px; }
.login { background: var(--green); color: white; padding: 9px 18px; border-radius: 8px; }
.workspace.split { display: grid; grid-template-columns: minmax(260px, 2fr) minmax(0, 3fr); gap: 20px; align-items: start; }
h2 { font-size: 17px; }
.fzt-sub { margin: 6px 0 15px; }
.paper { white-space: pre-wrap; font-family: var(--serif); line-height: 2; font-size: 16px; padding: 18px 0; margin: 14px 0; max-height: 53vh; overflow: auto; border-block: 1px solid var(--line); }
.preview { position: sticky; top: 94px; }
@media(max-width: 740px), (max-height: 650px) {
  .preview { position: static; }
}
@media(max-width: 740px) {
  .workspace.split { grid-template-columns: minmax(0, 1fr); }
}
</style>
