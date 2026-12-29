<template>
  <div class="board">
    <section>
      <h2>案件办理进度</h2>
      <p>统计当前工作档案。补查任务复核通过后计入办结，已办理但未复核的任务仍显示期限提醒。</p>
      <div class="tiles">
        <div v-for="[title, n, total] in scores" :key="title">
          <b>{{ title }}</b><strong>{{ total ? n + ' / ' + total : '暂无' }}</strong>
          <progress :aria-label="title" :value="n" :max="total || 1"></progress>
        </div>
      </div>
      <div class="row">
        <button @click="$emit('open', 'analysis')">核查证据与庭审</button
        ><button @click="$emit('open', 'work')">新增任务与交接</button>
        <button @click="$emit('open', 'board')">查看团队看板</button>
      </div>
    </section>
    <section>
      <h2>任务提醒与补查复核</h2>
      <p>按本机日期 {{ day }} 显示，临期范围为未来三天。记录人由本人填写，提醒仅在工作台显示。</p>
      <div class="row">
        <button v-for="[id, title] in modes" :aria-pressed="filter === id" :key="id" @click="filter = id">
          {{ title }} · {{ groups[id].length }}
        </button>
      </div>
      <p v-if="!groups[filter].length">当前没有符合条件的任务。</p>
      <article v-for="t in groups[filter]" :key="s.tasks.indexOf(t)">
        <div class="row">
          <b>{{ status(t) }}</b><mark v-if="deadline(t, day)">{{ deadline(t, day) }}</mark
          ><span>{{ t.owner }}　{{ t.due }}</span>
        </div>
        <h3>{{ t.task }}</h3>
        <p v-if="t.reviewBasis" class="basis">生成时依据　{{ t.reviewBasis }}</p>
        <details v-if="t.records?.length">
          <summary>处理历史 · {{ t.records.length }}</summary>
          <p v-for="(r, i) in t.records" :key="i">
            {{ new Date(r.at).toLocaleString() }}　{{ r.actor }} · {{ r.action }}　{{ r.note }}
          </p>
        </details>
        <button v-if="active !== t && !finished(t)" @click="$emit('assign', t)">复制到团队办案</button>
        <button v-if="active !== t" @click="edit(t)">
          {{ finished(t) ? '重新办理' : t.done ? '复核任务' : '处理任务' }}
        </button>
        <form v-else @submit.prevent>
          <div class="row">
            <label>记录人<input maxlength="50" v-model.trim="actor" /></label>
            <template v-if="!finished(t)"
              ><label>任务负责人<input v-model.trim="owner" maxlength="60" /></label
              ><label>任务期限<input type="date" v-model="due" /></label
            ></template>
          </div>
          <label
            >处理或复核意见<textarea
              v-model.trim="note"
              rows="2"
              maxlength="2000"
              placeholder="记录补查结果、核对依据或退回原因"
            ></textarea>
          </label>
          <div class="row">
            <button v-if="!finished(t)" :disabled="!valid" @click="act(t, 'note')">保存处理记录</button>
            <template v-if="t.done && !finished(t)">
              <button class="primary" :disabled="!valid || changed" @click="act(t, 'pass')">复核通过</button>
              <button :disabled="!valid || changed" @click="act(t, 'return')">退回补查</button>
            </template>
            <button v-else class="primary" :disabled="!valid || changed" @click="act(t, 'toggle')">
              {{ t.done ? '确认重新办理' : t.reviewKey ? '提交复核' : '完成任务' }}
            </button>
            <button @click="active = null">取消</button>
          </div>
          <p v-if="changed">请先保存负责人或期限变更。</p>
        </form>
      </article>
      <p role="status">{{ message }}</p>
    </section>
    <section>
      <h2>结案与归档检查</h2>
      <p>请逐项人工确认。保存清单不会改变案件状态，未录入的材料或任务不计入进度。</p>
      <p class="warn" v-if="gaps.length">{{ gaps.join('，') }}</p>
      <p v-else>本页已列项目均完成，请核实遗漏事项后归档。</p>
      <label class="check" v-for="item in checks" :key="item"
        ><input
          type="checkbox"
          :checked="s.closing?.includes(item)"
          @change="check(item, $event.target.checked)"
        />
        {{ item }}</label
      >
      <label
        >归档说明<textarea
          v-model="s.closingNotes"
          rows="3"
          placeholder="案卷编号、交接人、原件位置和需继续跟进的事项"
        ></textarea>
      </label>
      <div class="row">
        <button class="primary" @click="download">导出结案清单 Word</button
        ><button @click="$emit('open', 'export')">前往加密归档</button>
      </div>
      <p>Word 文件未加密，仅遮盖常见号码和邮箱。离开前请另存加密档案。</p>
      <p role="status">{{ error }}</p>
    </section>
  </div>
