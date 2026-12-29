<template>
  <main class="analytics">
    <router-link to="/cases">← 案例检索</router-link>
    <header>
      <div>
        <h1>全库裁判统计</h1>
        <p>仅含已公开且来源未撤下的案例。法院地区按名称前缀识别，年份取收录字段。</p>
      </div>
      <div class="filters">
        <button :disabled="busy" @click="fetchData">刷新统计</button>
        <button @click="reset">清空筛选</button>
      </div>
    </header>
    <p v-if="busy" role="status">正在汇总全库，首次读取可能需要几秒…</p>
    <p v-if="error" role="alert">加载失败 <button @click="fetchData">重新加载</button></p>
    <template v-if="data && !busy">
      <section class="total">
        当前筛选 <b>{{ data.total.toLocaleString() }}</b> 篇 / 全库 {{ data.library.toLocaleString() }} 篇
        <small>统计时间 {{ new Date(data.at).toLocaleString() }} · 每次查询核对资料变化</small>
      </section>
      <div class="filters">
        <button v-for="[key, val] in Object.entries(filters)" :key="key" @click="toggle(key, val)">
          {{ names[key] }} · {{ val }} ×
        </button>
      </div>
      <p>
        点击图表可叠加筛选。每篇在同类中只计一次，多类可重叠。规则提取可能包含当事人请求及不同审级的表述，不能据此计算胜诉率。
      </p>
      <div class="charts">
        <section v-for="(name, key) in names" :key="key">
          <header>
            <h2>{{ name }}</h2>
            <span>{{ lists[key].length }} 类</span>
          </header>
          <el-select
            v-if="Object.keys(data[key]).length > 10"
            :model-value="filters[key] || ''"
            filterable
            :placeholder="'搜索' + name"
            :aria-label="'搜索' + name"
            @change="(value) => toggle(key, value)"
          >
            <el-option
              v-for="[val, n] in lists[key]"
              :key="val"
              :label="val + ' · ' + n + ' 篇'"
              :value="val"
            />
          </el-select>
          <button
            v-for="[val, n] in lists[key].slice(0, 10)"
            :key="val"
            class="item"
            :aria-pressed="filters[key] === val"
            @click="toggle(key, val)"
          >
            <span>{{ val }}</span><strong>{{ n.toLocaleString() }} 篇</strong
            ><i><em :style="{ width: (n / data.total) * 100 + '%' }"></em></i>
          </button>
          <small v-if="lists[key].length > 10"
            >图中展示{{ key === 'year' ? '最近' : '数量最多的' }} 10 项，可搜索全部分类。</small
          >
        </section>
      </div>
      <section>
        <h2>核对案例 · 第 {{ page }} 页</h2>
        <p v-if="!data.total">当前组合没有案例，请取消部分筛选。</p>
        <article v-for="row in data.items" :key="row.id">
          <router-link :to="'/case-insights?id=' + row.id" target="_blank">{{ row.title }} ↗</router-link>
          <p>{{ row.year }} · {{ row.region }} · {{ row.court }} · {{ row.cause }}</p>
          <template v-for="(quote, label) in row.hits" :key="label"
            ><blockquote v-if="!filters.label || label === filters.label">
              <strong>{{ label }}</strong> {{ quote }}
            </blockquote></template
          >
          <router-link :to="'/cases?open=' + row.id" target="_blank">查看案例详情</router-link>
        </article>
        <footer>
          <button :disabled="page === 1 || busy" @click="move(-1)">上一页</button> {{ page }} /
          {{ Math.max(1, Math.ceil(data.total / 20)) }}
          <button :disabled="page * 20 >= data.total || busy" @click="move(1)">下一页</button>
        </footer>
      </section>
    </template>
  </main>
