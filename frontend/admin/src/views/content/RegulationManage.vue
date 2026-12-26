<template>
  <div>
    <h2 style="margin-bottom: 20px">法规管理</h2>

    <el-card>
      <div style="margin-bottom: 16px; display: flex; gap: 12px; flex-wrap: wrap; align-items: center">
        <el-input v-model="keyword" placeholder="搜索标题/关键词/条文内容" clearable style="width: 260px" @input="fetchList" />
        <el-select v-model="filterType" placeholder="法规类型" clearable style="width: 160px" @change="fetchList">
          <el-option v-for="t in lawTypes" :key="t" :label="t" :value="t" />
        </el-select>
        <el-button type="primary" @click="openRegDialog(null)">新增法规</el-button>
        <el-button @click="openImportDialog">批量导入</el-button>
      </div>

      <el-table :data="list" stripe v-loading="loading">
        <el-table-column prop="title" label="法规名称" min-width="260" />
        <el-table-column label="类型" width="100">
          <template #default="{ row }">
            <el-tag size="small" :type="typeTag(row.lawType)">{{ row.lawType || '类型未标注' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="issuingAuthority" label="制定机关" min-width="150" show-overflow-tooltip />
        <el-table-column prop="publishDate" label="发布日期" width="110" />
        <el-table-column label="状态" width="90">
          <template #default="{ row }">
            <el-tag size="small" :type="row.status === '现行有效' ? 'success' : 'info'">{{ row.status || '状态未标注' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="200" fixed="right">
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
    <el-dialog v-model="regDialogVisible" :title="editingRegId ? '编辑法规' : '新增法规'" width="640px">
      <el-form ref="regFormRef" :model="regForm" :rules="regRules" label-width="90px">
        <el-form-item label="法规名称" prop="title">
          <el-input v-model="regForm.title" placeholder="请输入完整法规名称" />
        </el-form-item>
        <el-form-item label="法规类型" prop="lawType">
          <el-select v-model="regForm.lawType" placeholder="请选择类型" style="width: 100%">
            <el-option v-for="t in lawTypes" :key="t" :label="t" :value="t" />
          </el-select>
        </el-form-item>
        <el-form-item label="制定机关" prop="issuingAuthority">
          <el-input v-model="regForm.issuingAuthority" placeholder="如：全国人民代表大会" />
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
          <el-select v-model="regForm.status" clearable placeholder="未标注" style="width: 100%">
            <el-option label="现行有效" value="现行有效" />
            <el-option label="已修订" value="已修订" />
            <el-option label="失效" value="失效" />
          </el-select>
        </el-form-item>
        <el-form-item label="关键词" prop="keywords">
          <el-input v-model="regForm.keywords" placeholder="多个关键词用英文逗号分隔" />
        </el-form-item>
        <el-form-item label="原文链接" prop="sourceUrl">
          <el-input v-model="regForm.sourceUrl" maxlength="2048" placeholder="请输入发布机关原文页面的完整 HTTP(S) 地址" clearable />
          <div class="source-hint">请核对来源及法规版本；录入链接不会自动将法规标为已核验。</div>
        </el-form-item>
        <el-form-item label="内容摘要" prop="content">
          <el-input v-model="regForm.content" type="textarea" :rows="4" placeholder="法规简介/摘要" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="regDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitReg">确定</el-button>
      </template>
    </el-dialog>

    <!-- 条文管理 -->
    <el-drawer v-model="articlesDrawer" :title="currentReg?.title || '条文管理'" size="640px">
      <div style="margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center">
        <el-button type="primary" size="small" @click="openArticleDialog(null)">新增条文</el-button>
        <el-input v-model="articleKeyword" placeholder="在本法规内搜条文" clearable size="small" style="width: 180px" />
      </div>
      <el-empty v-if="filteredArticles.length === 0" description="暂无匹配条文" />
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
    <el-dialog v-model="articleDialogVisible" :title="editingArticleId ? '编辑条文' : '新增条文'" width="640px">
      <el-form :model="articleForm" label-width="90px">
        <el-form-item label="条文序号">
          <el-input v-model="articleForm.articleNo" placeholder="如：第一条 / 第二章" />
        </el-form-item>
        <el-form-item label="条文内容">
          <el-input v-model="articleForm.content" type="textarea" :rows="8" placeholder="请输入条文全文" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="articleDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submittingArticle" @click="submitArticle">确定</el-button>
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
import { UploadFilled } from '@element-plus/icons-vue'
import { ref, reactive, computed, onMounted } from 'vue'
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

async function fetchList() {
  loading.value = true
  try {
    const params = { page: page.value, size: size.value }
    if (keyword.value.trim()) params.keyword = keyword.value.trim()
    if (filterType.value) params.lawType = filterType.value
    const res = await regulationApi.search(params)
    list.value = res.list.map((r) => ({ ...r, articleCount: r.articleCount || 0 }))
    total.value = res.total || 0
    // 补充条文数量
    list.value.forEach((r) => countArticles(r))
  } catch {
    list.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

async function countArticles(r) {
  try {
    const arr = await regulationApi.articles(r.id)
    r.articleCount = (arr || []).length
  } catch {
    r.articleCount = 0
  }
}

function onPageChange(p) {
  page.value = p
  fetchList()
}

// ---------- 法规增删改 ----------
const regDialogVisible = ref(false)
const submitting = ref(false)
const regFormRef = ref(null)
const editingRegId = ref(null)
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
  editingRegId.value = row ? row.id : null
  Object.assign(regForm, {
    title: row?.title || '', lawType: row?.lawType || '法律', issuingAuthority: row?.issuingAuthority || '',
    publishDate: row?.publishDate || '', effectiveDate: row?.effectiveDate || '', status: row?.status || '',
    keywords: row?.keywords || '', content: row?.content || '', sourceUrl: row?.sourceUrl || '',
  })
  regDialogVisible.value = true
}

async function submitReg() {
  if (!regFormRef.value) return
  try {
    await regFormRef.value.validate()
  } catch {
    return
  }
  submitting.value = true
  try {
    if (editingRegId.value) {
      await regulationApi.update({ id: editingRegId.value, ...regForm })
      ElMessage.success('编辑成功')
    } else {
      await regulationApi.create({ ...regForm })
      ElMessage.success('新增成功')
    }
    regDialogVisible.value = false
    fetchList()
  } catch {
    ElMessage.error('操作失败')
  } finally {
    submitting.value = false
  }
}

async function deleteReg(row) {
  await ElMessageBox.confirm(`确定删除法规「${row.title}」吗？其下全部条文将一并删除。`, '提示', { type: 'warning' })
  try {
    await regulationApi.remove(row.id)
    ElMessage.success('已删除')
    fetchList()
  } catch {
    ElMessage.error('删除失败')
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

async function openArticles(row) {
  currentReg.value = row
  articlesDrawer.value = true
  articleKeyword.value = ''
  try {
    allArticles.value = (await regulationApi.articles(row.id)) || []
  } catch {
    allArticles.value = []
  }
}

const articleDialogVisible = ref(false)
const submittingArticle = ref(false)
const editingArticleId = ref(null)
const articleForm = reactive({ articleNo: '', content: '' })

function openArticleDialog(article) {
  editingArticleId.value = article ? article.id : null
  articleForm.articleNo = article?.articleNo || ''
  articleForm.content = article?.content || ''
  articleDialogVisible.value = true
}

async function submitArticle() {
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
    await openArticles(currentReg.value)
    countArticles(currentReg.value)
    fetchList()
  } catch {
    ElMessage.error('操作失败')
  } finally {
    submittingArticle.value = false
  }
}

async function deleteArticle(article) {
  await ElMessageBox.confirm(`确定删除条文「${article.articleNo || '未命名'}」吗？`, '提示', { type: 'warning' })
  try {
    await regulationApi.deleteArticle(article.id)
    ElMessage.success('已删除')
    await openArticles(currentReg.value)
    countArticles(currentReg.value)
    fetchList()
  } catch {
    ElMessage.error('删除失败')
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
.source-hint { margin-top: 6px; color: #909399; font-size: 12px; line-height: 1.6; }
</style>
