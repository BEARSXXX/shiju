<script setup lang="ts">
import { computed } from 'vue'
import { ArrowUpRight, Clock3, Fingerprint, Plus } from 'lucide-vue-next'
import CourtyardArt from './CourtyardArt.vue'
import onboardingCover from './assets/onboarding-interview.png'
import keysCover from './assets/keys-handover.png'
import orderCover from './assets/old-order-headphones.png'
import ScoreSummary from './ScoreSummary.vue'
import type { CaseInfo } from './types'
const props = defineProps<{ cases: CaseInfo[]; busy: boolean; scores: Record<string, number> }>()
// Four shared case slots; each published case replaces a placeholder.
const pendingCount = computed(() => Math.max(0, 4 - props.cases.length))
const covers: Record<string, {src: string; alt: string}> = {
  'onboarding-monday': {src: onboardingCover, alt: '求职者在办公室与招聘联系人交流，桌上放着文件夹和电脑'},
  'keys-in-hand': {src: keysCover, alt: '实习生在明亮的公寓门口试用钥匙，与租房对接人确认交接'},
  'order-from-last-year': {src: orderCover, alt: '书桌上的耳机、旧包装、购物袋与收据，旁边放着手机'},
}
defineEmits<{start:[item: CaseInfo]}>()
</script>
<template>
  <div class="new-home">
    <div class="home-intro"><div><span class="home-kicker"><i></i> 识局 · 情境体验计划</span><h1>如果是你，<br>故事会怎么继续<span>？</span></h1><p>这里会有暗藏骗局的经历，也会有不涉及诈骗、只需办好一件事的日常。<br>按你的判断推进事情、保护自己，看看最后能得多少分。</p></div><div class="home-index"><Fingerprint :size="66" :stroke-width=".7"/><span>亲历 · 判断 · 回看</span><small>INTERACTIVE STORIES</small></div></div>
    <ScoreSummary :scores="scores" :available="cases.length" dark />
    <div class="story-section-title"><span>选择一段经历</span><small>{{cases.length}} 段可体验<span v-if="pendingCount"> · {{pendingCount}} 段待添加</span></small></div>
    <article v-for="(item,i) in cases" :key="item.id" class="featured-story" :class="{'text-story':item.id !== 'extra-700' && !covers[item.id]}">
      <div v-if="item.id === 'extra-700'" class="cover-scene"><CourtyardArt/></div>
      <div v-else-if="covers[item.id]" class="cover-scene"><img :src="covers[item.id]!.src" :alt="covers[item.id]!.alt" decoding="async" /></div>
      <div class="story-description"><div class="story-meta"><span>{{item.tags.join(' / ')}}</span><span>{{String(i+1).padStart(2,'0')}}</span></div><h2>{{item.title}}</h2><p>{{item.summary}}</p><button class="enter-story" @click="$emit('start',item)">进入这段经历 <ArrowUpRight :size="23"/></button><div class="story-duration"><Clock3 :size="15"/>{{item.duration}}</div></div>
    </article>
    <section v-if="pendingCount" class="pending-stories" aria-label="待添加的案例">
      <article v-for="slot in pendingCount" :key="slot" class="pending-story" :aria-label="`案例 ${cases.length + slot}，待添加`">
        <div class="pending-meta"><span>经历 {{String(cases.length + slot).padStart(2,'0')}}</span><Plus :size="24" :stroke-width="1.2" aria-hidden="true"/></div>
        <h3>待添加</h3>
        <p>新的经历，正在准备。</p>
      </article>
    </section>
    <div class="home-principles"><div><span>01 / 亲历</span><h3>进入另一个日常</h3><p>看看眼前发生了什么，听听在场的人怎么说。</p></div><div><span>02 / 判断</span><h3>你的动作推动故事</h3><p>继续追问，离开对话查看信息，或在任何时刻停下来。</p></div><div><span>03 / 结果</span><h3>看看这次的得分</h3><p>完成后查看本次分数，以及你的选择带来的后果。</p></div></div>
    <footer class="new-home-footer"><span>第 16 组 · 反诈宣传队</span><span>所有身份、业务与操作均为教学模拟</span><span>SHIJU / 2026</span></footer>
  </div>
</template>

<style scoped>
.cover-scene{min-height:190px;overflow:hidden;position:relative}.cover-scene svg{position:absolute;inset:0;}
.cover-scene img{position:absolute;left:0;top:50%;width:100%;height:auto;aspect-ratio:1000/395;transform:translateY(-50%);display:block;object-fit:cover;object-position:center;}
.featured-story.text-story { grid-template-columns: 1fr; min-height: auto; }
.featured-story + .featured-story { margin-top: 24px; }
.home-intro > div:first-child { min-width: 0; flex: 1; }
.home-index { flex: none; }
.story-section-title { flex-wrap: wrap; gap: 8px 20px; }
.story-section-title small { letter-spacing: .03em; }
.pending-stories { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 20px; margin-top: 24px; }
.pending-story { min-height: 190px; padding: 25px; border: 1px dashed #57707d; border-radius: 16px; background: #152733; }
.pending-meta { display: flex; align-items: center; justify-content: space-between; color: #b6c9d2; font-size: var(--type-caption); }
.pending-meta svg { color: #9eb6c1; }
.pending-story h3 { margin: 28px 0 8px; font-size: var(--type-section); font-weight: 500; color: #d6e2e7; }
.pending-story p { margin: 0; font-size: var(--type-label); color: #adc4cf; line-height: 1.6; }
@media(max-width:680px) {
  .pending-stories { grid-template-columns: 1fr; gap: 14px; }
  .pending-story { min-height: 150px; padding: 22px; }
  .pending-story h3 { margin-top: 20px; }
}
</style>