</template>
<script setup>
import { ref, computed } from 'vue'
import { analyze } from './analysis'
import { redact } from './core'
import {
  status,
  finished,
  checks,
  deadline,
  metrics,
  pending,
  reminders,
  decide,
  toggleDone,
  updateTask,
  closeText,
} from './progress'
const { s, day } = defineProps({ s: Object, day: String })
defineEmits(['open', 'assign'])
const outline = computed(() => (s.facts.trim() || s.files.length ? analyze(s).outline : []))
const scores = computed(() => metrics(s, outline.value)),
  gaps = computed(() => pending(s, outline.value))
const modes = [
  ['all', '全部'],
  ['due', '临期及逾期'],
  ['review', '待复核'],
  ['pending', '待办理'],
  ['done', '已办结'],
]
const groups = computed(() => ({
  all: s.tasks,
  due: reminders(s.tasks, day),
  review: s.tasks.filter((t) => status(t) === '待复核'),
  pending: s.tasks.filter((t) => !t.done),
  done: s.tasks.filter(finished),
}))
const active = ref(null),
  filter = ref('all'),
  actor = ref(''),
  owner = ref(''),
  note = ref(''),
  due = ref(''),
  message = ref(''),
  error = ref('')
const valid = computed(() => actor.value && note.value)
const changed = computed(
  () => active.value && (owner.value !== active.value.owner || due.value !== active.value.due),
)
function edit(t) {
  active.value = t
  actor.value = ''
  note.value = ''
  owner.value = t.owner
  due.value = t.due
  message.value = ''
}
function act(t, type) {
  if (!valid.value) return
  if (type === 'note') updateTask(t, actor.value, note.value, due.value, owner.value)
  else if (type === 'toggle') toggleDone(t, !t.done, actor.value, note.value)
  else decide(t, type === 'pass', actor.value, note.value)
  message.value = '已记录 · ' + status(t)
  active.value = null
}
function check(item, on) {
  const set = new Set(s.closing || [])
  if (on) set.add(item)
  else set.delete(item)
  s.closing = [...set]
}
async function download() {
  try {
    const { word } = await import('./files')
    await word(
      redact((s.name || '案件') + ' · 结案归档清单\n' + closeText(s, outline.value, day)),
      '结案归档清单',
    )
    error.value = '已生成清单。'
  } catch {
    error.value = '生成失败，请重试。'
  }
}
</script>
<style scoped>
.tiles {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 12px;
}
.tiles div {
  background: #edf7f4;
  border-radius: 12px;
  padding: 16px;
}
.tiles strong {
  display: block;
  font-size: 22px;
  margin: 8px 0;
}
progress {
  width: 100%;
  accent-color: #087361;
  height: 12px;
}
.check {
  display: block;
  margin: 12px 0;
}
.warn,
mark {
  background: #fff2d6;
  color: #854013;
  padding: 6px 10px;
  border-radius: 6px;
}
.basis {
  white-space: pre-wrap;
}
</style>
