<template>
  <div>
    <div class="fzt-heading">
      <div><h1>用户管理</h1><p>维护登录账号、身份与启用状态</p></div>
      <el-button type="primary" :icon="Plus" @click="open()">新增用户</el-button>
    </div>
    <section class="fzt-panel">
      <form class="fzt-actions" @submit.prevent="search">
        <el-input v-model.trim="keyword" placeholder="按账号、昵称或电话搜索" :prefix-icon="Search" clearable @clear="search" />
        <el-select v-model="userType" placeholder="全部身份" clearable aria-label="用户身份" @change="search">
          <el-option v-for="(label,key) in roles" :key="key" :label="label" :value="key" />
        </el-select>
        <el-button type="primary" native-type="submit">查询</el-button>
        <el-button @click="reset">重置</el-button>
      </form>
      <el-alert v-if="failed" type="error" :closable="false">用户列表加载失败 <el-button link type="primary" @click="load()">重试</el-button></el-alert>
      <el-table :data="rows" v-loading="loading" row-key="id" empty-text="暂无符合条件的用户">
        <el-table-column label="账号" min-width="165">
          <template #default="{ row }"><strong>{{ row.account }}</strong><p class="fzt-sub">#{{ row.id }}　{{ row.nickname }}</p></template>
        </el-table-column>
        <el-table-column prop="phone" label="联系电话" min-width="133" />
        <el-table-column label="身份" min-width="93">
          <template #default="{ row }">{{ roles[row.userType] || row.userType }}</template>
        </el-table-column>
        <el-table-column label="状态" width="83">
          <template #default="{ row }"><el-tag :type="row.status === 1 ? 'success' : 'danger'">{{ row.status === 1 ? '启用' : '禁用' }}</el-tag></template>
        </el-table-column>
        <el-table-column label="注册时间" min-width="145">
          <template #default="{ row }">{{ row.createTime?.replace('T', ' ').slice(0, 16) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="176">
          <template #default="{ row }">
            <el-button link type="primary" :disabled="busy !== null" @click="open(row)">编辑</el-button>
            <template v-if="row.id !== account.userInfo.userId">
              <el-button link :type="row.status === 1 ? 'warning' : 'success'" :disabled="busy !== null" @click="change(row)">
                {{ row.status === 1 ? '禁用' : '启用' }}
              </el-button>
              <el-button link type="danger" :disabled="busy !== null" @click="change(row, true)">删除</el-button>
            </template>
            <small v-else>当前账号</small>
          </template>
        </el-table-column>
      </el-table>
      <el-pagination v-if="total" background :current-page="page" layout="total, prev, pager, next" :pager-count="5" :total="total" :page-size="size" @current-change="load" />
    </section>
    <el-dialog v-model="dialog" :title="form.id ? '编辑用户' : '新增用户'" width="490px" :close-on-click-modal="false" @closed="form = {}">
      <el-form label-position="top" @submit.prevent="save">
        <el-form-item label="账号" required><el-input v-model.trim="form.account" :disabled="!!form.id" autocomplete="off" maxlength="32" /></el-form-item>
        <el-form-item label="密码" :required="!form.id">
          <el-input v-model="form.password" type="password" show-password :placeholder="form.id ? '留空将保留原密码' : '至少 6 个字符'" autocomplete="new-password" maxlength="64" />
        </el-form-item>
        <el-form-item label="昵称"><el-input v-model.trim="form.nickname" maxlength="64" /></el-form-item>
        <el-form-item label="电话"><el-input v-model.trim="form.phone" maxlength="20" type="tel" /></el-form-item>
        <el-form-item label="身份">
          <el-select v-model="form.userType" :disabled="form.id === account.userInfo.userId">
            <el-option v-for="(label,key) in roles" :key="key" :label="label" :value="key" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialog = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRoute } from 'vue-router'
import { Plus, Search } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAdminStore } from '@/store/admin'
import { userApi } from '@/api'
import { usePagedList } from '@/utils/usePagedList'

const roles = { USER: '个人', LAWYER: '律师', ENTERPRISE: '企业', ADMIN: '管理员' }
const route = useRoute()
const account = useAdminStore()
const keyword = ref('')
const userType = ref(Object.hasOwn(roles, route.query.type) ? route.query.type : '')
const { rows, total, size, page, loading, failed, search, load } = usePagedList(userApi.list, () => ({
  keyword: keyword.value || undefined, userType: userType.value || undefined,
}))
const dialog = ref(false)
const form = ref({})
const busy = ref(null)
const saving = ref(false)

function reset() {
  keyword.value = userType.value = ''
  search()
}
function open(row) {
  form.value = { id: row?.id, account: row?.account || '', nickname: row?.nickname || '',
    userType: row?.userType || 'USER', phone: row?.phone || '', password: '' }
  dialog.value = true
}
async function save() {
  if (saving.value) return
  const data = { ...form.value }
  if (data.account.length < 3 && !data.id) return ElMessage.warning('账号至少 3 个字符')
  if (data.id && !data.password) delete data.password
  else if (data.password.length < 6 || !data.password.trim()) return ElMessage.warning('请设置至少 6 个字符的密码')
  saving.value = true
  try {
    if (data.id) {
      delete data.account
      await userApi.update(data)
    } else await userApi.create(data)
    dialog.value = false
    ElMessage.success(data.id ? '修改已保存' : '账号已创建')
    if (data.id) await load()
    else reset()
  } catch { /* Interceptor displays the server message. */ }
  finally { saving.value = false }
}
async function change(row, remove = false) {
  if (busy.value !== null || row.id === account.userInfo.userId) return
  const action = remove ? '删除' : row.status === 1 ? '禁用' : '启用'
  busy.value = row.id
  try {
    await ElMessageBox.confirm('确认' + action + '账号「' + row.account + '」？' + (remove ? '删除后无法恢复，保留数据时建议选择禁用。' : ''),
      action + '用户', { type: 'warning', confirmButtonText: '确认' + action, cancelButtonText: '取消' })
    if (remove) await userApi.delete(row.id)
    else await userApi.update({ id: row.id, status: row.status === 1 ? 0 : 1 })
    ElMessage.success('账号已' + action)
    await load()
  } catch { /* Cancellation does not change the list. */ }
  finally { busy.value = null }
}
</script>

<style scoped>
.fzt-actions { margin-bottom: 20px; }
.fzt-actions .el-input { width: min(315px, 100%); }
.fzt-actions .el-select { width: 135px; }
small { margin-left: 9px; color: var(--muted); }
@media(max-width: 520px) {
  .fzt-actions .el-input { width: 100%; }
  .fzt-actions .el-select { flex: 1; min-width: 105px; }
}
</style>
