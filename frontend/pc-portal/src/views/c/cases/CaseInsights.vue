<template>
  <main class="insights">
    <nav>
      <router-link to="/cases">← 案例检索</router-link> / 案例深度分析　<router-link
        :to="{ path: '/case-analytics', query: { cause: seed?.causeName } }"
        >查看全库统计 →</router-link
      >
    </nav>
    <p v-if="error" role="alert">{{ error }} <button @click="seed ? more() : init()">重试</button></p>
    <p v-if="busy && !pages" role="status">正在读取案例样本…</p>
    <template v-if="seed">
      <section>
        <div class="bar">
          <button @click="progressPanel?.scrollIntoView({ block: 'start' })">{{ saved ? '查看已保存进度 ↓' : '跳到研究进度 ↓' }}</button>
          <strong>研究基准 · {{ seed.causeName || '未标案由' }} · {{ seed.caseYear || '年份不详' }}</strong>
          <router-link :to="'/cases?open=' + seed.id">查看案例详情 ↗</router-link>
        </div>
        <h1>{{ title(seed) }}</h1>
        <div class="bar">
          <button v-if="!isDemo(seed)" :disabled="included.has(String(seed.id))" @click="append([seed])">
            {{ included.has(String(seed.id)) ? '基准案例已加入' : '加入基准案例' }}
          </button>
          <SearchReport />
        </div>
        <aside v-if="refs.length" class="refs">
          <h3>关联法条与引用案例</h3>
          <p>按基准案例的依据栏匹配，最多展示 40 条。请核实适用版本。</p>
          <div v-for="(r, i) in refs" :key="i" class="bar">
            <router-link
              v-if="r.regulationId"
              target="_blank"
              :to="{ path: '/regulations', query: { law: r.regulationId, article: r.articleNo } }"
              >《{{ r.lawTitle }}》{{ r.articleNo }} ·
              {{ r.matched ? '查看条文' : '核对版本' }} ↗</router-link
            >
            <span v-else>《{{ r.lawTitle }}》{{ r.articleNo }} · 未匹配</span>
            <button :disabled="busy" :aria-pressed="citation === cite(r)" @click="switchSample(cite(r))">
              按此条推荐
            </button>
            <router-link v-if="r.regulationId" target="_blank"
              :to="{ path: '/law-timeline', query: { id: r.regulationId, date: draft.date || undefined } }">
              核验法规版本 ↗
            </router-link>
            <router-link
              target="_blank"
              :to="{ path: '/cases', query: { lawArticle: '《' + r.lawTitle + '》' + r.articleNo } }"
              >检索引用此条的案例 ↗</router-link
            >
          </div>
        </aside>
        <p v-if="refError">关联条文读取失败，可在关联依据中查看原文。</p>
        <details v-for="[key, body] in sections" :key="key">
          <summary>{{ key }}</summary>
          <p>{{ body }}</p>
        </details>
        <template v-if="procedure.length">
          <h3>审级与案号索引</h3>
          <ol>
            <li v-for="step in procedure" :key="step.entry">
              <b>{{ step.stage }}</b>　{{ step.entry }}
              <blockquote v-if="step.quote">{{ step.quote }}</blockquote>
            </li>
          </ol>
        </template>
        <h3>结果表述与原句</h3>
        <p v-if="!hits.length">未识别到明确表述，请直接核对原文。</p>
        <blockquote v-for="h in hits" :key="h.label">
          <b>{{ h.label }} · {{ h.from }}</b
          ><br />{{ h.quote }}
        </blockquote>
      </section>
      <section ref="progressPanel" class="progress-panel">
        <div class="bar">
          <h2>研究进度</h2>
          <button :disabled="busy || saving || !loaded" @click="remember">{{ saving ? '正在保存…' : '保存研究进度' }}</button>
        </div>
        <p>每个基准案可手动保存一份。保留本标签页的样本、筛选、两院对照和勾选。切换账号会清除，使用共享设备请主动删除。报告可在“检索报告”中另存到个人账号或导出。</p>
        <div v-if="saved" class="bar">
          <span>{{ saved.scope }} · {{ saved.loaded }} / {{ saved.total }} 篇 · {{ new Date(saved.saved).toLocaleString() }}</span>
          <button :disabled="busy || saving" @click="resume">恢复研究进度</button>
          <button :disabled="busy || saving" @click="forget">删除进度</button>
        </div>
        <p v-if="notice" class="refs" role="status">{{ notice }}</p>
        <p v-if="restoredAt">包含 {{ new Date(restoredAt).toLocaleString() }} 保存的样本，仅复核总数和首尾批次编号。中间批次及正文可能变化，请逐案核实。
          <button :disabled="busy || saving" @click="init">重新读取最新样本</button>
        </p>
      </section>
      <section>
        <div class="bar">
          <h2>裁判结果表述统计</h2>
          <select v-model="year" aria-label="样本年份">
            <option value="">全部年份</option>
            <option v-for="y in years" :key="y">{{ y }}</option>
          </select>
        </div>
        <button v-if="citation" :disabled="busy" @click="switchSample('')">恢复原样本</button>
        <button v-if="hasMore" :disabled="busy" @click="more()">
          扩大样本（再读最多 60 篇）
        </button>
        <button v-if="hasMore && !busy" @click="more(true)">连续读取至末页</button>
        <button v-if="scanning" :disabled="stopping" @click="stopping = true">
          {{ stopping ? '本批完成后停止' : '停止连续读取' }}
        </button>
        <p v-if="pages" role="status">已读取 {{ loaded }} / {{ total }} 篇 · 已去重并排除基准案 {{ ranked.length }} 篇可分析</p>
        <p>{{ scope }}。已排除基准案例、已撤下记录和重复编号。</p>
        <div class="chart">
          <button
            v-for="[key, n] in counts(sample)"
            :key="key"
            :aria-pressed="filter === key"
            @click="filter = filter === key ? '' : key"
          >
            <span>{{ key }}</span><i><em :style="{ width: (n / sample.length) * 100 + '%' }"></em></i
            ><b>{{ n }} 篇</b>
          </button>
        </div>
        <p>
          点选分类查看原句，再点取消。每篇在同类中只计一次，多类可重叠。按结果栏、正文结果段、摘要、正文的顺序，取首个命中来源。可能包含当事人请求或不同审级表述，不能据此判断终审结论或胜诉率。
        </p>
      </section>
      <section>
        <div class="bar">
          <h2>相似案例推荐 · {{ filtered.length }} 篇</h2>
          <button :disabled="!filtered.length || writing" @click="word">
            {{ writing ? '生成中…' : '导出 Word 报告' }}
          </button>
          <button :disabled="!filtered.length" @click="save()">导出研究摘录</button>
        </div>
        <p>
          在已读样本内排序。案情与要点的相邻双字词频余弦相似度占 70 分，同案由加 10 分，依据栏有相同法条文本加
          20 分。排序分仅用于比较。
        </p>
        <aside class="refs">
          <h3>观点原句对照</h3>
          <label>争议词 <input v-model.trim="term" maxlength="40" placeholder="例如 劳动关系" /></label>
          <button v-if="term" @click="term = ''">清除争议词</button>
          <p>仅匹配要点栏，每篇列出首个命中句。要点可能含典型意义或办理意见，请核对原文。</p>
          <details v-if="term" ref="courtPanel" class="court-compare">
            <summary>法院观点对照 · {{ courts.length }} 家有署名的法院</summary>
            <p>仅比较命中争议词的要点原句。词语方向不同可能源于事实、审级或引用对象不同，不能据此认定裁判分歧。</p>
            <div class="pair">
              <div v-for="(group, i) in comparison.sides" :key="i">
                <select v-model="chosen[i]" :aria-label="'对照法院' + (i + 1)">
                  <option value="">请选择法院</option>
                  <option v-for="[name, n] in courts" :key="name" :value="name" :disabled="chosen[1-i] === name">{{ name }}（{{ n }}）</option>
                </select>
                <p v-if="chosen[i]">命中 {{ group.length }} 篇</p>
                <blockquote v-for="x in group.slice(0, 3)" :key="x.r.id">
                  <router-link :to="'/cases?open=' + x.r.id" target="_blank">{{ title(x.r) }} ↗</router-link>
                  <p>{{ x.quote }}</p>
                </blockquote>
              </div>
            </div>
            <template v-if="chosen.every(Boolean)">
              <p v-if="!comparison.contrasts.length">未识别成对的相反措辞，仍需逐案核实。</p>
              <div v-for="pair in comparison.contrasts" :key="pair[0].topic + pair[0].side">
                <b>待核措辞 · {{ pair[0].text }} / {{ pair[1].text }}</b>
                <blockquote v-for="h in pair" :key="h.row.r.id">
                  <router-link :to="'/cases?open=' + h.row.r.id" target="_blank">{{ h.row.r.courtName }} ↗</router-link>
                  <p>{{ h.row.quote }}</p>
                </blockquote>
              </div>
              <button @click="save(true)">导出两院全部命中原句</button>
            </template>
            <p>每院预览排序前 3 篇，另列每组相反措辞的首个样本。缺少法院名的记录不参与分组。</p>
          </details>
          <blockquote v-if="term">基准案例 · {{ focusQuote(seed, term) || '要点栏未命中' }}</blockquote>
          <div class="bar">
            <button :disabled="!available.length" @click="picked = available">全选当前展示</button>
            <button :disabled="!picked.length" @click="picked = []">取消勾选</button>
            <button :disabled="!picked.length" @click="append(picked)">批量加入检索报告（{{ picked.length }}）</button>
            <SearchReport />
          </div>
          <p role="status">已加入的案例自动跳过。切换筛选范围会清除勾选，报告材料保留。</p>
        </aside>
        <button v-if="filter" @click="filter = ''">{{ filter }} ×</button>
        <p v-if="!busy && !filtered.length">没有匹配样本，请调整筛选或返回检索选择其他案例。</p>
        <article v-for="x in visibleRows" :key="x.r.id">
          <label v-if="!isDemo(x.r)" class="pick">
            <input type="checkbox" v-model="picked" :value="x.r" :disabled="included.has(String(x.r.id))" />
            {{ included.has(String(x.r.id)) ? '已加入检索报告' : '选入报告' }}
          </label>
          <blockquote v-if="x.quote">要点原句 · {{ x.quote }}</blockquote>
          <strong>排序分 {{ x.score }}　·　{{ x.r.caseYear || '年份不详' }}　{{ x.r.courtName }}</strong>
          <h3>
            <router-link :to="'/cases?open=' + x.r.id" target="_blank">{{ title(x.r) }} ↗</router-link>
          </h3>
          <p>
            文本相似度 {{ x.match }}% · {{ x.same ? '同案由' : '案由不同或缺失' }} ·
            {{ x.shared.length ? '共同引用 ' + x.shared.join('、') : '未匹配到共同法条' }}
          </p>
          <blockquote v-for="h in x.hits" :key="h.label">
            <b>{{ h.label }} · {{ h.from }}</b
            ><br />{{ h.quote }}
          </blockquote>
          <p v-if="!x.hits.length">未识别结果表述</p>
          <details>
            <summary>对照两案要点与依据</summary>
            <div class="pair">
              <div v-for="r in [seed, x.r]" :key="r.id">
                <b>{{ r === seed ? '基准案例' : '推荐案例' }}</b>
                <p>{{ r.focusPoints || r.abstractText || '未收录要点' }}</p>
                <p>{{ r.judgmentBasis || '未列明依据' }}</p>
              </div>
            </div>
          </details>
          <div class="bar">
            <router-link :to="'/case-insights?id=' + x.r.id">以此案重新分析</router-link>
            <router-link :to="'/studio?example=' + x.r.id">加入类案对比 →</router-link>
          </div>
        </article>
        <button v-if="filtered.length > limit" @click="limit += 8">显示更多推荐</button>
      </section>
    </template>
  </main>
