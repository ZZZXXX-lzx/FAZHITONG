<template>
  <main class="studio" :key="generation">
    <header>
      <div>
        <small>法智通　/　专业工具</small>
        <h1>办案工作台</h1>
        <p>材料保留在本页。关闭前请导出加密档案，原件另行保存。</p>
      </div>
      <div class="counts">
        <div
          v-for="[n, t] in [
            [s.selected.length, '类案'],
            [s.files.length, '证据'],
            [s.tasks.filter((x) => !finished(x)).length, '待办'],
          ]"
          :key="t"
        >
          <b>{{ n }}</b>{{ t }}
        </div>
      </div>
    </header>
    <div v-if="urgent.length" class="row">
      <mark
        >逾期 {{ urgent.filter((t) => deadline(t, day) === '已逾期').length }} · 今日到期
        {{ urgent.filter((t) => deadline(t, day) === '今日到期').length }} · 三天内
        {{ urgent.filter((t) => deadline(t, day) === '三天内到期').length }}</mark
      ><button @click="open('progress')">查看期限提醒</button>
    </div>
    <nav aria-label="专业工具">
      <button v-for="(name, key) in tabs" :key="key" :aria-pressed="tab === key" @click="open(key)">
        {{ name }}{{ key === 'laws' && updates ? ' · ' + updates : '' }}
      </button>
    </nav>
    <div class="row topic">
      <input
        v-model="s.name"
        placeholder="输入本次研究或案件名称"
        maxlength="100"
        aria-label="案件名称"
      /><button @click="open('export')">导出 / 恢复</button>
    </div>
    <p v-if="notice" role="status">{{ notice }}</p>
    <div v-show="tab === 'study'">
      <Research
        :s="s"
        :initial="generation ? '' : String(route.query.example || '')"
        @report="output('类案研究')"
      />
    </div>
    <div v-show="tab === 'laws'"><Laws :active="tab === 'laws'" @count="updates = $event" /></div>
    <div v-show="tab === 'files'">
      <Materials :s="s" @report="output('证据目录')" @deal="open('contract')" />
    </div>
    <ProgressBoard v-if="tab === 'progress'" :s="s" :day="day" @open="open" />
    <CaseAnalysis v-if="tab === 'analysis'" :s="s" @files="open('files')" @report="output('办案分析')" />
    <div v-show="tab === 'assist'"><Assistant :s="s" /></div>
    <div v-show="tab === 'work'"><Practice :day="day" :s="s" /></div>
    <div v-show="tab === 'contract'"><Contract :s="s" /></div>
    <div v-show="tab === 'team'"><Collaboration :s="s" /></div>
    <div v-if="tab === 'export'">
      <section>
        <h2>加密档案</h2>
        <p>
          包含选中案例、已提取的材料文字、合同、工作记录与草稿。不含原始附件、临时输入和浏览器关注列表。请妥善保存口令，遗失无法找回。
        </p>
        <div class="row">
          <input
            type="password"
            autocomplete="new-password"
            v-model="password"
            placeholder="档案口令，至少 10 位"
            aria-label="档案口令"
          />
          <button :disabled="saving" @click="backup()">加密下载</button>
          <label class="pick"
            >从文件恢复<input hidden type="file" accept=".fzt" :disabled="saving" @change="restore"
          /></label>
        </div>
        <p role="status">{{ archiveMessage }}</p>
      </section>
      <section>
        <h2>报告与交接</h2>
        <div class="row">
          <label v-for="section in sections" :key="section"
            ><input type="checkbox" :value="section" v-model="choice" /> {{ section }}</label
          >
        </div>
        <p>以下报告和原文另存为普通文件。导出前请核对是否包含未遮盖的敏感信息。</p>
        <div class="row">
          <label><input v-model="mask" type="checkbox" /> 遮盖常见号码与邮箱</label>
          <button class="primary" @click="download('word')" :disabled="!choice.length">导出 Word</button>
          <button @click="print" :disabled="!choice.length">打印 / 存为 PDF</button>
          <button @click="download('zip')" :disabled="!s.selected.length">批量导出所选案例</button>
        </div>
        <p role="status">{{ exportMessage }}</p>
        <pre class="paper">{{ text }}</pre>
      </section>
    </div>
  </main>
</template>
<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, onBeforeRouteLeave } from 'vue-router'
import { contractApi, matterApi } from '@/api'
import { useUserStore } from '@/store/user'
import { seal, unseal } from './vault'
import { report } from './report'
import { redact } from './core'
import Collaboration from './Collaboration.vue'
import Research from './Research.vue'
import Materials from './Materials.vue'
import { validWorkflow } from './workflow'
import ProgressBoard from './ProgressBoard.vue'
import { dayKey, finished, reminders, deadline, validProgress } from './progress'
import CaseAnalysis from './CaseAnalysis.vue'
import Assistant from './Assistant.vue'
import Practice from './Practice.vue'
import Laws from './Laws.vue'
import Contract from './Contract.vue'
const route = useRoute(),
  user = useUserStore()
const empty = () => ({
  name: '',
  facts: '',
  notes: '',
  review: '',
  questions: '',
  clients: '',
  parties: '',
  handover: '',
  scene: '',
  selected: [],
  files: [],
  contracts: [],
  tasks: [],
  hours: [],
  drafts: [],
})
const generation = ref(0),
  s = ref(empty()),
  updates = ref(0),
  notice = ref(''),
  dirty = ref(false)
