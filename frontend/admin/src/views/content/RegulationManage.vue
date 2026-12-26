<template>
  <div>
    <div class="fzt-heading">
      <div>
        <h2>法规管理</h2>
        <p>按当前检索范围检查缺少的字段。已录入的来源和效力状态仍需人工核对。</p>
      </div>
      <div class="fzt-actions">
        <el-button @click="openImportDialog">批量导入</el-button>
        <el-button type="primary" @click="openRegDialog(null)">新增法规</el-button>
      </div>
    </div>
    <LibraryUpdates @updated="fetchList" />
    <div class="quality" aria-label="法规录入情况">
      <button v-for="[code, label, key] in issues" :key="code" type="button" :aria-pressed="issue === code"
        @click="selectIssue(code)">
        <span>{{ label }}</span><strong>{{ counts?.[key] ?? '—' }}</strong>
      </button>
    </div>
    <el-card shadow="never">
      <form class="filters fzt-actions" @submit.prevent="searchNow">
        <el-input v-model="keyword" placeholder="搜索标题/关键词/条文内容" clearable maxlength="200" @input="queueSearch" />
        <el-select v-model="filterType" placeholder="法规类型" clearable @change="searchNow">
          <el-option v-for="t in lawTypes" :key="t" :label="t" :value="t" />
        </el-select>
        <el-button native-type="submit" type="primary">查询</el-button>
        <el-button @click="resetFilters">重置</el-button>
        <span v-if="!loading && !failed" class="fzt-sub">共 {{ total }} 部</span>
      </form>
      <el-alert v-if="failed" type="error" title="法规列表读取失败" :closable="false">
        <el-button link type="primary" @click="fetchList">重新加载</el-button>
      </el-alert>

      <el-table :data="list" stripe v-loading="loading" :empty-text="failed ? '暂时无法显示法规' : '暂无匹配法规'">
        <el-table-column label="法规名称与制定机关" min-width="235">
          <template #default="{ row }">
            <strong>{{ row.title }}</strong>
            <p class="fzt-sub">{{ row.issuingAuthority?.trim() || '制定机关未填' }}</p>
          </template>
        </el-table-column>
        <el-table-column label="法规类型" width="112">
          <template #default="{ row }">
            <el-tag size="small" :type="typeTag(row.lawType)">{{ row.lawType || '类型未标注' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="发布日期" width="118">
          <template #default="{ row }">{{ row.publishDate || '—' }}</template>
        </el-table-column>
        <el-table-column label="原文链接" min-width="132">
          <template #default="{ row }">
            <a v-if="row.link" :href="row.link.href" :title="row.link.href" class="source-link" target="_blank" rel="noopener noreferrer">{{ row.link.host }} ↗</a>
            <span v-else class="missing">{{ row.sourceUrl?.trim() ? '需检查链接' : '未录入' }}</span>
          </template>
        </el-table-column>
        <el-table-column label="效力状态" width="106">
          <template #default="{ row }">
            <el-tag size="small" :type="row.status === '现行有效' ? 'success' : 'info'">{{ row.status?.trim() || '未标注' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="207" fixed="right">
          <template #default="{ row }">
            <el-button link type="success" @click="openArticles(row)">条文({{ row.articleCount || 0 }})</el-button>
            <el-button link type="primary" @click="openRegDialog(row)">编辑</el-button>
            <el-button link type="danger" @click="deleteReg(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>

      <el-pagination
        v-if="total > 0"
        background
        layout="prev, pager, next, total"
        :total="total"
        :page-size="size"
        :current-page="page"
        @current-change="onPageChange"
        style="margin-top: 16px; text-align: center"
      />
    </el-card>

    <!-- 法规编辑 -->
    <el-dialog v-model="regDialogVisible" :title="editingRegId ? '编辑法规' : '新增法规'" width="min(640px, 95vw)" :close-on-click-modal="false" :show-close="!submitting" :close-on-press-escape="!submitting">
      <el-form :disabled="submitting" ref="regFormRef" :model="regForm" :rules="regRules" label-width="90px">
        <el-form-item label="法规名称" prop="title">
          <el-input v-model="regForm.title" maxlength="256" placeholder="请输入完整法规名称" />
        </el-form-item>
        <el-form-item label="法规类型" prop="lawType">
          <el-select v-model="regForm.lawType" placeholder="请选择类型" style="width: 100%">
            <el-option v-for="t in lawTypes" :key="t" :label="t" :value="t" />
          </el-select>
        </el-form-item>
        <el-form-item label="制定机关" prop="issuingAuthority">
          <el-input v-model="regForm.issuingAuthority" maxlength="128" placeholder="如：全国人民代表大会" />
        </el-form-item>
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="发布日期" prop="publishDate">
              <el-input v-model="regForm.publishDate" placeholder="2020-05-28" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="施行日期" prop="effectiveDate">
              <el-input v-model="regForm.effectiveDate" placeholder="2021-01-01" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-form-item label="效力状态" prop="status">
          <el-select v-model="regForm.status" clearable :value-on-clear="() => ''" placeholder="未标注" style="width: 100%">
            <el-option label="现行有效" value="现行有效" />
            <el-option label="已修订" value="已修订" />
            <el-option label="失效" value="失效" />
          </el-select>
        </el-form-item>
        <el-form-item label="关键词" prop="keywords">
          <el-input v-model="regForm.keywords" maxlength="256" placeholder="多个关键词用英文逗号分隔" />
        </el-form-item>
        <el-form-item label="原文链接" prop="sourceUrl">
          <el-input v-model="regForm.sourceUrl" maxlength="2048" placeholder="请输入发布机关原文页面的完整 HTTP(S) 地址" clearable />
          <div class="source-hint">请核对来源及法规版本。录入链接不会自动将法规标为已核验。</div>
        </el-form-item>
        <el-form-item label="内容摘要" prop="content">
          <el-input v-model="regForm.content" type="textarea" :rows="4" placeholder="法规简介/摘要" />
        </el-form-item>
      </el-form>
      <el-alert v-if="regConflict" title="法规或条文已更新。输入已保留，请复制需要的内容，关闭后重新打开。" type="warning" :closable="false" />
      <template #footer>
        <el-button :disabled="submitting" @click="regDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" :disabled="regConflict" @click="submitReg">确定</el-button>
      </template>
    </el-dialog>

    <!-- 条文管理 -->
    <el-drawer v-model="articlesDrawer" :title="currentReg?.title || '条文管理'" size="min(640px, 96vw)" @close="closeArticles">
      <div style="margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center">
        <el-button type="primary" size="small" :disabled="articlesLoading || articlesFailed" @click="openArticleDialog(null)">新增条文</el-button>
        <el-input v-model="articleKeyword" placeholder="在本法规内搜条文" clearable size="small" style="width: 180px" />
      </div>
      <el-skeleton v-if="articlesLoading" animated :rows="5" />
      <el-button v-else-if="articlesFailed" link type="primary" @click="openArticles(currentReg)">加载失败，点击重试</el-button>
      <el-empty v-else-if="filteredArticles.length === 0" description="暂无匹配条文" />
      <el-card v-for="a in filteredArticles" :key="a.id" shadow="never" style="margin-bottom: 10px">
        <div style="display: flex; justify-content: space-between; align-items: center">
          <strong>{{ a.articleNo || '条文' }}</strong>
          <div>
            <el-button link type="primary" size="small" @click="openArticleDialog(a)">编辑</el-button>
            <el-button link type="danger" size="small" @click="deleteArticle(a)">删除</el-button>
          </div>
        </div>
        <div style="margin-top: 6px; color: #555; font-size: 13px; white-space: pre-wrap">{{ a.content }}</div>
      </el-card>
    </el-drawer>

    <!-- 条文编辑 -->
    <el-dialog v-model="articleDialogVisible" :title="editingArticleId ? '编辑条文' : '新增条文'" width="min(640px, 95vw)" :close-on-click-modal="false" :show-close="!submittingArticle" :close-on-press-escape="!submittingArticle">
      <el-form :disabled="submittingArticle" :model="articleForm" label-width="90px">
        <el-form-item label="条文序号">
          <el-input v-model="articleForm.articleNo" maxlength="64" placeholder="如：第一条 / 第二章" />
        </el-form-item>
        <el-form-item label="条文内容">
          <el-input v-model="articleForm.content" type="textarea" :rows="8" placeholder="请输入条文全文" />
        </el-form-item>
      </el-form>
      <el-alert v-if="articleConflict" title="条文已变化。输入已保留，请复制需要的内容，关闭后重新打开。" type="warning" :closable="false" />
      <template #footer>
        <el-button :disabled="submittingArticle" @click="articleDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submittingArticle" :disabled="articleConflict" @click="submitArticle">确定</el-button>
      </template>
    </el-dialog>

    <!-- 批量导入 -->
    <el-dialog v-model="importDialogVisible" title="批量导入法规" width="720px">
      <el-tabs v-model="importMode">
        <el-tab-pane label="上传文件（Excel/CSV）" name="file">
          <div style="margin-bottom:12px">
            <el-upload
              drag
              :auto-upload="false"
              :limit="1"
              accept=".xlsx,.xls,.csv"
              :on-change="onFileChange"
              :on-remove="() => (importFile = null)"
              style="width:100%"
            >
              <el-icon style="font-size:40px;color:#c0c4cc"><UploadFilled /></el-icon>
              <div>拖拽文件到此处，或点击选择</div>
              <div class="el-upload__tip" slot="tip" style="font-size:12px">支持 .xlsx / .xls / .csv，每行一条（或一段全文），同一法规名称自动合并。</div>
            </el-upload>
          </div>
          <div v-if="importFile" style="color:#67c23a;margin-bottom:8px">已选择：{{ importFile.name }}</div>
          <p style="color:#666;font-size:13px;line-height:1.7">
            表头用列名：<b>法规名称、法规类型、制定机关、发布日期、施行日期、效力状态、原文链接、关键词、法规简介、条文序号、条文内容</b>。<br>
            · 一行对应一条条文；同一「法规名称」的多行会合并为一部法规。<br>
            · 「条文内容」里若是一段包含"第X条"的全文，会自动切条。<br>
            · 若〈法规名称〉已存在，仅追加条文，不覆盖原文链接；请在编辑法规中维护来源。<br>
            · 同一法规只能填写一个一致的原文链接；未填写的效力状态保持未标注。
          </p>
        </el-tab-pane>
        <el-tab-pane label="粘贴 JSON" name="json">
          <p style="color:#666;margin-bottom:8px;font-size:13px">
            粘贴 JSON 数组，每条含 title/lawType/issuingAuthority/publishDate/effectiveDate/status/keywords/content，可选 sourceUrl（原文链接）及 articles（条文数组：articleNo/content）。
          </p>
          <el-input v-model="importText" type="textarea" :rows="14" placeholder='[{"title":"中华人民共和国××法","lawType":"法律","publishDate":"2020-07-01","content":"摘要","articles":[{"articleNo":"第一条","content":"条文全文"}]}]' />
        </el-tab-pane>
      </el-tabs>
      <template #footer>
        <el-button @click="importDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="importing" @click="doImport">导入</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import LibraryUpdates from './LibraryUpdates.vue'
import { UploadFilled } from '@element-plus/icons-vue'
import { ref, reactive, computed, onMounted, onBeforeUnmount } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { regulationApi } from '@/api'

const lawTypes = ['法律', '行政法规', '司法解释', '部门规章', '地方性法规', '国际条约']

const keyword = ref('')
const filterType = ref('')
const list = ref([])
const total = ref(0)
const page = ref(1)
const size = ref(20)
const loading = ref(false)

function typeTag(t) {
  if (t === '司法解释') return 'warning'
  if (t === '行政法规') return 'primary'
  if (t === '部门规章' || t === '地方性法规') return 'info'
  return 'success'
}

const issues = [
  ['ALL', '全部法规', 'total'], ['SOURCE', '缺原文链接', 'missingSource'], ['STATUS', '缺效力状态', 'missingStatus'],
  ['AUTHORITY', '缺制定机关', 'missingAuthority'], ['ARTICLES', '未分条记录', 'noArticles'],
]
const issue = ref('ALL'), counts = ref(null), failed = ref(false)
let requestId = 0, typing, drawerRequest = 0
let active = true

function sourceLink(value) {
  const href = typeof value === 'string' ? value.trim() : ''
  if (!href) return null
  let valid = true
  validateSourceUrl(null, href, error => { valid = !error })
  return valid ? new URL(href) : null
}

function queueSearch() {
  clearTimeout(typing)
  requestId++
  loading.value = true
  typing = setTimeout(searchNow, 240)
}
function searchNow() {
  page.value = 1
  return fetchList()
}
function selectIssue(key) {
  issue.value = key
  return searchNow()
}
function resetFilters() {
  keyword.value = filterType.value = ''
  return selectIssue('ALL')
}

async function fetchList() {
  if (!active) return
  if (typing) clearTimeout(typing)
  const request = ++requestId
  loading.value = true
  failed.value = false
  try {
    const params = { page: page.value, size: size.value, issue: issue.value }
    if (keyword.value.trim()) params.keyword = keyword.value.trim()
    if (filterType.value) params.lawType = filterType.value
    const result = await regulationApi.maintenance(params)
    if (request !== requestId) return
    const last = Math.max(1, Math.ceil(result.records.total / size.value))
    if (page.value > last) { page.value = last; return fetchList() }
    counts.value = result.counts
    list.value = result.records.list.map(row => ({ ...row, link: sourceLink(row.sourceUrl) }))
    total.value = result.records.total
  } catch {
    if (request !== requestId) return
    list.value = []
    total.value = 0
    counts.value = null
    failed.value = true
  } finally {
    if (request === requestId) loading.value = false
  }
}

function onPageChange(p) {
  page.value = p
  fetchList()
}

onBeforeUnmount(() => {
  active = false
  requestId++
  drawerRequest++
  clearTimeout(typing)
})

// ---------- 法规增删改 ----------
const regDialogVisible = ref(false)
const submitting = ref(false)
const regFormRef = ref(null)
const editingRegId = ref(null)
const regRevision = ref(null), regConflict = ref(false)
const regForm = reactive({
  title: '', lawType: '法律', issuingAuthority: '', publishDate: '',
  effectiveDate: '', status: '', keywords: '', content: '', sourceUrl: '',
})
const regRules = {
  title: [{ required: true, message: '请输入法规名称', trigger: 'blur' }],
  lawType: [{ required: true, message: '请选择类型', trigger: 'change' }],
  sourceUrl: [{ validator: validateSourceUrl, trigger: 'blur' }],
}

function validateSourceUrl(rule, value, callback) {
  const href = typeof value === 'string' ? value.trim() : ''
  if (!href) return callback()
  try {
    if (!/^https?:\/\//i.test(href) || href.length > 2048 || /[\s\\\u0000-\u001f\u007f]/.test(href)) throw new Error()
    const url = new URL(href)
    if (!url.hostname || url.username || url.password) throw new Error()
    callback()
  } catch {
    callback(new Error('请输入不含账号密码的完整 HTTP(S) 原文链接'))
  }
}

function openRegDialog(row) {
  if (submitting.value) return
  regConflict.value = false
  regRevision.value = row?.revision
  editingRegId.value = row ? row.id : null
  Object.assign(regForm, {
    title: row?.title || '', lawType: row?.lawType || '法律', issuingAuthority: row?.issuingAuthority || '',
    publishDate: row?.publishDate || '', effectiveDate: row?.effectiveDate || '', status: row?.status || '',
    keywords: row?.keywords || '', content: row?.content || '', sourceUrl: row?.sourceUrl || '',
  })
  regDialogVisible.value = true
}

async function submitReg() {
  if (!regFormRef.value || submitting.value || regConflict.value) return
  try {
    await regFormRef.value.validate()
  } catch {
    return
  }
  if (!active || submitting.value) return
  submitting.value = true
  try {
    if (editingRegId.value) {
      await regulationApi.update({ id: editingRegId.value, ...regForm, status: regForm.status || '', revision: regRevision.value })
      ElMessage.success('编辑成功')
    } else {
      await regulationApi.create({ ...regForm })
      ElMessage.success('新增成功')
    }
    regDialogVisible.value = false
    fetchList()
  } catch (error) {
    if ([404, 409].includes(error.response?.status)) { regConflict.value = true; fetchList() }
  } finally {
    submitting.value = false
  }
}

async function deleteReg(row) {
  try {
    await ElMessageBox.confirm(`确定删除法规「${row.title}」吗？其下全部条文将一并删除。`, '提示', { type: 'warning' })
    if (!active) return
    await regulationApi.remove(row.id, row.revision)
    ElMessage.success('已删除')
    fetchList()
  } catch (error) {
    if ([404, 409].includes(error?.response?.status)) fetchList()
  }
}

// ---------- 条文管理 ----------
const articlesDrawer = ref(false)
const currentReg = ref(null)
const allArticles = ref([])
const articleKeyword = ref('')
const filteredArticles = computed(() => {
  const k = articleKeyword.value.trim()
  if (!k) return allArticles.value
  return allArticles.value.filter((a) => (a.articleNo || '').includes(k) || (a.content || '').includes(k))
})

const articlesLoading = ref(false), articlesFailed = ref(false)
function closeArticles() {
  drawerRequest++
  currentReg.value = null
  allArticles.value = []
  articleKeyword.value = ''
}
async function openArticles(row) {
  if (!active || !row) return
  const request = ++drawerRequest
  allArticles.value = []
  articlesLoading.value = true
  articlesFailed.value = false
  currentReg.value = row
  articlesDrawer.value = true
  try {
    const articles = await regulationApi.articles(row.id)
    if (request === drawerRequest) allArticles.value = articles || []
  } catch {
    if (request === drawerRequest) articlesFailed.value = true
  } finally { if (request === drawerRequest) articlesLoading.value = false }
}

function refreshArticles(row) {
  fetchList()
  if (row && articlesDrawer.value && currentReg.value?.id === row.id) openArticles(row)
}

const articleDialogVisible = ref(false)
const submittingArticle = ref(false)
const editingArticleId = ref(null)
const articleForm = reactive({ articleNo: '', content: '', revision: null })
const articleConflict = ref(false)

function openArticleDialog(article) {
  if (submittingArticle.value) return
  articleConflict.value = false
  articleForm.revision = article?.revision
  editingArticleId.value = article ? article.id : null
  articleForm.articleNo = article?.articleNo || ''
  articleForm.content = article?.content || ''
  articleDialogVisible.value = true
}

async function submitArticle() {
  if (submittingArticle.value || articleConflict.value) return
  const parent = currentReg.value
  if (!parent) return
  if (!articleForm.content.trim()) {
    ElMessage.warning('请输入条文内容')
    return
  }
  submittingArticle.value = true
  try {
    if (editingArticleId.value) {
      await regulationApi.updateArticle(editingArticleId.value, { ...articleForm })
      ElMessage.success('条文已更新')
    } else {
      await regulationApi.addArticle(currentReg.value.id, { ...articleForm })
      ElMessage.success('条文已添加')
    }
    articleDialogVisible.value = false
    refreshArticles(parent)
  } catch (error) {
    if ([404, 409].includes(error.response?.status)) {
      articleConflict.value = true
      refreshArticles(parent)
    }
  } finally {
    submittingArticle.value = false
  }
}

async function deleteArticle(article) {
  const parent = currentReg.value
  try {
    await ElMessageBox.confirm(`确定删除条文「${article.articleNo || '未命名'}」吗？`, '提示', { type: 'warning' })
    if (!active || parent?.id !== currentReg.value?.id) return
    await regulationApi.deleteArticle(article.id, article.revision)
    ElMessage.success('已删除')
    refreshArticles(parent)
  } catch (error) {
    if ([404, 409].includes(error?.response?.status)) refreshArticles(parent)
  }
}

// ---------- 批量导入 ----------
const importDialogVisible = ref(false)
const importing = ref(false)
const importText = ref('')
const importMode = ref('file')
const importFile = ref(null)

function openImportDialog() {
  importText.value = ''
  importFile.value = null
  importMode.value = 'file'
  importDialogVisible.value = true
}

function onFileChange(uploadFile) {
  importFile.value = uploadFile.raw || null
}

function fileSizeOk() {
  return importFile.value && importFile.value.size <= 50 * 1024 * 1024
}

async function doImport() {
  if (importMode.value === 'file') {
    if (!importFile.value) {
      ElMessage.warning('请先选择文件')
      return
    }
    if (!fileSizeOk()) {
      ElMessage.error('文件过大（>50MB）')
      return
    }
    const fd = new FormData()
    fd.append('file', importFile.value)
    importing.value = true
    try {
      const res = await regulationApi.importFile(fd)
      ElMessage.success(`导入完成：新建 ${res.createdRegulations} 部，追加 ${res.appendedRegulations} 部，共条文 ${res.provisions} 条`)
      importDialogVisible.value = false
      page.value = 1
      fetchList()
    } catch {
      ElMessage.error('文件导入失败，请检查文件格式')
    } finally {
      importing.value = false
    }
    return
  }

  let parsed
  try {
    parsed = JSON.parse(importText.value)
  } catch {
    ElMessage.error('JSON 格式错误，请检查')
    return
  }
  if (!Array.isArray(parsed) || parsed.length === 0) {
    ElMessage.error('请粘贴一个非空 JSON 数组')
    return
  }
  importing.value = true
  try {
    const count = await regulationApi.importRegulations(parsed)
    ElMessage.success(`成功导入 ${count} 条法规`)
    importDialogVisible.value = false
    page.value = 1
    fetchList()
  } catch {
    ElMessage.error('导入失败')
  } finally {
    importing.value = false
  }
}

onMounted(fetchList)
</script>

<style scoped>
.quality { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 12px; margin-bottom: 20px; }
.quality button { display: grid; gap: 6px; text-align: left; font-size: 14px; padding: 16px 20px; color: var(--muted); background: #fff; border-radius: 12px; border: 1px solid var(--line); }
.quality button[aria-pressed=true] { background: var(--deep); color: #c6e1d9; border-color: var(--deep); }
.quality button:hover { border-color: var(--green); }
.quality strong { font-size: 26px; font-weight: 600; color: var(--ink); font-variant-numeric: tabular-nums; }
.quality button[aria-pressed=true] strong { color: white; }
.filters { margin-bottom: 16px; }
.filters .el-input { width: min(280px, 100%); }
.filters .el-select { width: 155px; }
.missing { color: #955210; font-size: 13px; }
.source-link { font-size: 13px; overflow-wrap: anywhere; }
.source-link:hover { text-decoration: underline; }
@media(max-width: 850px) {
  .quality { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 7px; }
  .quality button { font-size: 13px; padding: 10px; gap: 3px; }
  .quality strong { font-size: 21px; }
}
.source-hint { margin-top: 6px; color: #909399; font-size: 12px; line-height: 1.6; }
</style>
