<template>
  <div class="analysis">
    <section>
      <h2>办案分析</h2>
      <p>
        根据案情和卷宗在本机整理工作稿。关键词命中只提供核查线索，不代表事实成立或证明充分。请在离开前保存加密档案。
      </p>
      <textarea
        v-model="s.facts"
        rows="4"
        aria-label="办案事实"
        placeholder="填写事情经过、各方主张和争议，例如某方否认已收到转账。"
      ></textarea>
      <div class="row">
        <select v-model="s.scene" aria-label="分析场景">
          <option value="">自动识别 · {{ a.scene }}</option>
          <option v-for="r in scenes" :key="r[0]">{{ r[0] }}</option>
        </select>
        <button @click="$emit('files')">整理卷宗（{{ s.files.length }}）</button>
        <button :disabled="!ready" @click="$emit('report')">预览与打印</button>
        <button class="primary" :disabled="!ready || saving" @click="download">
          {{ saving ? '正在生成…' : '导出办案分析 Word' }}
        </button>
      </div>
      <p>直接导出会遮盖常见号码和邮箱。文件未加密，请核对姓名、地址等其他敏感信息。</p>
      <p role="status">{{ message }}</p>
    </section>
    <template v-if="ready || s.versions?.length">
      <div class="row">
        <button
          v-for="[key, name, count] in tabs"
          :key="key"
          :aria-pressed="panel === key"
          @click="panel = key"
        >
          {{ name }} · {{ count }}
        </button>
      </div>
      <EvidenceMap v-if="panel === 'map'" :a="a" :s="s" @inspect="inspect" />
      <ReportHistory v-else-if="panel === 'versions'" :a="a" :s="s" :ready="!!ready" />
      <section v-else-if="panel === 'events'">
        <h2>事实时间轴</h2>
        <p>日期来自案情和材料正文，按年月日排列，最多 2000 条。页码按卷宗顺序估算。</p>
        <p v-if="!a.dates.length">没有定位到完整日期，请核对案情或补充带日期的材料。</p>
        <article v-for="(d, i) in a.dates.slice(0, limit)" :key="i" class="event">
          <b>{{ d.date }}</b>　{{ d.source }}
          <p>{{ d.quote }}</p>
          <button v-if="d.id > 1" @click="inspect(d.id - 2)">核对证据 {{ d.id - 1 }}</button>
        </article>
        <button v-if="limit < a.dates.length" @click="limit += 30">更多日期</button>
        <h3>金额线索</h3>
        <p>每个来源展示前 8 种以元或万元标注的数字金额。</p>
        <article v-for="(m, i) in a.money" :key="i">
          <b>{{ m.amount.toLocaleString('zh-CN', { maximumFractionDigits: 4 }) }} 元</b>　{{ m.source }}
          <p>{{ m.quote }}</p>
        </article>
      </section>
      <section v-else-if="panel === 'proof'">
        <h2>争点与证据链</h2>
        <p>
          自动关联只从正文定位材料，也可在证据图谱手动调整。每个争点在每份材料展示第一处命中，需核对其他上下文。
        </p>
        <p>待补查 {{ a.issues.filter(i => !i.links.some(l => l.found && l.verified && !l.denied)).length }} 项 ·
          同词表述待比对 {{ a.issues.filter(i => i.mixed.length).length }} 项</p>
        <article v-for="item in a.issues" :key="item.name">
          <h3>
            {{ item.name }}　<small>{{ item.reason }}</small>
          </h3>
          <p v-if="item.mixed.length"><strong>同词表述待比对 · {{ item.mixed.join('、') }}</strong>
            不同材料中同时出现疑似否定和其他表述，请核对是否指向同一事实。</p>
          <p v-if="item.excluded.length">人工排除 · {{ item.excluded.join('、') }}</p>
          <p>检索词 · {{ item.terms.join('、') }}</p>
          <p v-if="item.claim">案情陈述 · {{ item.claim.quote }}</p>
          <blockquote v-for="link in item.links" :key="link.name">
            <b>{{ link.name }}</b> · {{ link.manual ? '人工关联' : '自动命中' }} ·
            {{ link.verified ? '已对照原件' : '原件待核' }}
            <strong v-if="link.denied">疑似否定</strong>
            <p>{{ link.quote }}</p>
            <button @click="inspect(link.index)">核对正文</button>
          </blockquote>
          <button v-if="!item.links.length" @click="$emit('files')">补充卷宗材料</button>
        </article>
        <h3>争议表述 · 各来源前 5 处</h3>
        <p v-if="!a.disputes.length">未定位到明显分歧表述，可在庭审笔记中补充。</p>
        <article v-for="(d, i) in a.disputes" :key="i">
          <b>{{ d.word }}</b>　{{ d.source }}
          <p>{{ d.quote }}</p>
        </article>
      </section>
      <section v-else-if="panel === 'risks'">
        <h2>风险与补查依据</h2>
        <p>
          将下方待查项转为本页“工时与交接”清单。保留生成时的依据，重复生成会跳过相同任务。材料变化后请复核旧任务。
        </p>
        <div class="row">
          <label>补查负责人<input v-model="owner" placeholder="待分配" maxlength="60" /></label>
          <label>补查期限<input type="date" v-model="due" /></label>
          <button class="primary" :disabled="!a.risks.length" @click="createTasks">生成补查任务</button>
        </div>
        <p role="status">{{ taskNotice }}</p>
        <details v-if="reviews.length" open>
          <summary>补查清单 · 已完成 {{ reviews.filter(finished).length }} / {{ reviews.length }}</summary>
          <p>勾选提交复核，前往“进度与结案”填写复核意见。取消勾选会重新办理。</p>
          <article v-for="(task, i) in reviews" :key="i">
            <label
              ><input
                type="checkbox"
                :checked="task.done"
                @change="toggleDone(task, $event.target.checked)"
              />
              {{ task.task }} · {{ status(task) }}</label
            >
            <p>{{ task.owner }} · {{ task.due || '未定期限' }} · 生成时依据 {{ task.reviewBasis }}</p>
          </article>
        </details>
        <h3>当前待核事项</h3>
        <p v-if="!a.risks.length">当前规则没有发现待查项，仍需人工复核。</p>
        <article v-for="(r, i) in a.risks" :key="i">
          <h3>{{ r.name }}</h3>
          <p style="white-space: pre-wrap">依据 · {{ r.basis }}</p>
          <b>建议核查</b>　{{ r.action }}
          <div v-if="r.fileIndexes" class="row">
            <button v-for="idx in r.fileIndexes" :key="idx" @click="inspect(idx)">查看证据 {{ idx + 1 }} 原文</button>
          </div>
        </article>
        <button @click="$emit('files')">返回材料核查</button>
      </section>
      <section v-else>
        <h2>庭审提纲</h2>
        <p>
          已完成 {{ a.outline.filter((step) => questionDone(s, step)).length }} /
          {{ a.outline.length }} 项。提纲文字改变后需重新确认。
        </p>
        <ol>
          <li v-for="(step, i) in a.outline" :key="i">
            <label
              ><input
                type="checkbox"
                :checked="questionDone(s, step)"
                @change="markQuestion(s, step, $event.target.checked)"
              />
              {{ step }}</label
            >
          </li>
        </ol>
        <h3>逐件质证工作稿</h3>
        <p v-if="!a.evidence.length">添加卷宗后可逐件记录意见。</p>
        <article v-for="(e, i) in a.evidence" :key="i">
          <b>{{ e.name }}</b> · {{ e.verified ? '已对照原件' : '原件待核' }}
          <p>来源 · {{ e.source || '待补' }}　证明目的 · {{ e.purpose || '待补' }}</p>
          <p>关联争点 · {{ e.links.join('、') || '待核' }}</p>
          <p>{{ e.check }} 请说明与证明目的的关联及材料是否完整。</p>
          <textarea
            v-model="s.files[i].response"
            rows="3"
            :aria-label="'质证意见 ' + (i + 1)"
            placeholder="记录认可或存疑之处、依据和需要追问的问题"
          ></textarea>
          <button @click="inspect(i)">核对证据 {{ i + 1 }}</button>
        </article>
        <label>庭前笔记<textarea v-model="s.questions" aria-label="分析补充笔记" rows="4"></textarea></label>
      </section>
      <label
        >办案人补充<textarea
          v-model="s.analysisNotes"
          rows="3"
          placeholder="补充争点、补查安排或风险判断依据"
        ></textarea>
      </label>
    </template>
    <el-dialog v-model="visible" title="核对证据正文" width="min(92%,760px)" append-to-body destroy-on-close>
      <template v-if="file"
        ><h3>{{ file.name }}</h3>
        <p>{{ file.origin || '来源待补' }} · {{ file.verified ? '已对照原件' : '原件待核' }}</p>
        <pre style="max-height: 52vh; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere">{{
          file.text
        }}</pre>
      </template>
    </el-dialog>
  </div>
