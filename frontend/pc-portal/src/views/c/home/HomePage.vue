<template>
  <div class="home">
    <section class="hero" aria-labelledby="hero-title">
      <img class="art" src="@/assets/justice.jpg" fetchpriority="high" alt="" />
      <div class="intro">
        <div class="eyebrow">智能法律服务平台</div>
        <h1 id="hero-title">让法律服务<span>触手可及</span></h1>
        <div class="search-kind" role="group" aria-label="搜索范围">
          <button v-for="kind in kinds" :key="kind.path" type="button"
            :aria-pressed="kind.path === selected.path" @click="selected = kind">{{ kind.label }}</button>
        </div>
        <form role="search" @submit.prevent="search(keyword)">
          <el-icon :size="21"><Search /></el-icon>
          <input v-model="keyword" type="search" :aria-label="'搜索' + selected.label"
            :placeholder="selected.hint" maxlength="120" />
          <button type="submit">搜索</button>
        </form>
        <div class="examples">
          <span>试试</span>
          <button type="button" v-for="example in selected.examples" :key="example" @click="search(example)">{{ example }}</button>
        </div>
      </div>
    </section>

    <aside v-if="workspace" class="work">
      <strong>{{ workspace.title }}</strong>
      <router-link v-for="[label, path] in workspace.links" :key="path" :to="path">{{ label }}</router-link>
      <router-link class="more" :to="workspace.path">进入工作台<el-icon><ArrowRight /></el-icon></router-link>
    </aside>

    <section class="quick">
      <div class="heading">
        <h2>常用服务</h2>
        <router-link class="more" to="/services">全部服务<el-icon><ArrowRight /></el-icon></router-link>
      </div>
      <div class="cards">
        <router-link class="service" v-for="link in shortcuts" :key="link.path" :to="link.path">
          <div class="symbol"><el-icon :size="27"><component :is="link.icon" /></el-icon></div>
          <div><h3>{{ link.title }}</h3><p>{{ link.description }}</p></div>
          <el-icon class="go"><ArrowRight /></el-icon>
        </router-link>
      </div>
    </section>

    <div class="reading">
      <section class="fzt-panel">
        <div class="heading">
          <h2>法律知识</h2>
          <router-link class="more" to="/knowledge">知识库<el-icon><ArrowRight /></el-icon></router-link>
        </div>
        <el-skeleton v-if="articles.loading" :rows="3" animated />
        <p v-else-if="articles.failed" class="empty">文章暂时无法加载 <button @click="fetchList(articles, knowledgeApi.articles)">重试</button></p>
        <p v-else-if="!articles.items.length" class="empty">暂时没有发布的文章</p>
        <router-link class="entry" v-for="(article, i) in articles.items" :key="article.id" :to="'/knowledge/' + article.id">
          <b>0{{ i + 1 }}</b>
          <span>{{ article.title }}</span>
          <small>{{ article.tags?.split(/[,，]/)[0] || article.author }}</small>
        </router-link>
      </section>
      <section class="fzt-panel">
        <div class="heading">
          <h2>法规速查</h2>
          <router-link class="more" to="/regulations">法规库<el-icon><ArrowRight /></el-icon></router-link>
        </div>
        <el-skeleton v-if="laws.loading" :rows="3" animated />
        <p v-else-if="laws.failed" class="empty">法规暂时无法加载 <button @click="fetchList(laws, regulationApi.search)">重试</button></p>
        <p v-else-if="!laws.items.length" class="empty">暂时没有收录的法规</p>
        <router-link class="entry" v-for="law in laws.items" :key="law.id" :to="{ path: '/regulations', query: { law: law.id } }">
          <el-icon :size="18"><Notebook /></el-icon>
          <span>{{ law.title }}</span><small>{{ law.lawType }}</small>
        </router-link>
      </section>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowRight, ChatDotRound, EditPen, Search, User, SuitcaseLine, Notebook } from '@element-plus/icons-vue'
import { useUserStore } from '@/store/user'
import { knowledgeApi, regulationApi } from '@/api'
import { filterServices } from '@/config/services'

