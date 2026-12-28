<template>
  <section>
    <h2>类案研究</h2>
    <form @submit.prevent="search">
      <div class="row">
        <input
          v-model.trim="q"
          placeholder="案由、关键词或一段已脱敏的案情"
          aria-label="检索内容"
          maxlength="240"
          required
        />
        <select v-model="mode" aria-label="检索方式">
          <option>关键词</option>
          <option>案情匹配</option>
          <option>语义检索</option>
        </select>
        <button class="primary" :disabled="busy">检索</button>
      </div>
      <div class="row">
        <input v-model.trim="court" placeholder="法院" aria-label="法院" /><input
          v-model.trim="year"
          placeholder="年份"
          aria-label="年份"
          pattern="[0-9]{4}"
        /><input v-model.trim="law" placeholder="法条，如民法典第577条" aria-label="法条" />
        <select v-model="source" aria-label="来源">
          <option value="">全部来源</option>
          <option value="reference">入库参考</option>
          <option value="guidance">最高法指导</option>
          <option value="court">最高法典型</option>
          <option value="procuratorial">最高检指导</option>
          <option value="spp">最高检典型</option>
        </select>
      </div>
    </form>
    <p>
      案情匹配按场景扩词、分词及字段权重排序。语义检索按公开案例的词语共现关系匹配，先取最多 300
      篇再筛选。只展示候选样本，得分不表示胜诉概率。
    </p>
    <div class="row">
      <button
        v-for="x in ['借钱不还', '交通事故', '劳动合同', '房屋租赁']"
        :key="x"
        :disabled="busy"
        @click="
          q = x;
          mode = '案情匹配';
          search();
        "
      >
        {{ x }}
      </button>
    </div>
    <p role="status">{{ message }}</p>
    <template v-if="rows.length">
      <div class="row">
        <select v-model="group" aria-label="统计维度">
          <option value="caseYear">按年份</option>
          <option value="courtName">按法院</option>
          <option value="causeName">按案由</option>
        </select>
        <button @click="batch">选入前 {{ Math.min(rows.length, 8) }} 篇</button>
      </div>
      <div class="bars">
        <span v-for="[name, n] of groups" :key="name" :style="{ '--v': (n / rows.length) * 100 + '%' }"
          >{{ name }} · {{ n }}</span
        >
      </div>
      <div class="results">
        <article v-for="r in rows" :key="r.id">
          <div class="row">
            <button :aria-pressed="has(r)" @click="toggle(r)">{{ has(r) ? '移出' : '对比' }}</button><b>{{
              title(r)
            }}</b>
          </div>
          <small
            >{{ r.caseYear }} · {{ r.courtName || r.causeName }}
            {{ r.hits?.length ? ' · 命中 ' + r.hits.join('、') : '' }}</small
          >
          <details>
            <summary>查看案情与裁判观点</summary>
            <pre>{{ r.abstractText }} {{ r.focusPoints }}</pre>
          </details>
          <button :disabled="busy" @click="similar(r)">找相似案例</button>
          <router-link :to="{path:'/case-insights',query:{id:r.id}}">裁判统计与推荐</router-link>
        </article>
      </div>
    </template>
  </section>
  <section>
    <div class="row">
      <h2>类案对比 · {{ s.selected.length }} / 8</h2>
      <button @click="$emit('report')">研究报告</button>
    </div>
    <p v-if="!s.selected.length">在检索结果中选择案例，或从案例详情加入。</p>
    <div class="compare">
      <article v-for="r of s.selected" :key="r.id">
        <button @click="toggle(r)">移出</button> <strong>{{ title(r) }}</strong>
        <p>{{ r.caseYear }} · {{ r.courtName }} · {{ r.causeName }}</p>
        <mark v-if="r.retired">不再参照</mark>
        <details open>
          <summary>案情</summary>
          <pre>{{ r.abstractText }}</pre>
        </details>
        <details open>
          <summary>要点与结果</summary>
          <pre>{{ r.focusPoints }} {{ r.judgmentResult }}</pre>
        </details>
        <details>
          <summary>依据与来源</summary>
          <pre>{{ r.judgmentBasis }} {{ r.source }}</pre>
        </details>
        <button @click="verify(r.judgmentBasis)" :disabled="!r.judgmentBasis">核对法条</button>
      </article>
    </div>
    <textarea
      v-model="s.notes"
      placeholder="记录相同事实、关键差异和需要进一步核实的观点"
      aria-label="对比意见"
    ></textarea>
  </section>
  <section>
    <h2>引文核对</h2>
    <textarea
      v-model="quote"
      maxlength="5000"
      placeholder="粘贴含《中华人民共和国民法典》第五百七十七条等引文的文字"
      aria-label="引文"
    ></textarea>
    <button :disabled="!quote.trim() || checking" @click="verify(quote)">查询库内条文</button>
    <p role="status">{{ checkMsg }}</p>
    <article v-for="(r, i) in refs" :key="i">
      <b>{{ r.lawTitle }} {{ r.articleNo }}</b>
      <router-link
        v-if="r.regulationId"
        target="_blank"
        :to="{ path: '/regulations', query: { law: r.regulationId, article: r.articleNo } }"
      >
        查看版本 ↗</router-link
      >
      <pre>{{ r.matched ? r.content : '未匹配，请核对官方原文' }}</pre>
    </article>
  </section>