</template>
<script setup>
import { computed, ref } from 'vue'
import { scenes, redact } from './core'
import { toggleDone, status, finished } from './progress'
import EvidenceMap from './EvidenceMap.vue'
import ReportHistory from './ReportHistory.vue'
import { questionDone, markQuestion, generateTasks } from './workflow'
import { analyze, analysisText } from './analysis'
const { s } = defineProps({ s: Object })
defineEmits(['files', 'report'])
const a = computed(() => analyze(s))
const owner = ref(''),
  due = ref(''),
  taskNotice = ref('')
const reviews = computed(() => s.tasks.filter((t) => t.reviewKey))
function createTasks() {
  const n = generateTasks(s, a.value, owner.value, due.value)
  taskNotice.value = '新增 ' + n + ' 项，跳过 ' + (a.value.risks.length - n) + ' 项已有任务。'
}
const ready = computed(() => s.files.length || s.facts.trim())
const panel = ref('events'),
  limit = ref(30),
  visible = ref(false),
  index = ref(-1),
  saving = ref(false),
  message = ref('')
const file = computed(() => s.files[index.value])
function inspect(i) {
  index.value = i
  visible.value = true
}
const tabs = computed(() => [
  ['events', '事实时间轴', a.value.dates.length],
  ['map', '证据图谱', s.files.length],
  ['proof', '争点与证据链', a.value.issues.length],
  ['risks', '风险与补查', a.value.risks.length],
  ['hearing', '庭审与质证', a.value.evidence.length],
  ['versions', '报告版本', s.versions?.length || 0],
])
async function download() {
  saving.value = true
  message.value = ''
  try {
    const body = redact(
      [s.name || '办案分析报告', new Date().toLocaleDateString() + '　工作稿', analysisText(s, a.value)].join(
        '\n',
      ),
    )
    const { word } = await import('./files')
    await word(body, '办案分析报告')
    message.value = '已生成 Word，请核对附件和敏感信息。'
  } catch {
    message.value = '导出失败，请检查文件大小并重试。'
  } finally {
    saving.value = false
  }
}
</script>
<style scoped>
.event {
  border-left: 3px solid #248774;
  padding-left: 15px;
}
blockquote {
  margin: 10px 0;
  background: #eef7f4;
  border-radius: 10px;
  padding: 12px;
}
strong {
  color: #9e480a;
}
li {
  padding: 6px 0;
}
ol {
  padding-left: 20px;
}
</style>