const router = useRouter()
const user = useUserStore()
const kinds = [
  { label: '法律法规', path: '/regulations', hint: '输入法规名称、条文或关键词', examples: ['民法典', '劳动合同法', '公司法', '民间借贷'] },
  { label: '裁判案例', path: '/cases', hint: '输入案由、案号或关键词', examples: ['买卖合同', '劳动争议', '民间借贷'] },
  { label: '文书模板', path: '/documents', hint: '输入文书名称或关键词', examples: ['起诉状', '答辩状', '租赁合同'] },
]
const selected = ref(kinds[0])
const keyword = ref('')
const shortcuts = computed(() => filterServices([
  { title: '法律咨询', path: '/consultation', icon: ChatDotRound, description: '智能解答与律师咨询', perm: 'CONSULTATION' },
  { title: '文书起草', path: '/documents', icon: EditPen, description: '选用模板，生成文书', perm: 'DOCUMENT' },
  { title: '找律师', path: '/lawyers', icon: User, description: '按专业领域查找律师' },
  { title: '法律工具箱', path: '/toolbox', icon: SuitcaseLine, description: '诉讼费、利息等计算', perm: 'TOOLBOX' },
], user.userType, user.isLoggedIn, user.permCodes))
const workspace = computed(() => user.isLoggedIn && ({
  LAWYER: { title: '律师工作台', path: '/lawyer', links: [['案件管理', '/lawyer/cases'], ['客户管理', '/lawyer/clients'], ['执业资料', '/lawyer/profile']] },
  ENTERPRISE: { title: '企业工作台', path: '/enterprise', links: [['合同管理', '/enterprise/contracts'], ['合规体检', '/enterprise/compliance'], ['法律审核', '/enterprise/legal-review']] },
})[user.userType])
const articles = reactive({ items: [], loading: true, failed: false })
const laws = reactive({ items: [], loading: true, failed: false })

function search(text) {
  const value = text.trim()
  router.push({ path: selected.value.path, query: value ? { keyword: value } : {} })
}

async function fetchList(state, load) {
  state.loading = true
  state.failed = false
  try {
    const result = await load({ page: 1, size: 4 })
    state.items = result.list || []
  } catch {
    state.failed = true
  } finally {
    state.loading = false
  }
}

onMounted(() => {
  fetchList(articles, knowledgeApi.articles)
  fetchList(laws, regulationApi.search)
})
</script>

