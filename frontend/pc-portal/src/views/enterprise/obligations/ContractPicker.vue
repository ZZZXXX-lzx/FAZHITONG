<template>
  <el-dialog v-model="visible" title="选择履约合同" width="min(590px, 95vw)" @closed="reset">
    <form class="search" @submit.prevent="search">
      <el-select v-model="status" aria-label="可选合同状态" @change="search">
        <el-option label="已签署" value="SIGNED" />
        <el-option label="已归档" value="ARCHIVED" />
      </el-select>
      <el-input v-model="keyword" maxlength="100" clearable placeholder="合同名称、编号或签约方" @clear="search" />
      <el-button native-type="submit">查找</el-button>
    </form>
    <div v-loading="loading" class="list">
      <el-button v-if="error" link type="primary" @click="load()">加载失败，点击重试</el-button>
      <el-empty v-else-if="!loading && !rows.length" :image-size="64" description="没有符合条件的合同">
        <router-link to="/enterprise/contracts">前往合同管理登记签署 ›</router-link>
      </el-empty>
      <button v-for="item in rows" :key="item.id" type="button" class="contract" @click="select(item)">
        <span><strong>{{ item.title }}</strong>
          <small>#{{ item.id }} · {{ item.contractNo || '未编号' }} · {{ item.partyB || item.partyA || '未填写签约方' }}</small>
        </span>
        <span>选择 ›</span>
      </button>
    </div>
    <el-pagination v-if="total > size" small :pager-count="5" layout="prev, pager, next" :page-size="size"
      :total="total" :current-page="page" @current-change="load" />
  </el-dialog>
</template>

<script setup>
import { ref } from 'vue'
import { contractApi } from '@/api'
import { usePagedQuery } from '@/composables/usePagedQuery'

const emit = defineEmits(['select'])
const visible = ref(false), keyword = ref(''), status = ref('SIGNED'), applied = ref('')
const { load, rows, loading, page, size, total, error, reset } = usePagedQuery(params =>
  contractApi.enterpriseList({ ...params, status: status.value, keyword: applied.value || undefined }), 6)
function search() { applied.value = keyword.value.trim(); load(1) }
function open() { visible.value = true; keyword.value = ''; status.value = 'SIGNED'; search() }
function select(item) { visible.value = false; emit('select', item) }
defineExpose({ open })
</script>

<style scoped>
.search { display: grid; grid-template-columns: 105px minmax(0, 1fr) auto; gap: 8px; }
.list { min-height: 110px; margin: 12px 0; }
.contract { display: flex; align-items: center; justify-content: space-between; gap: 12px; text-align: left; width: 100%; background: white; color: var(--green); border: none; padding: 13px 8px; border-bottom: 1px solid var(--line); overflow-wrap: anywhere; }
.contract:hover { background: #f1f7f5; }
.contract span:last-child { flex: none; }
small { display: block; color: var(--muted); margin-top: 5px; }
@media(max-width: 480px) { .search { grid-template-columns: minmax(0, 1fr) auto; } .el-select { grid-column: span 2; } }
</style>
