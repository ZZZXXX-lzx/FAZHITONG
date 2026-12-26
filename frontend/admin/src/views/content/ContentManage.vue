<template>
  <div>
    <div class="fzt-heading">
      <div><h1>内容管理</h1><p>维护文书模板，查阅裁判案例和咨询记录。</p></div>
      <el-button v-if="activeTab === 'templates'" type="primary" :icon="Plus" :disabled="saving" @click="edit()">新增模板</el-button>
    </div>
    <section class="fzt-panel">
      <el-tabs v-model="activeTab">
        <el-tab-pane label="文书模板" name="templates">
          <form class="fzt-actions" @submit.prevent="search">
            <el-input v-model.trim="keyword" placeholder="搜索模板名称" aria-label="搜索模板名称" maxlength="128"
              :prefix-icon="Search" clearable @clear="search" />
            <el-select v-model="category" clearable placeholder="全部分类" aria-label="筛选模板分类" @change="search">
              <el-option v-for="item in categories" :key="item.code" :label="item.name" :value="item.code" />
            </el-select>
            <el-button type="primary" native-type="submit">查询</el-button>
            <el-button @click="reset">重置</el-button>
          </form>
          <el-alert v-if="failed" type="error" :closable="false">
            模板加载失败 <el-button link type="primary" @click="load()">重试</el-button>
          </el-alert>
          <el-table :data="rows" row-key="id" v-loading="loading" empty-text="暂无符合条件的模板">
            <el-table-column prop="name" label="模板名称" min-width="200" />
            <el-table-column label="分类" min-width="124">
              <template #default="{ row }">{{ row.category || row.type }}</template>
            </el-table-column>
            <el-table-column label="状态" width="90">
              <template #default="{ row }">
                <el-tag :type="row.status === 1 ? 'success' : 'info'">{{ row.status === 1 ? '已上架' : '已下架' }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="166">
              <template #default="{ row }">
                <el-button link type="primary" @click="preview(row)">查看</el-button>
                <el-button link type="primary" :disabled="saving" @click="edit(row)">编辑</el-button>
                <el-button link :type="row.status === 1 ? 'warning' : 'primary'" :disabled="saving" @click="toggle(row)">
                  {{ row.status === 1 ? '下架' : '上架' }}
                </el-button>
              </template>
            </el-table-column>
          </el-table>
          <el-pagination v-if="total" :current-page="page" :page-size="size" :total="total" :pager-count="5"
            layout="total, prev, pager, next" @current-change="load" />
        </el-tab-pane>
        <el-tab-pane label="案例数据" name="cases" lazy><CaseBrowser /></el-tab-pane>
        <el-tab-pane label="咨询管理" name="consultations" lazy><ConsultationList /></el-tab-pane>
      </el-tabs>
    </section>

    <el-dialog v-model="previewOpen" title="模板详情" width="680px">
      <template v-if="selected">
        <h3>{{ selected.name }}</h3>
        <p class="fzt-sub">{{ selected.category || selected.type }} · {{ selected.status === 1 ? '已上架' : '已下架' }}</p>
        <div class="content">{{ selected.content }}</div>
      </template>
    </el-dialog>

    <el-dialog v-model="editorOpen" :title="form.id ? '编辑模板' : '新增模板'" width="700px" top="6vh"
      :close-on-click-modal="false" :close-on-press-escape="!saving" :show-close="!saving" destroy-on-close>
      <el-form label-position="top" :disabled="saving" @submit.prevent="save">
        <div class="fields">
          <el-form-item label="模板名称" required>
            <el-input v-model="form.name" maxlength="128" show-word-limit placeholder="填写模板名称" />
          </el-form-item>
          <el-form-item label="模板分类" required>
            <el-select v-model="form.type" placeholder="选择分类" :loading="categoryLoading">
              <el-option v-for="item in editorCategories" :key="item.code" :label="item.name" :value="item.code" />
            </el-select>
            <el-button v-if="!categories.length && !categoryLoading" link type="primary" @click="loadCategories">重新加载分类</el-button>
          </el-form-item>
        </div>
        <el-form-item label="模板内容" required :error="bytes > maxBytes ? '模板内容超过字节上限，请删减后再保存' : ''">
          <el-input v-model="form.content" type="textarea" :rows="10" placeholder="填写文书正文和需要用户补充的字段" />
          <div class="hint fzt-sub">
            <span v-pre>用 ${姓名} 或 {{姓名}} 标记填写项。</span>
            <span>{{ bytes }} / {{ maxBytes }} 字节</span>
          </div>
        </el-form-item>
        <el-form-item label="状态">
          <el-radio-group v-model="form.status" aria-label="模板状态">
            <el-radio :value="0">下架</el-radio>
            <el-radio :value="1">上架</el-radio>
          </el-radio-group>
          <p class="fzt-sub">{{ form.status === 1 ? '保存后，用户即可使用本版模板。' : '仅管理员可查看和编辑。' }}</p>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="saving" @click="editorOpen = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存模板</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, ref, onMounted } from 'vue'
import { Plus, Search } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { documentApi } from '@/api'
import { usePagedList } from '@/utils/usePagedList'
import CaseBrowser from './CaseBrowser.vue'
import ConsultationList from './ConsultationList.vue'

const activeTab = ref('templates')
const keyword = ref('')
const category = ref('')
const { rows, page, total, size, failed, loading, load, search } = usePagedList(documentApi.templates, () => ({
  keyword: keyword.value || undefined,
  category: category.value || undefined,
}))
const categories = ref([])
const categoryLoading = ref(false)
const selected = ref(null)
const previewOpen = ref(false)
const editorOpen = ref(false)
const saving = ref(false)
const form = ref({})
const maxBytes = 65535
const bytes = computed(() => new TextEncoder().encode(form.value.content || '').length)
// 老模板可能使用已移除的分类。允许保留原分类，避免编辑正文时更改归属。
const editorCategories = computed(() => {
  const row = selected.value
  if (!row?.type || categories.value.some(item => item.code === row.type)) return categories.value
  return [...categories.value, { code: row.type, name: row.category || row.type }]
})

async function loadCategories() {
  categoryLoading.value = true
  try {
    categories.value = await documentApi.categories()
  } catch { categories.value = [] }
  finally { categoryLoading.value = false }
}
onMounted(loadCategories)

function reset() {
  keyword.value = category.value = ''
  search()
}

// 管理列表包含下架模板的完整正文。公开详情接口只提供已上架的模板。
function preview(row) {
  selected.value = row
  previewOpen.value = true
}

function edit(row) {
  selected.value = row
  form.value = { id: row?.id, name: row?.name || '', content: row?.content || '',
    type: row?.type || category.value || '', status: row?.status === 1 ? 1 : 0 }
  editorOpen.value = true
}

async function save() {
  if (saving.value) return
  const { id, type, content, status } = form.value
  const name = form.value.name.trim()
  const item = editorCategories.value.find(option => option.code === type)
  if (!name || name.length > 128) return ElMessage.warning('请填写不超过 128 个字符的模板名称')
  if (!item?.code || type.length > 64 || !item.name || item.name.length > 64) return ElMessage.warning('请选择有效的模板分类')
  if (!content.trim()) return ElMessage.warning('请填写模板内容')
  if (bytes.value > maxBytes) return
  const data = { name, type, category: item.name, content, status }
  saving.value = true
  try {
    if (id) await documentApi.updateTemplate(id, data)
    else await documentApi.createTemplate(data)
    editorOpen.value = false
    ElMessage.success(status === 1 ? '模板已保存并上架' : '模板已保存，当前为下架状态')
    if (!id || name !== selected.value.name || type !== selected.value.type) {
      keyword.value = name
      category.value = type
      await search()
    } else await load()
  } catch { /* 请求拦截器显示错误，保留编辑内容以便重试。 */ }
  finally { saving.value = false }
}

async function toggle(row) {
  if (saving.value) return
  const status = row.status === 1 ? 0 : 1
  const action = status === 1 ? '上架' : '下架'
  saving.value = true
  try {
    await ElMessageBox.confirm('确定' + action + '《' + row.name + '》？', action + '模板', {
      confirmButtonText: '确认' + action, cancelButtonText: '取消', type: 'warning',
    })
    await documentApi.toggleStatus(row.id, status)
    ElMessage.success('模板已' + action)
    await load()
  } catch { /* 取消或请求失败时保持原状态。 */ }
  finally { saving.value = false }
}
</script>

<style scoped>
.fzt-actions { margin-bottom: 18px; }
.fzt-actions .el-input { width: 260px; }
.fzt-actions .el-select { width: 166px; }
.fields { display: grid; grid-template-columns: 2fr 1fr; gap: 0 15px; }
.hint { display: flex; gap: 0 10px; align-items: center; justify-content: space-between; flex-wrap: wrap; width: 100%; line-height: 1.6; margin-top: 6px; }
.el-radio-group { margin-right: 18px; }
.content { white-space: pre-wrap; background: var(--paper); border-radius: 8px; padding: 16px; margin-top: 16px; max-height: 52vh; overflow-y: auto; line-height: 1.8; }
@media (max-width: 560px) {
  .fields { grid-template-columns: minmax(0, 1fr); }
  .fzt-actions .el-input { width: 100%; }
  .fzt-actions .el-select { flex: 1 1 105px; }
  .el-tabs :deep(.el-tabs__item) { padding-inline: 11px; }
}
</style>
