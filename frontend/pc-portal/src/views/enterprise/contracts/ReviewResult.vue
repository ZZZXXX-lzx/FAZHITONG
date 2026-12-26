<template>
  <div class="review">
    <div class="summary">
      <strong>{{ result.risks?.length || 0 }} 项提示</strong>
      <el-tag :type="result.mode === 'AI' ? 'primary' : 'info'" size="small">{{ result.mode === 'AI' ? 'AI 审查' : '规则检查' }}</el-tag>
      <el-tag v-if="result.risks?.length" :type="color[result.riskLevel] || 'info'" size="small">{{ result.riskLevel }}风险</el-tag>
    </div>
    <p class="fzt-sub">{{ dimensions[result.dimension] }} · {{ dateTime(result.reviewTime) }}</p>
    <p class="notice">结果仅供参考。请逐条核对原文、依据与适用条件，未命中规则的条款也需要人工复核。</p>
    <article v-for="(risk, index) in result.risks" :key="risk.id || index">
      <div class="summary">
        <el-tag size="small" :type="color[risk.level] || 'info'">{{ levels[risk.level] || '待核实' }}</el-tag>
        <el-button v-if="locateQuote(text, risk.clause)" link type="primary" @click="emit('locate', risk.clause)">定位原文</el-button>
        <small v-else-if="text">请手动核对原文</small>
      </div>
      <blockquote v-if="risk.clause">{{ risk.clause }}</blockquote>
      <p>{{ risk.description }}</p>
      <p v-if="risk.suggestion"><strong>建议</strong> {{ risk.suggestion }}</p>
      <p v-if="risk.legalBasis" class="fzt-sub">参考 {{ risk.legalBasis }}</p>
    </article>
  </div>
</template>

<script setup>
import { dateTime, dimensions, locateQuote } from '@/utils/contracts'
defineProps({ result: { type: Object, required: true }, text: String })
const emit = defineEmits(['locate'])
const levels = { HIGH: '高风险', MEDIUM: '中风险', LOW: '低风险' }
const color = { HIGH: 'danger', MEDIUM: 'warning', LOW: 'info', 高: 'danger', 中: 'warning', 低: 'info' }
</script>

<style scoped>
.review { font-size: 14px; overflow-wrap: anywhere; }
.summary { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.summary small { color: var(--muted); }
article { border-top: 1px solid var(--line); margin-top: 18px; padding-top: 16px; }
article .summary { justify-content: space-between; }
blockquote { margin: 12px 0; padding: 8px 12px; border-left: 3px solid #ddbf91; color: #694925; background: #fbf6ee; white-space: pre-wrap; }
p { margin-top: 7px; line-height: 1.65; }
.notice { font-size: 13px; margin-top: 13px; color: #566761; }
</style>