</template>
<script setup>
import { ref, computed, watch, nextTick, shallowRef } from 'vue'
import { caseApi } from '@/api'
import { useRoute, useRouter } from 'vue-router'
const route = useRoute(),
  router = useRouter(),
  names = { label: '结果表述', year: '年份', region: '法院地区', court: '法院', cause: '案由' }
const data = shallowRef(null),
  busy = ref(false),
  error = ref(false)
const filters = computed(() =>
  Object.fromEntries(
    Object.entries(route.query).filter(([k, v]) => Object.hasOwn(names, k) && typeof v === 'string' && v),
  ),
)
const page = computed(() =>
  typeof route.query.page === 'string' && /^[1-9]\d{0,6}$/.test(route.query.page) ? Number(route.query.page) : 1,
)
const lists = computed(() =>
  Object.fromEntries(
    Object.keys(names).map((k) => [
      k,
      Object.entries(data.value[k]).sort(([a, x], [b, y]) =>
        k === 'year' ? (Number(b) || 0) - (Number(a) || 0) : y - x,
      ),
    ]),
  ),
)
function toggle(key, val) {
  const q = { ...filters.value }
  if (q[key] === val) delete q[key]
  else q[key] = val
  router.push({ query: q })
}
function reset() {
  router.push({ query: {} })
}
function move(step) {
  router.push({ query: { ...filters.value, page: page.value + step } })
}
let serial = 0
async function fetchData() {
  const token = ++serial
  busy.value = true
  error.value = false
  try {
    const res = await caseApi.analytics({ ...filters.value, page: page.value })
    if (token !== serial) return
    if (page.value > Math.max(1, Math.ceil(res.total / 20))) {
      router.replace({ query: filters.value })
      return
    }
    data.value = res
    if (page.value > 1) {
      await nextTick()
      document.querySelector('.analytics section:last-child')?.scrollIntoView()
    }
  } catch {
    if (token === serial) {
      error.value = true
      data.value = null
    }
  } finally {
    if (token === serial) busy.value = false
  }
}
watch(() => route.fullPath, fetchData, { immediate: true })
</script>
<style scoped>
.analytics {
  max-width: 1050px;
  margin: 24px auto;
  padding: 0 14px;
  color: #203937;
  line-height: 1.65;
  overflow-wrap: anywhere;
}
header,
.filters,
footer {
  display: flex;
  gap: 12px;
  align-items: center;
  flex-wrap: wrap;
}
header {
  justify-content: space-between;
}
h1 {
  font-size: 26px;
  margin: 10px 0 0;
}
h2 {
  font-size: 18px;
  margin: 0;
}
p,
small {
  color: #526964;
  font-size: 14px;
}
a,
strong {
  color: #046c5a;
}
section {
  background: white;
  border: 1px solid #deebe6;
  border-radius: 14px;
  padding: 20px;
  margin-bottom: 14px;
}
.total {
  background: #104c43;
  color: white;
}
.total b {
  font-size: 28px;
}
.total small {
  display: block;
  color: #cce6de;
}
.charts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(305px, 100%), 1fr));
  column-gap: 14px;
}
button {
  color: #096758;
  background: white;
  border: 1px solid #a3cabe;
  border-radius: 8px;
  padding: 8px;
  cursor: pointer;
}
button:disabled {
  opacity: 0.5;
}
.item {
  display: grid;
  width: 100%;
  grid-template-columns: 1fr auto;
  gap: 6px;
  text-align: left;
  align-items: center;
  border-color: transparent;
}
button:hover,
button[aria-pressed='true'] {
  background: #e4f4ee;
}
i,
em {
  display: block;
  height: 7px;
  border-radius: 6px;
  background: #ecf3f1;
  grid-column: 1/-1;
}
em {
  background: #158572;
  min-width: 2px;
}
article {
  border-top: 1px solid #d9e6e2;
  padding: 16px 0;
}
blockquote {
  margin: 10px 0;
  padding: 10px;
  background: #f4f8f7;
  font-size: 14px;
}
footer {
  justify-content: center;
}
</style>