</template>
<script setup>
import { ref, computed, watch, onMounted } from 'vue';
import { caseApi, regulationApi } from '@/api';
import { rank, title, terms } from './core';
const { s, initial } = defineProps({ s: Object, initial: String });
defineEmits(['report']);
const q = ref(''),
  mode = ref('关键词'),
  court = ref(''),
  year = ref(''),
  law = ref(''),
  source = ref(''),
  busy = ref(false),
  message = ref(''),
  rows = ref([]),
  group = ref('causeName');
const quote = ref(''),
  refs = ref([]),
  checking = ref(false),
  checkMsg = ref('');
const groups = computed(() => {
  const counts = new Map();
  for (const row of rows.value) {
    const key = row[group.value] || '未标注';
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 6);
});
const has = (r) => s.selected.some((a) => a.id === r.id);
function toggle(r) {
  if (has(r)) s.selected = s.selected.filter((a) => a.id !== r.id);
  else if (s.selected.length < 8) s.selected.push({ ...r, researchQuery: r.researchQuery || '案例详情' });
  else message.value = '已选择 8 篇，请先移出部分案例';
}
function batch() {
  for (const r of rows.value.slice(0, 8)) if (!has(r)) toggle(r);
}
function similar(r) {
  q.value = r.causeName || title(r);
  mode.value = '案情匹配';
  search(r.id);
}
async function search(exclude) {
  if (busy.value || !q.value) return;
  const query = q.value,
    smart = mode.value === '案情匹配';
  const words = smart ? terms(query).slice(0, 4) : [query];
  const filters = {
    courtName: court.value,
    caseYear: year.value,
    sourceType: source.value,
    lawArticle: law.value,
  };
  busy.value = true;
  message.value = '检索中…';
  rows.value = [];
  try {
    if (mode.value === '语义检索') {
      const result = await caseApi.search({
        ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)),
        keyword: query,
        sort: 'semantic',
        page: 1,
        size: 30,
      });
      rows.value = result.list.map((r) => ({
        ...r,
        researchQuery: '语义检索 / ' + [query, ...Object.values(filters)].filter(Boolean).join(' / '),
      }));
      message.value = '语义候选筛选后 ' + result.total + ' 篇，统计当前 ' + rows.value.length + ' 篇';
      return;
    }
    const found = new Map();
    let total = 0;
    for (const keyword of words.length ? words : [query]) {
      const result = await caseApi.search({
        ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)),
        keyword,
        page: 1,
        size: 30,
      });
      total = result.total;
      for (const r of result.list)
        if (r.id !== exclude)
          found.set(r.id, {
            ...r,
            researchQuery: [query, ...Object.values(filters)].filter(Boolean).join(' / '),
          });
    }
    rows.value = smart ? rank([...found.values()], query) : [...found.values()];
    message.value =
      (smart ? '检索词 ' + words.join('、') + '，每词取前 30 篇' : '命中 ' + total + ' 篇') +
      '，统计当前 ' +
      rows.value.length +
      ' 篇';
  } catch {
    message.value =
      mode.value === '语义检索'
        ? '请检查语义索引与筛选条件，或改用关键词检索'
        : '检索未完成，请检查条件或稍后重试';
  } finally {
    busy.value = false;
  }
}
watch(
  quote,
  () => {
    refs.value = [];
    checkMsg.value = '';
  },
  { flush: 'sync' },
);
async function verify(value) {
  if (checking.value) return;
  quote.value = value;
  checking.value = true;
  refs.value = [];
  try {
    const list = await regulationApi.resolveRefs(value);
    if (value !== quote.value) return;
    refs.value = list || [];
    checkMsg.value = list?.length
      ? '仅为库内文本匹配，需核对版本和适用时间。'
      : '未识别条号，请检查法名及条号';
  } catch {
    checkMsg.value = '查询失败，请稍后重试';
  } finally {
    checking.value = false;
  }
}
onMounted(async () => {
  if (!initial) return;
  const ids = [...new Set(initial.split(','))];
  if (ids.length > 8 || !ids.every(id => /^[1-9][0-9]{0,14}$/.test(id))) {
    message.value = '请选择最多 8 篇案例';
    return;
  }
  const results = await Promise.allSettled(ids.map(id => caseApi.getById(id)));
  let missing = 0;
  for (const result of results) {
    if (result.status !== 'fulfilled' || !result.value) missing++;
    else if (!has(result.value)) toggle(result.value);
  }
  if (missing) message.value = missing + ' 篇案例无法载入，请核实是否仍在架';
});
</script>
