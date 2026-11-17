<script setup lang="ts">
import { ArrowUpRight, Clock3, Fingerprint } from 'lucide-vue-next'
import CourtyardArt from './CourtyardArt.vue'
import type { CaseInfo } from './types'
defineProps<{ cases: CaseInfo[]; busy: boolean }>()
defineEmits<{start:[item: CaseInfo]}>()
</script>
<template>
  <div class="new-home">
    <div class="home-intro"><div><span class="home-kicker"><i></i> 识局 · 情境体验计划</span><h1>如果是你，<br>故事会怎么继续<span>？</span></h1><p><span>这些故事取材于真实经历。</span><br><span>选一段，从当事人的位置，</span><span>看看接下来会发生什么。</span></p></div><div class="home-index"><Fingerprint :size="66" :stroke-width=".7"/><span>亲历 · 判断 · 回看</span><small>INTERACTIVE STORIES</small></div></div>
    <div class="story-section-title"><span>选择一段经历</span><small>{{String(cases.length).padStart(2,'0')}} STORY</small></div>
    <article v-for="(item,i) in cases" :key="item.id" class="featured-story" :class="{'text-story':item.id !== 'extra-700'}">
      <div v-if="item.id === 'extra-700'" class="cover-scene"><CourtyardArt/></div>
      <div class="story-description"><div class="story-meta"><span>{{item.tags.join(' / ')}}</span><span>{{String(i+1).padStart(2,'0')}}</span></div><h2>{{item.title}}</h2><p>{{item.summary}}</p><button class="enter-story" @click="$emit('start',item)">进入这段经历 <ArrowUpRight :size="23"/></button><div class="story-duration"><Clock3 :size="15"/>{{item.duration}}</div></div>
    </article>
    <div class="home-principles"><div><span>01 / 亲历</span><h3>进入另一个日常</h3><p>看看眼前发生了什么，听听在场的人怎么说。</p></div><div><span>02 / 判断</span><h3>你的动作推动故事</h3><p>继续追问，离开对话查看信息，或在任何时刻停下来。</p></div><div><span>03 / 结果</span><h3>看看这次的得分</h3><p>完成后查看本次分数，以及你的选择带来的后果。</p></div></div>
    <footer class="new-home-footer"><span>第 16 组 · 反诈宣传队</span><span>所有身份、业务与操作均为教学模拟</span><span>SHIJU / 2026</span></footer>
  </div>
</template>

<style scoped>
.cover-scene{min-height:190px;overflow:hidden;position:relative}.cover-scene svg{position:absolute;inset:0;}
.featured-story.text-story { grid-template-columns: 1fr; min-height: auto; }
</style>
