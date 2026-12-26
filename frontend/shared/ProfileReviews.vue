<template>
  <section v-if="profileId" class="reviews" aria-label="审核历史">
    <div v-if="error" class="problem" role="alert">
      审核记录加载失败
      <button type="button" @click="load(retryPage)">重试</button>
    </div>
    <p v-else-if="!items.length && loading">正在加载审核记录…</p>
    <p v-else-if="!items.length && status !== 0">此版本没有留存审核意见。</p>
    <template v-if="items.length">
      <div class="review" :class="{ revise: current && items[0].decision === -1 }">
        <div class="meta">
          <strong>{{ current ? '本次审核' : '上次审核' }} · V{{ items[0].revision }}</strong>
          <span>{{ result(items[0]) }}</span>
          <time>{{ format(items[0].reviewedAt) }}</time>
        </div>
        <p>{{ items[0].remark || '未填写补充意见' }}</p>
      </div>
      <details v-if="total > 1">
        <summary>更早的审核记录（{{ total - 1 }}）</summary>
        <div v-for="row in items.slice(1)" :key="row.id" class="review">
          <div class="meta">
            <strong>V{{ row.revision }} · {{ result(row) }}</strong>
            <time>{{ format(row.reviewedAt) }}</time>
          </div>
          <p>{{ row.remark || '未填写补充意见' }}</p>
        </div>
        <button v-if="items.length < total && !error" type="button" :disabled="loading"
          @click="load(page + 1)">{{ loading ? '正在读取' : '加载更多记录' }}</button>
      </details>
    </template>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { profileReviewApi } from '@/api'

const props = defineProps({ kind: String, profileId: Number, revision: Number, status: Number })
const page = ref(1), total = ref(0), items = ref([])
const loading = ref(false), error = ref(false)
const current = computed(() => items.value[0]?.revision === props.revision)
const result = row => row.decision === 1 ? '已通过' : '已驳回'
const format = time => time?.replace('T', ' ').slice(0, 16)
let version = 0
let retryPage = 1

async function load(next) {
  const request = ++version
  loading.value = true
  error.value = false
  retryPage = next
  try {
    const data = await profileReviewApi.list(props.kind, { profileId: props.profileId, page: next, size: 5 })
    if (version !== request) return
    if (next > 1 && total.value !== data.total) return load(1)
    page.value = next
    total.value = data.total
    items.value = next === 1 ? data.list : [...items.value, ...data.list]
  } catch {
    if (version === request) error.value = true
  } finally {
    if (version === request) loading.value = false
  }
}
watch(() => [props.kind, props.profileId, props.revision, props.status], () => {
  version++
  page.value = 1
  total.value = 0
  items.value = []
  if (props.profileId) load(1)
}, { immediate: true })
onBeforeUnmount(() => { version++ })
</script>

<style scoped>
.reviews { color: var(--muted); font-size: 13px; overflow-wrap: anywhere; }
.reviews:not(:empty) { margin: 12px 0 16px; }
.review { border-left: 3px solid #76a89a; background: #f0f7f4; border-radius: 5px; padding: 11px 14px; color: var(--ink); }
.review.revise { border-color: #be7625; background: #fff6e5; }
.meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; }
time { color: #566a65; margin-left: auto; font-size: 12px; }
.review p { white-space: pre-wrap; margin-top: 4px; font-size: 14px; }
details { margin-top: 8px; }
details .review { margin: 6px 0; }
summary, button { cursor: pointer; color: var(--green); }
button { background: none; border: none; padding: 4px 6px; }
.problem { color: #ab3022; }
@media (max-width: 460px) { time { margin-left: 0; } }
</style>
