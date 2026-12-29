<template>
  <div v-loading="loading" class="records" :aria-busy="loading">
    <el-table v-if="!compact" :data="data" :stripe="stripe" :row-key="rowKey" :empty-text="emptyText">
      <el-table-column v-for="column in columns" :key="column.prop" v-bind="column">
        <template v-if="$slots[column.prop]" #default="{ row }">
          <slot :name="column.prop" :row="row" />
        </template>
      </el-table-column>
    </el-table>
    <div v-else-if="data.length" role="table" class="compact" :aria-label="label">
      <div v-for="(row, index) in data" :key="row[rowKey || 'id'] ?? index" role="row" class="record">
        <div v-for="{ prop, label: field, showOverflowTooltip } in columns" :key="prop"
          role="cell" :class="{ actions: prop === 'actions' }">
          <span class="field">{{ field }}</span>
          <div class="value">
            <slot :name="prop" :row="row">
              <details v-if="showOverflowTooltip && row[prop]?.length > 96">
                <summary>
                  <span class="preview">{{ row[prop].slice(0, 60) }}… <strong>查看全文</strong></span>
                  <span class="collapse">收起全文</span>
                </summary>
                <p>{{ row[prop] }}</p>
              </details>
              <template v-else>{{ row[prop] === '' || row[prop] == null ? '—' : row[prop] }}</template>
            </slot>
          </div>
        </div>
      </div>
    </div>
    <p v-else-if="!loading" class="empty" role="status">{{ emptyText }}</p>
  </div>
</template>

<script setup>
import { useCompact } from './useCompact.js'

defineProps({
  label: { type: String, required: true },
  columns: { type: Array, required: true },
  data: { type: Array, required: true },
  stripe: Boolean,
  loading: Boolean,
  rowKey: String,
  emptyText: { type: String, default: '暂无数据' },
})

const compact = useCompact()
</script>

<style scoped>
.records { min-width: 0; min-height: 60px; }
.empty { padding: 22px 8px; color: var(--muted); text-align: center; }
.compact { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 352px), 1fr)); gap: 12px; }
.record { display: flex; flex-direction: column; gap: 9px; min-width: 0; padding: 15px; border: 1px solid var(--line); border-radius: 12px; }
[role="cell"] { display: grid; grid-template-columns: minmax(54px, 24%) minmax(0, 1fr); gap: 8px; font-size: 14px; line-height: 1.55; }
.field { color: var(--muted); font-size: 13px; }
.value { min-width: 0; overflow-wrap: anywhere; }
.value :deep(.el-tag) { max-width: 100%; height: auto; min-height: 24px; padding-block: 3px; white-space: normal; line-height: 1.4; }
.value :deep(.el-tag__content) { min-width: 0; overflow-wrap: anywhere; }
summary { cursor: pointer; }
summary strong, .collapse { color: var(--green); font-weight: 500; }
details[open] .preview, details:not([open]) .collapse { display: none; }
details p { margin-top: 8px; white-space: pre-wrap; }
.actions { margin-top: auto; padding-top: 7px; border-top: 1px solid var(--line); display: block; }
.actions .field { position: absolute; clip-path: inset(50%); width: 1px; height: 1px; overflow: hidden; }
.actions .value { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 14px; }
.actions :deep(.el-button) { min-height: 38px; margin: 0; }
@media (max-width: 420px) {
  .record { padding: 12px; }
  [role="cell"]:first-child { display: block; }
  [role="cell"]:first-child .value { margin-top: 3px; font-weight: 600; }
}
</style>
