<template>
  <section class="time-machine" :class="{ standalone: !embedded }">
    <div class="heading">
      <h2>法律时光机</h2>
      <router-link v-if="!embedded" to="/regulations">返回法规库</router-link>
    </div>
    <p>输入法规名称，按案涉日期查找版本。可另选一天，比较两个日期对应的收录版本。</p>
    <form @submit.prevent="lookup">
      <label class="name"
        >法规名称<input
          v-model="name"
          maxlength="100"
          placeholder="法规全名或简称，例如公司法"
          required
          aria-label="法规名称"
          @input="clear"
      /></label>
      <label>核对日期<input type="date" v-model="date" required aria-label="核对日期" /></label>
      <label>对比日期（可选）<input type="date" v-model="other" aria-label="对比日期" /></label>
      <button class="primary" :disabled="busy">查看版本</button>
    </form>
    <p role="status">{{ busy ? '正在查询…' : message }}</p>
    <div class="choices" v-if="choices.length">
      <button
        v-for="r in choices"
        :key="r.id"
        :disabled="busy"
        @click="choose(r.id)"
        :aria-pressed="versions.some((x) => x.id === r.id)"
      >
        {{ r.title }} · {{ r.issuer?.startsWith('#') ? '机关待核 ' + r.issuer : r.issuer || r.lawType }} ·
        {{ r.editions }} 版
      </button>
    </div>
    <template v-if="versions.length">
      <div class="heading">
        <h3>{{ versions[0].title }}</h3>
        <div class="tools">
          <slot :law="versions[0]" />
          <button @click="download" :disabled="!validDay(date) || (!!other && !validDay(other))">
            导出核验单
          </button>
          <router-link
            v-if="validDay(date)"
            :to="{ path: '/law-timeline', query: { id: versions[0].id, date, other: other || undefined } }"
            target="_blank"
            >打开查询链接 ↗</router-link
          >
        </div>
      </div>
      <p class="notice">{{ caution }}</p>
      <div class="results">
        <article v-for="{ day, result, index } in results" :key="index">
          <span>{{ index ? '对比日' : '核对日' }} · {{ day }}</span>
          <strong>{{ result.message }}</strong>
          <template v-if="result.candidate">
            <router-link :to="read(result.candidate)" target="_blank"
              >{{ result.candidate.publishDate }} 公布版 ↗</router-link
            >
            <p>施行 {{ result.candidate.effectiveDate }} · {{ result.candidate.articleCount }} 条编号正文</p>
            <p v-for="flag in result.candidate.flags" :key="flag" class="warn">{{ flag }}</p>
          </template>
          <p v-for="note in result.notes" :key="note" class="warn">{{ note }}</p>
        </article>
      </div>
      <p v-if="comparison" class="compare">{{ comparison }}</p>
      <section v-if="range" aria-label="区间变动清单">
        <h3>区间变动清单</h3>
        <p>{{ range.summary }}</p>
        <p class="warn" v-if="range.note">{{ range.note }}</p>
        <ol v-if="range.events.length">
          <li v-for="event in range.events" :key="event.row.id + '-' + event.day">
            <div class="tools">
              <strong>{{ event.day }} · {{ event.label }}</strong>
              <router-link :to="read(event.row)" target="_blank">
                {{ event.row.publishDate || '公布日期待核' }} 版正文 ↗
              </router-link>
              <button @click="inspect(event)">对比前一天与当日</button>
            </div>
            <p v-if="event.row.flags.length" class="warn">{{ event.row.flags.join('。') }}</p>
          </li>
        </ol>
        <p v-else>未检出日期节点，仍需查阅修订与废止决定。</p>
      </section>
      <EditionCompare v-if="pair" :key="pair.id + '-' + pair.editions[0].id" :law="pair" paired />
      <h3>版本时间线 · {{ versions.length }} 版</h3>
      <p>按施行日期从新到旧排列。库内标记反映当前收录信息，不能直接推断历史效力。</p>
      <ol>
        <li v-for="row in items" :key="row.id">
          <div class="heading">
            <strong
              >{{ row.lawType === '国际条约' ? '国际生效' : '施行' }}
              {{ row.effectiveDate || '待核' }}</strong
            >
            <span>公布 {{ row.publishDate || '待核' }}</span>
          </div>
          <p>
            {{ row.issuingAuthority || '发布机关待核' }} · {{ row.lawType }} ·
            {{ row.articleCount }} 条编号正文
          </p>
          <p>
            库内标记　{{
              [row.editionLabel, row.status]
                .filter(Boolean)
                .filter((x, i, a) => a.indexOf(x) === i)
                .join(' · ') || '待核'
            }}
          </p>
          <div class="tools">
            <span class="pill" v-for="entry in phases(row.id)" :key="entry">{{ entry }}</span>
          </div>
          <p v-if="row.flags.length" class="warn">{{ row.flags.join('。') }}</p>
          <div class="tools">
            <router-link :to="read(row)" target="_blank">查看该版正文 ↗</router-link>
            <a v-if="row.source" :href="row.source.href" target="_blank" rel="noopener noreferrer"
              >核对来源（{{ row.source.host }}）↗</a
            >
            <button v-if="validDay(row.effectiveDate)" @click="date = row.effectiveDate">按此日核对</button>
          </div>
        </li>
      </ol>
    </template>
  </section>