const day = ref(dayKey())
const urgent = computed(() => reminders(s.value.tasks, day.value))
const refreshDay = () => {
  day.value = dayKey()
}
const timer = setInterval(refreshDay, 30000)
onMounted(() => window.addEventListener('focus', refreshDay))
onUnmounted(() => {
  clearInterval(timer)
  window.removeEventListener('focus', refreshDay)
})
const tabs = {
  study: '类案研究',
  laws: '法规追踪',
  files: '卷宗证据',
  analysis: '办案分析',
  progress: '进度与结案',
  assist: '庭审与维权',
  work: '工时与交接',
  contract: '合同审阅',
  team: '协作审批',
  export: '报告归档',
}
const tab = ref(Object.hasOwn(tabs, route.query.tab) ? route.query.tab : 'study')
const sections = ['类案研究', '证据目录', '办案分析', '庭审准备', '工时交接', '合同检查']
const password = ref(''),
  saving = ref(false),
  mask = ref(true),
  choice = ref([sections[0]]),
  archiveMessage = ref(''),
  exportMessage = ref('')
function open(key) {
  tab.value = key
  window.scrollTo(0, 0)
}
function output(section) {
  choice.value = [section]
  open('export')
}
const text = computed(() => {
  const r = report(s.value, choice.value)
  return mask.value ? redact(r) : r
})
watch(
  s,
  () => {
    dirty.value = true
  },
  { deep: true, flush: 'sync' },
)
function unload(e) {
  if (dirty.value) {
    e.preventDefault()
    e.returnValue = ''
  }
}
onBeforeRouteLeave(() => !dirty.value || confirm('离开后本页材料将清除，确认已保存或不再需要？'))
watch(
  () => user.token,
  () => {
    s.value = empty()
    password.value = ''
    dirty.value = false
    window.location.reload()
  },
)
onMounted(async () => {
  window.addEventListener('beforeunload', unload)
  const { contract, matter } = route.query
  const state = s.value
  try {
    if (/^\d{1,15}$/.test(contract)) {
      const c = await contractApi.get(contract)
      const list = []
      for (let rev = Math.max(1, c.revision - 1); rev <= c.revision; rev++) {
        const r = await contractApi.version(c.id, rev)
        list.push({ name: 'V' + rev, text: r.content })
      }
      state.contracts.push(...list)
      state.name ||= c.title
    } else if (/^\d{1,15}$/.test(matter)) {
      const r = (await matterApi.overview(matter)).matter
      state.name ||= r.caseName
      state.facts ||= r.description || ''
      state.clients ||= r.clientName || ''
    }
  } catch {
    notice.value = '无法导入关联资料，请检查当前账号的访问权限。'
  }
})
onUnmounted(() => window.removeEventListener('beforeunload', unload))
async function backup() {
  saving.value = true
  try {
    const { save } = await import('./files')
    const snapshot = JSON.stringify(s.value)
    const file = await seal(s.value, password.value)
    save(file, '法智通工作档案.fzt')
    password.value = ''
    archiveMessage.value = '已请求下载，请确认文件已保存。'
    dirty.value = snapshot !== JSON.stringify(s.value)
  } catch (e) {
    archiveMessage.value = e.message
  } finally {
    saving.value = false
  }
}
async function restore(e) {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file) return
  saving.value = true
  try {
    const r = await unseal(file, password.value)
    for (const [k, v] of Object.entries(empty())) {
      if (
        Array.isArray(v)
          ? !Array.isArray(r[k]) || r[k].some((x) => !x || typeof x !== 'object')
          : typeof r[k] !== 'string'
      )
        throw Error('档案字段异常')
    }
    if (
      !validWorkflow(r) ||
      !validProgress(r) ||
      (r.analysisNotes != null && typeof r.analysisNotes !== 'string') ||
      !r.files.every(
        (f) =>
          (f.response == null || typeof f.response === 'string') &&
          typeof f.text === 'string' &&
          typeof f.name === 'string',
      ) ||
      !r.contracts.every((c) => typeof c.text === 'string')
    )
      throw Error('无效材料')
    if (dirty.value && !confirm('恢复将替换本页内容，是否继续？')) return
    s.value = r
    generation.value++
    mask.value = true
    password.value = ''
    dirty.value = false
    archiveMessage.value = '已恢复，原始附件请另行保管。'
  } catch (err) {
    archiveMessage.value = err.message
  } finally {
    saving.value = false
  }
}
function print() {
  window.print()
}
async function download(format) {
  exportMessage.value = ''
  try {
    const { word, save } = await import('./files')
    if (format === 'word') await word(text.value, '法律工作报告')
    else {
      const { zipSync, strToU8 } = await import('fflate')
      const entries = {}
      s.value.selected.forEach((r, i) => {
        const value = [r.retired ? '不再参照' : '', r.source, r.fullText || r.abstractText]
          .filter(Boolean)
          .join('\n')
        entries['case-' + (i + 1) + '.txt'] = strToU8(mask.value ? redact(value) : value)
      })
      save(new Blob([zipSync(entries)]), '所选案例.zip')
    }
  } catch {
    exportMessage.value = '导出失败，请检查文件大小或重新尝试'
  }
}
</script>
<style src="./studio.css"></style>