<style scoped>
.home { width: min(1200px, calc(100% - 80px)); margin: 28px auto 54px; }
.hero { position: relative; isolation: isolate; overflow: hidden; background: #052f2a; color: #fff; border-radius: 20px; }
.art { position: absolute; inset: 0 0 0 auto; width: 54%; height: 100%; object-fit: cover; object-position: 50% 53%; z-index: -2; }
.hero::before { content: ''; position: absolute; inset: 0; z-index: -1; background: linear-gradient(90deg, #052f2a 0%, #052f2a 46%, #052f2a9e 53%, transparent 70%); }
.intro { margin: 0 5%; padding: 43px 0 40px; width: min(54%, 620px); }
.eyebrow { color: #efd39d; letter-spacing: .22em; display: flex; gap: 12px; align-items: center; font-size: 14px; }
.eyebrow::before { content: ''; height: 1px; width: 30px; background: #d8b77d; }
h1 { font-family: var(--serif); font-size: clamp(32px, 3.75vw, 49px); letter-spacing: .065em; margin: 10px 0 26px; font-weight: 700; line-height: 1.4; }
h1 span { color: #f3d6a2; }
button { border: 0; background: none; padding: 0; color: inherit; }
.search-kind { display: flex; gap: 29px; margin-bottom: 13px; }
.search-kind button { color: #c0d6d2; position: relative; font-size: 15px; font-weight: 500; padding-bottom: 6px; }
.search-kind button[aria-pressed=true], .search-kind button:hover { color: white; font-weight: 650; }
.search-kind button[aria-pressed=true]::after { content: ''; position: absolute; height: 3px; inset: auto 24% 0; background: #e2bc7e; border-radius: 3px; }
form { height: 58px; padding: 6px 6px 6px 18px; display: flex; align-items: center; gap: 12px; background: #fff; border-radius: 10px; color: #657a76; box-shadow: 0 6px 19px #0025213d; }
form:focus-within { outline: 3px solid #dfbd80; }
input { width: 0; flex: 1; border: none; outline: none; color: var(--ink); background: none; }
input::placeholder { color: #7b8987; }
form button { background: var(--green); color: white; height: 100%; min-width: 96px; font-weight: 550; border-radius: 7px; font-size: 16px; letter-spacing: .09em; }
form button:hover { background: var(--deep); }
.examples { display: flex; flex-wrap: wrap; gap: 0 18px; margin-top: 12px; align-items: center; font-size: 13px; color: #d1e1de; }
.examples span { color: #9fbbb5; }
.examples button { padding: 3px 0; }
.examples button:hover { color: #f6cf91; text-decoration: underline; }
.work { background: #ebf3f0; padding: 16px 24px; display: flex; align-items: center; gap: 24px; flex-wrap: wrap; border-radius: 12px; margin-top: 20px; }
.work .more { margin-left: auto; }
.quick { margin: 30px 0 26px; }
.heading { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
h2 { font-size: 21px; letter-spacing: .03em; font-weight: 640; }
.more { display: inline-flex; align-items: center; gap: 4px; font-size: 14px; font-weight: 500; }
.more:hover { text-decoration: underline; }
.cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(21%, 1fr)); gap: 18px; margin-top: 15px; }
.service { background: #fff; border-radius: 14px; border: 1px solid var(--line); display: flex; align-items: center; gap: 16px; padding: 26px 21px; color: var(--ink); transition: transform .18s, border-color .18s, box-shadow .18s; }
.service:hover { transform: translateY(-3px); border-color: #b5d3cb; box-shadow: 0 9px 22px #05332c0d; }
.symbol { width: 50px; height: 50px; border-radius: 14px; display: grid; place-items: center; background: #e1f3ed; color: var(--green); flex: none; }
.service:nth-child(2) .symbol { background: #fbf0df; color: #a76e27; }
.service:nth-child(3) .symbol { background: #e7eff7; color: #436e92; }
.service:nth-child(4) .symbol { background: #eaeef4; color: #555e83; }
.go { margin-left: auto; color: #8da39e; }
h3 { font-size: 17px; margin-bottom: 2px; }
p { color: var(--muted); font-size: 13px; }
.reading { display: grid; grid-template-columns: 1fr 1fr; gap: 22px; }
.reading section { padding: 22px 26px 14px; }
.reading .heading { margin-bottom: 9px; }
.reading h2 { font-size: 19px; }
.entry { display: flex; align-items: center; color: var(--ink); font-size: 15px; gap: 14px; padding: 14px 0; }
.entry + .entry { border-top: 1px solid #edf1f0; }
.entry:hover, .entry i { color: var(--green); }
.entry b { font: italic bold 17px Georgia, serif; color: #ab793f; }
.entry span, .entry small { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.entry small { color: var(--muted); font-size: 12px; margin-left: auto; flex-shrink: 0; max-width: 26%; }
.empty { padding: 24px 0; }
.empty button { color: var(--green); }
@media(max-width: 1160px) {
  .go { display: none; }
  .service { padding: 22px 15px; gap: 12px; }
  .cards { gap: 12px; }
}
@media(max-width: 1100px) { .home { width: calc(100% - 44px); } }
@media(max-width: 970px) {
  .cards { grid-template-columns: repeat(2, 1fr); }
  .go { display: inline-flex; }
  .intro { width: 57%; padding: 35px 0; }
  .art { object-position: 62% 53%; }
  .reading { gap: 14px; }
}
@media(max-width: 720px) {
  .home { width: calc(100% - 28px); margin: 14px auto 26px; }
  .hero { border-radius: 16px; }
  .intro { margin: 0 5%; width: 90%; padding: 24px 0 16px; }
  .art { width: 78%; height: 83%; object-position: 65% 44%; }
  .hero::before { background: linear-gradient(90deg, #052f2a 22%, #052f2a9e 48%, transparent 85%), linear-gradient(0deg, #052f2a 20%, transparent 60%); }
  .eyebrow { font-size: 11px; gap: 6px; letter-spacing: .16em; }
  .eyebrow::before { width: 15px; }
  h1 { font-size: 29px; margin: 8px 0 20px; line-height: 1.2; }
  h1 span { display: block; }
  form { height: 48px; padding: 5px 5px 5px 12px; border-radius: 8px; gap: 8px; }
  form button { min-width: 66px; font-size: 14px; }
  input { font-size: 14px; }
  .examples { gap: 0 12px; font-size: 12px; margin-top: 8px; }
  .search-kind { gap: 20px; margin-bottom: 10px; }
  .search-kind button { font-size: 14px; text-shadow: 0 1px 3px #00241f; }
  .quick { margin: 20px 0 16px; }
  h2, .reading h2 { font-size: 18px; }
  .more { font-size: 13px; }
  .cards { margin-top: 12px; gap: 10px; }
  .service { padding: 16px 10px; gap: 9px; border-radius: 12px; }
  .go { display: none; }
  .symbol { width: 37px; height: 37px; border-radius: 11px; }
  .symbol svg { width: 21px; height: 21px; }
  h3 { font-size: 15px; }
  p { font-size: 11px; }
  .reading { grid-template-columns: minmax(0, 1fr); }
  .reading section { padding: 16px 16px 6px; }
  .entry { font-size: 14px; gap: 10px; }
  .work { font-size: 14px; padding: 14px; gap: 12px; }
  .work a:not(.more) { display: none; }
}
@media(max-width: 390px) {
  .service { flex-direction: column; align-items: start; padding: 14px; }
  .examples { gap: 0 9px; }
  .examples button:last-child { display: none; }
}
</style>