</template>
<script setup>
import { computed, ref, watch } from 'vue'
import EditionCompare from './EditionCompare.vue'
import { useRoute } from 'vue-router'
import { regulationApi } from '@/api'
import { validDay, evaluate, milestones, caution, reportText } from '@/utils/lawTimeline'
const props = defineProps({ embedded: Boolean })
const emit = defineEmits(['law'])
const route = useRoute()
const name = ref(''),
  date = ref(new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10)),
  other = ref('')
const versions = ref([]),
  choices = ref([]),
  busy = ref(false),
  message = ref('')
let ticket = 0
function resetRows() {
  versions.value = []
  emit('law', null)
}
function clear() {
  ticket++
  busy.value = false
  choices.value = []
  message.value = ''
  resetRows()
}
async function choose(id) {
  const run = ++ticket
  busy.value = true
  resetRows()
  try {
    const rows = await regulationApi.timeline({ id })
    if (run !== ticket) return
    versions.value = rows
    name.value = rows[0].title
    if (!choices.value.length) message.value = ''
    emit('law', rows[0])
  } catch {
    if (run === ticket) message.value = '未能读取版本，请重新选择法规。'
  } finally {
    if (run === ticket) busy.value = false
  }
}
async function lookup() {
  const word = name.value.replace(/[《》]/g, '').trim()
  clear()
  if (!word) {
    message.value = '请输入法规名称'
    return
  }
  const run = ++ticket
  busy.value = true
  try {
    const list = await regulationApi.timeline({ keyword: word })
    if (run !== ticket) return
    const exact = list.filter((r) => r.title === word)
    const hits = exact.length ? exact : list.filter((r) => r.title === '中华人民共和国' + word)
    if (hits.length === 1) {
      await choose(hits[0].id)
      return
    }
    choices.value = list.slice(0, 50)
    message.value = !list.length
      ? '未找到匹配法规'
      : list.length > 50
        ? '仅显示前 50 组，请补充全名或选择法规。'
        : '请选择法规并核对发布机关。'
  } catch {
    if (run === ticket) message.value = '查询失败，请重试。'
  } finally {
    if (run === ticket) busy.value = false
  }
}
defineExpose({
  search(title) {
    name.value = title
    return lookup()
  },
})
watch(
  () => route.fullPath,
  () => {
    if (props.embedded) return
    clear()
    const { id, date: d, other: b } = route.query
    if (d !== undefined) date.value = validDay(d) ? d : ''
    other.value = validDay(b) ? b : ''
    if (typeof id === 'string' && /^[1-9]\d{0,14}$/.test(id)) choose(id)
    else if (id !== undefined) message.value = '法规编号无效，请重新搜索。'
  },
  { immediate: true },
)
const results = computed(() =>
  (other.value ? [date.value, other.value] : [date.value]).map((day, index) => ({
    day,
    index,
    result: evaluate(versions.value, day),
  })),
)
const items = computed(() => results.value[0].result.items)
const range = computed(() => milestones(items.value, date.value, other.value))
function inspect(event) {
  date.value = event.previous
  other.value = event.day
}
function phases(id) {
  return results.value.flatMap(({ index, result }) => {
    const item = result.items.find((x) => x.id === id)
    return item
      ? [(index ? '对比日' : '核对日') + ' · ' + (result.candidate?.id === id ? '优先核对' : item.phase)]
      : []
  })
}
const pair = computed(() => {
  const [a, b] = results.value.map((x) => x.result.candidate)
  return a && b && a.id !== b.id ? { ...a, editions: [b] } : null
})
const comparison = computed(() => {
  const [a, b] = results.value.map((x) => x.result.candidate)
  if (!other.value) return ''
  if (!a || !b) return '至少一个日期缺少唯一候选，需分别核对。'
  return a.id === b.id ? '两个日期对应同一收录版本。' : '两个日期对应不同收录版本。'
})
const read = (row) => ({ path: '/regulations', query: { law: row.id } })
function download() {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([reportText(versions.value[0].title, results.value)], { type: 'text/plain;charset=utf-8' }),
  )
  a.download = '法规核验单-' + date.value + '.txt'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
