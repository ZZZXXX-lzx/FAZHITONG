<template>
  <main class="studio" :key="generation">
    <header>
      <div>
        <small>法智通　/　专业工具</small>
        <h1>办案工作台</h1>
        <p>本页工作请保存加密档案。团队任务在账号下同步，原件另行保存。</p>
      </div>
      <div v-if="tab !== 'board'" class="counts">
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
    <div v-if="tab !== 'board' && urgent.length" class="row">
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
    <div v-if="tab !== 'board'" class="row topic">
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
    <ProgressBoard v-if="tab === 'progress'" :s="s" :day="day" @open="open" @assign="assign" />
    <TeamBoard v-show="tab === 'board'" :active="tab === 'board'" :s="s" :source="source" ref="board" />
    <CaseAnalysis v-if="tab === 'analysis'" :s="s" @files="open('files')" @report="output('办案分析')" />
    <div v-show="tab === 'assist'"><Assistant :s="s" /></div>
    <div v-show="tab === 'work'"><Practice :day="day" :s="s" /></div>
    <div v-show="tab === 'contract'"><Contract :s="s" /></div>
    <div v-show="tab === 'team'"><Collaboration :s="s" /></div>
    <!-- Keep account uploads alive when users change tools, without rendering hidden reports. -->
    <div v-show="tab === 'export'">
      <section v-if="tab === 'export'">
        <h2>加密档案</h2>
        <p>
          包含选中案例、材料文字和所选压缩预览图、合同、工作记录与草稿。不含原始附件、临时输入和浏览器关注列表。请妥善保存口令，遗失无法找回。
        </p>
        <div class="row">
          <input
            type="password"
            autocomplete="new-password"
            v-model="password"
            :disabled="saving"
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
      <LocalCopies v-show="tab === 'export'" :s="s" :linked="linked" :password="password" :saving="saving"
        @saving="saveState" @restore="restoreFile" @saved="savedLocal" />
      <AccountArchive
        v-if="user.isLoggedIn"
        :active="tab === 'export'"
        :s="s"
        :password="password"
        :saving="saving"
        :linked="linked"
        @saving="saveState"
        @restore="restoreFile"
        @saved="synced"
        @removed="unlink"
      />
      <section v-if="tab === 'export'">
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
import { useRoute, onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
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
import TeamBoard from './TeamBoard.vue'
import LocalCopies from './LocalCopies.vue'
import AccountArchive from './AccountArchive.vue'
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
  board: '团队办案',
  assist: '庭审与维权',
  work: '工时与交接',
  contract: '合同审阅',
  team: '协作审批',
  export: '报告归档',
}
const tab = ref(Object.hasOwn(tabs, route.query.tab) ? route.query.tab : 'study')
const board = ref(),
  source = ref(null)
function assign(task) {
  if (board.value?.hasDraft() && !confirm('将放弃团队办案中尚未提交的草稿，确认继续？')) return
  source.value = { task }
  open('board')
}
watch(
  () => [route.query.tab, route.query.task, route.query.panel, route.query.member],
  ([key]) => {
    if (key === 'board') open('board')
  },
)
const sections = ['类案研究', '证据目录', '办案分析', '庭审准备', '工时交接', '合同检查']
const password = ref(''),
  saving = ref(false),
  mask = ref(true),
  choice = ref([sections[0]]),
  archiveMessage = ref(''),
  exportMessage = ref('')
let archiveVisit = 0
function open(key) {
  if (tab.value === 'export' && key !== 'export') archiveVisit++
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
const openedSession = user.token
function hasChanges() {
  // A logout or account change must clear private drafts, even if the old tab has unsaved edits.
  if (user.token !== openedSession || (localStorage.getItem('token') || '') !== openedSession) return false
  return dirty.value || board.value?.hasDraft()
}
function unload(e) {
  if (hasChanges()) {
    e.preventDefault()
    e.returnValue = ''
  }
}
onBeforeRouteUpdate((to, from) => {
  if (
    to.query.tab === 'board' &&
    ((to.query.task && to.query.task !== from.query.task) ||
      (to.query.panel && (to.query.panel !== from.query.panel || to.query.member !== from.query.member))) &&
    board.value?.hasDraft()
  )
    return confirm('打开新记录会放弃当前尚未提交的团队草稿，确认继续？')
})
onBeforeRouteLeave(() => !hasChanges() || confirm('离开后本页材料将清除，确认已保存或不再需要？'))
watch(
  () => user.token,
  () => {
    s.value = empty()
    source.value = linked.value = null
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
const linked = ref(null)
function saveState(value) {
  saving.value = value
  if (value) archiveMessage.value = ''
}
function savedLocal(snapshot) {
  password.value = ''
  dirty.value = snapshot !== JSON.stringify(s.value)
  if (dirty.value) archiveMessage.value = '保存期间出现新修改，请再次保存。'
}
function synced(link, snapshot) {
  linked.value = link
  password.value = ''
  dirty.value = snapshot !== JSON.stringify(s.value)
  if (dirty.value) archiveMessage.value = '同步期间出现新修改，请再次保存。'
}
function unlink(id) {
  if (linked.value?.id === id) {
    linked.value = null
    dirty.value = true
  }
}
async function restore(e) {
  const file = e.target.files[0]
  e.target.value = ''
  if (file) await restoreFile(file, null)
}
async function restoreFile(file, link, local = false) {
  const visit = archiveVisit
  archiveMessage.value = '正在解密档案…'
  saving.value = true
  try {
    const data = await unseal(file, password.value)
    const r = local ? data.work : data
    if (local) link = data.linked
    if (user.token !== openedSession || (localStorage.getItem('token') || '') !== openedSession) return
    if (visit !== archiveVisit) throw Error('已切换工具，本次恢复已取消。请核对本页内容后重试。')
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
          typeof f.name === 'string' &&
          (f.preview == null || (typeof f.preview === 'string' && /^data:image\/jpeg;base64,[a-zA-Z0-9+/]+={0,2}$/.test(f.preview))),
      ) ||
      !r.contracts.every((c) => typeof c.text === 'string')
    )
      throw Error('无效材料')
    if (hasChanges() && !confirm('恢复将替换本页内容和未提交草稿，是否继续？')) {
      archiveMessage.value = '已取消恢复。'
      return
    }
    source.value = null
    linked.value = link
    s.value = r
    generation.value++
    mask.value = true
    password.value = ''
    dirty.value = false
    archiveMessage.value = local ? '已恢复本机副本。联网后请核对账号版本，再选择更新或另存。' : link
      ? '已恢复个人档案 #' + link.id + '，版本 ' + link.revision + '。'
      : '已恢复，原始附件请另行保管。'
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
