<template>
  <section class="handover receipts">
    <div class="row top">
      <div>
        <h3>{{ receipt ? '交接回执 #' + receipt.id : '交接记录' }}</h3>
        <small v-if="!receipt"
          >{{ sourceId ? '账号 #' + sourceId + ' 转出或接手的操作' : '我提交的全部操作' }} · 跨全部案件</small
        >
      </div>
      <div class="row">
        <button v-if="receipt" @click="history">查看交接记录</button>
        <button v-else :disabled="busy || fetching" @click="load(page)">刷新记录</button>
        <button @click="$emit('back')">{{ sourceId ? '返回权限清单' : '返回账号列表' }}</button>
      </div>
    </div>
    <template v-if="receipt">
      <p v-if="submitted" class="scope" role="status">
        {{ receipt.replayed ? '已核对原回执，未重复执行。' : '交接已完成。' }}共处理
        {{ receipt.total }} 项任务，收回 {{ receipt.files }} 份材料授权。
      </p>
      <strong
        >{{ operations[receipt.operation] }} · 账号 #{{ receipt.sourceId
        }}<template v-if="receipt.targetId"> → #{{ receipt.targetId }}</template></strong
      >
      <p>{{ receipt.createdAt }} · {{ receipt.total }} 项任务 · 收回授权 {{ receipt.files }} 份</p>
      <pre class="explain">操作原因（仅本人可见）　{{ receipt.reason }}</pre>
      <div class="row">
        <button @click="download">导出回执 CSV</button>
        <small>仅导出编号、时间、操作、分工、阶段、版本和数量。回执记录操作当时的状态。</small>
      </div>
      <article class="entry" v-for="item in receipt.items" :key="item.taskId">
        <div>
          <small
            >案件 #{{ item.caseId }} · 任务 #{{ item.taskId }} · {{ duties[item.duty] }} · 版本
            {{ item.revision }}</small
          >
          <strong>{{ item.title }}</strong>
          <small
            >{{ stages[item.beforeStage] }} → {{ stages[item.afterStage] }} · 收回授权
            {{ item.files }} 份</small
          >
        </div>
        <button @click="$emit('open', item.taskId)">查看任务</button>
      </article>
    </template>
    <template v-else>
      <p v-if="busy" role="status">正在读取交接记录…</p>
      <div v-if="error" class="row" role="alert">{{ error }}<button @click="load(page)">重试</button></div>
      <p v-if="result && !result.items.length" class="empty">
        暂无交接记录。完成任一交接操作后可在这里查阅回执。
      </p>
      <article class="entry" v-for="item in result?.items" :key="item.id">
        <div>
          <small>回执 #{{ item.id }} · {{ item.createdAt }}</small>
          <strong
            >{{ operations[item.operation] }} · 账号 #{{ item.sourceId
            }}<template v-if="item.targetId"> → #{{ item.targetId }}</template></strong
          >
          <small>{{ item.total }} 项任务 · 收回授权 {{ item.files }} 份</small>
          <span v-if="failed === item.id" role="alert">暂时无法读取回执，请重试。</span>
        </div>
        <button :disabled="!!fetching" @click="detail(item.id)">
          {{ fetching === item.id ? '读取中…' : '查看回执' }}
        </button>
      </article>
      <HandoverPager v-if="result && !fetching" :page="page" :more="result.more" @turn="load" />
    </template>
  </section>
</template>
<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import request from '@/api/request'
import { stages } from './board'
import { duties } from './team'
import { save } from './files'
import { operations, receiptCsv } from './handover'
import { endpoint, useHandoverList } from './useHandoverList'
import HandoverPager from './HandoverPager.vue'

const props = defineProps({ sourceId: Number, initial: Object })
defineEmits(['back', 'open'])
const receipt = ref(props.initial.id ? props.initial : null),
  submitted = ref(!!receipt.value)
const fetching = ref(null),
  failed = ref(null)
const { result, busy, error, page, load } = useHandoverList('receipts', () => ({
  sourceId: props.sourceId || undefined,
}))
function history() {
  receipt.value = null
  submitted.value = false
  failed.value = null
  load(page.value)
  window.scrollTo(0, 0)
}
async function detail(id) {
  if (fetching.value) return
  fetching.value = id
  failed.value = null
  try {
    const result = await request.get(endpoint + '/receipts/' + id, { quiet: true })
    if (fetching.value !== id) return
    receipt.value = result
    window.scrollTo(0, 0)
  } catch {
    failed.value = id
  } finally {
    fetching.value = null
  }
}
function download() {
  save(
    new Blob([receiptCsv(receipt.value)], { type: 'text/csv;charset=utf-8' }),
    '交接回执-' + receipt.value.id + '.csv',
  )
}
onMounted(() => {
  if (!receipt.value) load()
})
onBeforeUnmount(() => {
  fetching.value = null
})
</script>
<style scoped>
.handover .entry {
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
}
.entry div {
  min-width: 0;
  flex: 1 1 300px;
}
.entry strong,
.entry span {
  display: block;
}
</style>
