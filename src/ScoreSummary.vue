<script setup lang="ts">
import { computed } from 'vue'
import { Award, ChevronDown } from 'lucide-vue-next'
import titles from './config/score-titles.json'

const props = defineProps<{ scores: Record<string, number>; available: number; dark?: boolean }>()
const values = computed(() => Object.values(props.scores))
const total = computed(() => values.value.reduce((sum, score) => sum + score, 0))
const average = computed(() => values.value.length ? total.value / values.value.length : null)
const rank = computed(() => average.value === null ? null : [...titles].reverse().find(item => average.value! >= item.minScore))
</script>

<template>
  <section class="score-summary" :class="{dark}" aria-label="目前总得分">
    <div class="score-summary-main" aria-live="polite">
      <div class="total-score">
        <span class="total-score-label">目前总得分为</span>
        <strong class="total-score-value">{{total}} <small>分</small></strong>
        <span class="score-progress">已计分 {{values.length}} / {{available}} 段经历</span>
      </div>
      <div class="earned-title" :class="{'not-earned': !rank}">
        <span class="rank-symbol"><Award :size="33" :stroke-width="1.4" aria-hidden="true"/></span>
        <div><span>累计称号</span><strong>{{rank?.name ?? '等待点亮'}}</strong><p>{{rank ? '已计分案例平均 ' + Number(average!.toFixed(1)) + ' 分' : '完成一段经历，领取你的第一个称号。'}}</p></div>
      </div>
    </div>
    <details class="score-rules">
      <summary>称号与计分规则 <ChevronDown :size="17" aria-hidden="true"/></summary>
      <p>总分为各案例最高分之和，重复体验不重复累加。称号按已计分案例的平均分评定，未评分的体验不计入。只统计本次打开页面期间的成绩，刷新后重新计分。</p>
      <ol class="title-levels">
        <li v-for="(title, i) in titles" :key="title.name" :class="{earned:rank?.name === title.name}" :aria-current="rank?.name === title.name ? 'step' : undefined">
          <span>{{String(i + 1).padStart(2, '0')}}</span><b>{{title.name}}</b><small>{{title.minScore}} 分起</small>
        </li>
      </ol>
    </details>
  </section>
</template>

<style scoped>
.score-summary { margin: 0 0 32px; padding: 25px 28px 0; border: 1px solid #c6d8df; border-radius: 16px; background: #eaf1f4; color: #233d4c; }
.score-summary-main { display:flex; align-items:center; justify-content:space-between; gap:24px; padding-bottom:22px; }
.total-score { display:grid; grid-template-columns:auto auto; align-items:baseline; column-gap:16px; row-gap:5px; }
.total-score-label { font-size:var(--type-body); }
.total-score-value { font-size:clamp(36px,4vw,48px); line-height:1.2; }
.total-score-value small { font-size:18px; font-weight:400; }
.score-progress { grid-column:1 / -1; font-size:var(--type-caption); color:#496576; }
.earned-title { display:flex; align-items:center; gap:16px; }
.rank-symbol { display:grid; place-items:center; width:64px; height:64px; flex:none; border:1px solid #c1a879; background:#f9eed9; border-radius:50%; color:#866424; }
.earned-title span:not(.rank-symbol) { font-size:var(--type-caption); color:#496576; }
.earned-title strong { display:block; margin:3px 0; color:#67491b; font-size:var(--type-section); font-weight:600; }
.earned-title p { margin:0; font-size:var(--type-caption); line-height:1.6; }
.not-earned .rank-symbol { background:#e1e9ed; border-color:#bacdd5; color:#547180; }
.not-earned strong { color:#547180; }
.score-rules { border-top:1px solid #c6d8df; }
.score-rules[open] { padding-bottom:24px; }
.score-rules summary { display:flex; align-items:center; justify-content:space-between; min-height:48px; gap:10px; cursor:pointer; font-size:var(--type-caption); list-style:none; }
.score-rules summary svg { transition:transform 0.22s ease; }
.score-rules summary::-webkit-details-marker { display:none; }
.score-rules[open] summary svg { transform:rotate(180deg); }
.score-rules summary:focus-visible { outline:2px solid #6d99ae; outline-offset:3px; }
.score-rules p { margin:0 0 18px; font-size:var(--type-caption); line-height:1.75; }
.title-levels { list-style:none; padding:0; margin:0; display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:12px; }
.title-levels li { display:grid; gap:5px; border:1px solid #bacdd5; border-radius:10px; padding:12px; }
.title-levels span,.title-levels small { font-size:15px; }
.title-levels b { font-size:17px; font-weight:600; }
.title-levels .earned { border-color:#a5803e; background:#f6ead3; color:#67491b; }
.score-summary.dark { background:#1b303c; border-color:#47606d; color:#e5edf0; }
.score-summary.dark .score-progress,.score-summary.dark .earned-title span:not(.rank-symbol) { color:#b9cdd6; }
.score-summary.dark .earned-title strong { color:#ecd1a7; }
.score-summary.dark .not-earned strong { color:#d6e2e7; }
.score-summary.dark .score-rules { border-color:#47606d; }
.score-summary.dark .title-levels li { border-color:#526d7b; }
.score-summary.dark .title-levels .earned { color:#f4ddb9; background:#37423d; border-color:#b99762; }
@media(max-width:760px) {
  .score-summary { padding:20px 20px 0; }
  .score-summary-main { align-items:flex-start; flex-direction:column; gap:20px; }
  .rank-symbol { width:52px; height:52px; }
  .title-levels { grid-template-columns:1fr; gap:8px; }
  .title-levels li { grid-template-columns:auto 1fr auto; align-items:center; gap:12px; }
}
</style>