</template>
<script setup>
import { nextTick, onUnmounted, computed, watch, ref, shallowRef } from 'vue'
import { useUserStore } from '@/store/user'
import { listSessions, removeSession, saveSession, readSession, matchesSample, pageIds, publicRow, ownerOf } from '@/utils/researchSession'
import { useRoute } from 'vue-router'
import { caseApi, regulationApi } from '@/api'
import { buildDocx, downloadBlob } from '@/utils/docx'
import { ElMessage } from 'element-plus'
const writing = ref(false),
  refs = ref([]),
  refError = ref(false)
import SearchReport from '@/components/SearchReport.vue'
import { useSearchReport } from '@/store/searchReport'
import { batchEntries } from '@/utils/searchReport'
import { isDemo } from '@/utils/caseSource'
import { focusQuote, focusMatches, title, compareCourts, mergeRanked, signals, counts, report, stages } from '@/utils/caseInsights'
const route = useRoute(),
  seed = shallowRef(null),
  ranked = shallowRef([]),
  loaded = ref(0),
  scanning = ref(false),
  stopping = ref(false),
  pages = ref(0),
  total = ref(0),
  busy = ref(false),
  error = ref(''),
  filter = ref(''),
  year = ref(''),
  limit = ref(8)
const sections = computed(() =>
  [
    ['案情摘要', seed.value.abstractText],
    ['争议焦点与要点', seed.value.focusPoints],
    ['关联依据', seed.value.judgmentBasis],
    ['收录结果', seed.value.judgmentResult],
  ].filter((x) => x[1]),
)
const procedure = computed(() => stages(seed.value))
const hits = computed(() => signals(seed.value))
const hasMore = computed(() => loaded.value < total.value)
const years = computed(() =>
  [...new Set(ranked.value.map((x) => x.r.caseYear).filter(Boolean))].sort().reverse(),
)
const sample = computed(() => ranked.value.filter((x) => !year.value || String(x.r.caseYear) === year.value))
const classified = computed(() =>
  sample.value.filter(
    (x) => !filter.value || x.label === filter.value || x.hits.some((h) => h.label === filter.value),
  ),
)
const draft = useSearchReport()
const term = ref('')
const citation = ref('')
const picked = shallowRef([])
const filtered = computed(() => focusMatches(classified.value, term.value))
const chosen = ref(['', ''])
const courts = computed(() => {
  const counts = new Map()
  for (const { r } of filtered.value) {
    if (r.courtName?.trim() && r.courtName.includes('法院')) counts.set(r.courtName, (counts.get(r.courtName) || 0) + 1)
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh'))
})
const comparison = computed(() => compareCourts(filtered.value, ...chosen.value))
const visibleRows = computed(() => filtered.value.slice(0, limit.value))
const included = computed(() => new Set(draft.items.map(e => e.key).filter(k => k.startsWith('case:')).map(k => k.slice(5))))
const available = computed(() => visibleRows.value.map(x => x.r).filter(r => !isDemo(r) && !included.value.has(String(r.id))))
function append(records) {
  const added = batchEntries(draft.items, records)
  draft.items.push(...added)
  picked.value = picked.value.filter(r => !included.value.has(String(r.id)))
  ElMessage.success('已加入 ' + added.length + ' 篇案例')
}
const cite = r => '《' + r.lawTitle + '》' + r.articleNo
function switchSample(value) {
  if (busy.value || value === citation.value) return
  restoredAt.value = 0
  first.value = last.value = notice.value = ''
  citation.value = value
  pages.value = total.value = 0
  ranked.value = []
  loaded.value = 0
  year.value = filter.value = term.value = ''
  more()
}
const query = computed(() =>
  citation.value ? { lawArticle: citation.value } :
  seed.value?.causeName ? { causeName: seed.value.causeName } : { keyword: title(seed.value).slice(0, 12) },
)
const scope = computed(
  () =>
    (citation.value ? '法条筛选' : seed.value.causeName ? '案由筛选' : '关键词筛选') +
    '「' +
    Object.values(query.value)[0] +
    '」共 ' +
    total.value +
    (restoredAt.value ? ' 篇（含恢复样本 ' + new Date(restoredAt.value).toLocaleString() + '），已读取前 ' : ' 篇，已读取前 ') +
    loaded.value +
    ' 篇，' +
    (year.value || '全部年份') +
    ' 样本 ' +
    sample.value.length +
    ' 篇',
)
watch(year, () => (filter.value = ''))
watch([year, filter, term, citation, seed], () => {
  chosen.value = ['', '']
  picked.value = []
  limit.value = 8
})
const user = useUserStore()
const progressPanel = ref(null)
const courtPanel = ref(null)
const saved = ref(null)
const notice = ref('')
const saving = ref(false)
const restoredAt = ref(0)
const first = ref('')
const last = ref('')
const owner = computed(() => ownerOf(user))
function lookup() {
  saved.value = null
  if (!owner.value) return
  try {
    saved.value = listSessions(sessionStorage, owner.value).find(e => String(e.id) === String(route.query.id))
  } catch { notice.value = '浏览器未允许使用会话存储。' }
}
function forget() {
  if (!window.confirm('删除已保存的进度？当前分析将保留。')) return
  try {
    removeSession(sessionStorage, saved.value.id)
    saved.value = null
    notice.value = '已删除保存的进度。'
  } catch { notice.value = '删除失败，请检查浏览器存储权限。' }
}
async function remember() {
  if (busy.value || saving.value || !loaded.value) return
  if (!owner.value) { notice.value = '账号信息尚未就绪，请稍后重试。'; return }
  if (saved.value && !window.confirm('覆盖此基准案之前保存的进度？')) return
  const token = serial
  saving.value = true
  try {
    const meta = { id: seed.value.id, name: title(seed.value), scope: Object.values(query.value)[0],
      loaded: loaded.value, total: total.value, account: owner.value }
    const state = {
      base: publicRow(seed.value), first: first.value, last: last.value, pages: pages.value,
      year: year.value, filter: filter.value, term: term.value, citation: citation.value,
      limit: limit.value, selected: picked.value.map(r => String(r.id)), chosen: chosen.value,
      ranked: ranked.value.map(x => ({ ...x, r: publicRow(x.r) })),
      originalTime: restoredAt.value, compareOpen: !!courtPanel.value?.open,
    }
    const ok = await saveSession(sessionStorage, meta, state,
      () => token === serial && meta.account === owner.value && meta.scope === Object.values(query.value)[0])
    if (ok) {
      lookup()
      notice.value = '已保存 ' + meta.loaded + ' 篇的研究进度。刷新后可从这里恢复。'
    }
  } catch {
    if (token === serial) notice.value = '未能保存，请检查浏览器存储权限或剩余空间。原有进度未覆盖。'
  } finally { if (token === serial) saving.value = false }
}
async function resume() {
  if (busy.value || saving.value) return
  const token = serial
  busy.value = true
  notice.value = '正在核对保存的检索范围…'
  try {
    const state = await readSession(sessionStorage, seed.value.id, owner.value)
    if (token !== serial) return
    const params = state.citation ? { lawArticle: state.citation } :
      seed.value.causeName ? { causeName: seed.value.causeName } : { keyword: title(seed.value).slice(0, 12) }
    const read = page => caseApi.search({ ...params, page, size: 60 })
    const head = await read(1)
    if (token !== serial) return
    const tail = state.pages === 1 ? head : await read(state.pages)
    if (token !== serial) return
    if (!matchesSample(state, seed.value, head, tail)) {
      notice.value = '基准案或样本范围已变化，未恢复旧进度。请重新读取并保存。'
      return
    }
    citation.value = state.citation
    ranked.value = state.ranked
    pages.value = state.pages
    total.value = state.total
    loaded.value = state.loaded
    first.value = state.first
    last.value = state.last
    year.value = state.year
    term.value = state.term
    await nextTick()
    if (token !== serial) return
    filter.value = state.filter
    await nextTick()
    if (token !== serial) return
    chosen.value = state.chosen
    if (courtPanel.value) courtPanel.value.open = !!state.compareOpen
    limit.value = state.limit
    const ids = new Set(state.selected)
    picked.value = available.value.filter(r => ids.has(String(r.id)))
    restoredAt.value = state.originalTime || state.saved
    error.value = ''
    notice.value = '已恢复 ' + state.loaded + ' 篇的研究进度，勾选 ' + picked.value.length + ' 篇。'
  } catch {
    if (token === serial) notice.value = '进度读取或联网核对失败，请重试。若记录损坏可删除后重新保存。'
  } finally { if (token === serial) busy.value = false }
}
let serial = 0
onUnmounted(() => { serial++ })
watch(owner, lookup)
watch(() => user.token, () => init())
async function init() {
  const token = ++serial
  saving.value = false
  restoredAt.value = 0
  first.value = last.value = notice.value = ''
  lookup()
  scanning.value = stopping.value = false
  citation.value = term.value = ''
  seed.value = null
  ranked.value = []
  loaded.value = 0
  year.value = filter.value = error.value = ''
  pages.value = total.value = 0
  limit.value = 8
  busy.value = false
  const id = route.query.id
  if (typeof id !== 'string' || !/^[1-9]\d{0,14}$/.test(id)) {
    error.value = '请从案例详情选择研究基准。'
    return
  }
  busy.value = true
  try {
    const data = await caseApi.getById(id)
    if (token !== serial) return
    if (!data || data.retired) throw Error()
    seed.value = data
    refs.value = []
    refError.value = false
    if (data.judgmentBasis)
      regulationApi
        .resolveRefs(data.judgmentBasis.slice(0, 1600))
        .then((list) => {
          if (token === serial) refs.value = list || []
        })
        .catch(() => {
          if (token === serial) refError.value = true
        })
    busy.value = false
    await more()
  } catch {
    if (token === serial) {
      error.value = '案例暂不可用。'
      busy.value = false
    }
  }
}
async function more(continuous = false) {
  if (busy.value) return
  const token = serial
  busy.value = true
  scanning.value = continuous
  stopping.value = false
  error.value = ''
  try {
    do {
      const res = await caseApi.search({ ...query.value, page: pages.value + 1, size: 60 })
      if (token !== serial) return
      if (!res.list.length && loaded.value < res.total) throw Error()
      ranked.value = mergeRanked(ranked.value, seed.value, res.list)
      last.value = pageIds(res.list)
      if (!pages.value) first.value = last.value
      loaded.value += res.list.length
      pages.value++
      total.value = res.total
      if (!res.list.length) break
    } while (continuous && hasMore.value && !stopping.value)
  } catch {
    if (token === serial) error.value = '样本读取失败，已保留完成批次，请重试。'
  } finally {
    if (token === serial) busy.value = scanning.value = false
  }
}
async function word() {
  writing.value = true
  const id = seed.value.id
  try {
    const content = [
      '基准案例：',
      title(seed.value),
      ...sections.value.map(([k, v]) => k + '：\n' + v),
      '类案统计与逐篇核对：',
      excerpt(),
    ].join('\n')
    const blob = await buildDocx('类案研究报告', content)
    downloadBlob(blob, '类案研究报告-' + id + '.docx')
  } catch {
    ElMessage.error('Word 报告生成失败，请重试')
  } finally {
    writing.value = false
  }
}
function excerpt() {
  return report(
    seed.value,
    filtered.value,
    scope.value + (term.value ? '，要点包含「' + term.value + '」；基准要点原句 ' + (focusQuote(seed.value, term.value) || '未命中') : '') + '，导出 ' + (filter.value || '全部分类') + ' ' + filtered.value.length + ' 篇',
  )
}
function save(compare = false) {
  const body = compare ? [
    '法院要点对照 · ' + chosen.value.join(' / '),
    '争议词 ' + term.value + ' · ' + (filter.value || '全部分类'),
    '仅比较原句措辞，不能据此认定裁判分歧。',
    ...comparison.value.contrasts.map(pair => '待核措辞 ' + pair.map(h => h.text + ' #' + h.row.r.id).join(' / ')),
    '基准案例 · ' + title(seed.value) + ' #' + seed.value.id,
    scope.value,
    ...comparison.value.sides.flatMap((group, i) => [
      '', chosen.value[i] + ' · ' + group.length + ' 篇',
      ...group.flatMap(({ r, quote }) => [
        '', title(r) + ' #' + r.id,
        r.source || '未标来源',
        '要点原句 · ' + quote,
      ]),
    ]),
  ].join('\n') : excerpt()
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\ufeff', body], { type: 'text/plain;charset=utf-8' }))
  a.download = (compare ? '法院要点对照-' : '案例研究-') + seed.value.id + '.txt'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
watch(() => route.query.id, init, { immediate: true })
</script>
<style scoped>
.refs {
  background: #f2f8f6;
  padding: 12px;
  border-radius: 10px;
}
.refs .bar {
  border-top: 1px solid #d4e5df;
  padding: 8px 0;
  font-size: 14px;
}
.insights {
  max-width: 940px;
  margin: 24px auto;
  padding: 0 12px;
  color: #233836;
  overflow-wrap: anywhere;
  line-height: 1.6;
}
section {
  background: white;
  border: 1px solid #dce7e3;
  border-radius: 14px;
  padding: clamp(14px, 3vw, 30px);
  margin-top: 18px;
}
h1 {
  font-size: 22px;
}
h2 {
  font-size: 19px;
  margin: 0;
}
h3 {
  font-size: 16px;
  margin: 10px 0;
}
.bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
}
a,
strong,
b,
summary {
  color: #086759;
}
p,
blockquote {
  white-space: pre-wrap;
  font-size: 14px;
  color: #485e5b;
}
summary {
  cursor: pointer;
}
details {
  margin: 12px 0;
}
blockquote {
  margin: 10px 0;
  background: #f3f8f6;
  padding: 12px;
  border-left: 3px solid #85bcaf;
}
.progress-panel { scroll-margin-top: 92px; }
.court-compare select { width: 100%; min-width: 0; }
.court-compare .pair > div { min-width: 0; }
.pick { display: block; margin-bottom: 8px; color: #086759; }
input:not([type=checkbox]) { width: min(100%, 18em); box-sizing: border-box; }
input:not([type=checkbox]),
button,
select {
  border: 1px solid #bdd7cf;
  background: white;
  color: #14584b;
  border-radius: 7px;
  padding: 8px;
  cursor: pointer;
}
button:disabled {
  opacity: 0.5;
}
button:hover,
button[aria-pressed='true'] {
  background: #dcf3ec;
}
.chart button {
  display: grid;
  align-items: center;
  grid-template-columns: 8em 1fr 4em;
  width: 100%;
  text-align: left;
  border-color: transparent;
  gap: 5px;
}
.chart b {
  text-align: right;
}
i,
em {
  display: block;
  background: #e4efeb;
  border-radius: 4px;
  height: 10px;
}
em {
  background: #188476;
}
article {
  border-top: 1px solid #dce7e3;
  padding: 20px 0;
  margin-top: 12px;
}
.pair {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(260px, 100%), 1fr));
  gap: 18px;
  margin-top: 12px;
}
</style>