</script>
<style scoped>
.time-machine {
  color: #213e39;
  overflow-wrap: anywhere;
  line-height: 1.6;
  min-width: 0;
}
.standalone {
  max-width: 1020px;
  margin: 22px auto;
  padding: 0 18px;
}
h2,
h3,
p {
  margin: 8px 0;
}
h2 {
  font-size: 24px;
}
h3 {
  font-size: 18px;
}
p {
  font-size: 14px;
  color: #536a65;
}
form,
.tools,
.heading,
.choices {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}
.heading {
  justify-content: space-between;
}
form {
  align-items: flex-end;
  margin: 18px 0;
}
label {
  display: grid;
  gap: 5px;
  font-size: 14px;
  min-width: 0;
  flex: 1 1 165px;
}
.name {
  flex: 2 1 245px;
}
input,
button {
  font: inherit;
  font-size: 14px;
  border-radius: 7px;
  border: 1px solid #cbded9;
  padding: 9px 12px;
  min-width: 0;
  box-sizing: border-box;
  background: white;
  color: inherit;
  max-width: 100%;
}
button {
  cursor: pointer;
  color: #086c5b;
}
button:disabled {
  opacity: 0.55;
}
.primary,
button[aria-pressed='true'] {
  background: #086c5b;
  color: white;
}
a {
  color: #006953;
  text-decoration: underline;
  text-underline-offset: 3px;
}
.notice,
.compare {
  padding: 10px 14px;
  border-left: 3px solid #318573;
  background: #ebf6f2;
}
.results {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(270px, 100%), 1fr));
  gap: 14px;
  margin: 18px 0;
}
article,
li {
  background: white;
  padding: 16px;
  border: 1px solid #d5e4df;
  border-radius: 10px;
}
article strong {
  display: block;
  margin: 6px 0;
  font-size: 17px;
}
.warn {
  color: #89531a;
}
ol {
  list-style: none;
  border-left: 2px solid #bbdcd2;
  margin: 16px 0 16px 6px;
  padding-left: 18px;
}
li {
  position: relative;
  margin-bottom: 16px;
}
li:before {
  content: '';
  position: absolute;
  left: -26px;
  top: 22px;
  border-radius: 50%;
  width: 12px;
  height: 12px;
  background: #087561;
}
.pill {
  font-size: 13px;
  padding: 3px 9px;
  background: #e4f4ee;
  color: #126652;
  border-radius: 6px;
}
@media (max-width: 560px) {
  form label,
  form button {
    flex-basis: 100%;
  }
  .tools {
    font-size: 14px;
  }
  .standalone {
    padding: 0 10px;
  }
}
</style>
