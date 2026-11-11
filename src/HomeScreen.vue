<script setup lang="ts">
import { ArrowUpRight, ArrowRight, Clock3, Fingerprint, MessageCircle, Phone, Play, RotateCcw } from 'lucide-vue-next'
import type { CaseInfo } from './types'
defineProps<{ cases: CaseInfo[]; lastActive: string; busy: boolean }>()
defineEmits<{start:[item: CaseInfo]; resume:[id: string]}>()
</script>
<template>
  <div class="new-home">
    <div class="home-intro"><div><span class="home-kicker"><i></i> 识局 · 情境体验计划</span><h1>如果是你，<br>故事会怎么继续<span>？</span></h1><p><span>这些故事取材于真实经历。</span><br><span>选一段，从当事人的位置，</span><span>看看接下来会发生什么。</span></p></div><div class="home-index"><Fingerprint :size="66" :stroke-width=".7"/><span>亲历 · 判断 · 回看</span><small>INTERACTIVE STORIES</small></div></div>
    <button class="new-resume" v-if="lastActive" @click="$emit('resume',lastActive)" :disabled="busy"><span><RotateCcw :size="18"/>上次的经历已经保存。</span><b>继续上次 <ArrowRight :size="18"/></b></button>
    <div class="story-section-title"><span>选择一段经历</span><small>{{String(cases.length).padStart(2,'0')}} STORY</small></div>
    <article v-for="(item,i) in cases" :key="item.id" class="featured-story" :class="{'text-story': item.id !== 'service-call'}"><div v-if="item.id === 'service-call'" class="story-visual"><div class="visual-halo"></div><div class="visual-grid"></div><span class="visual-chapter">CHAPTER {{String(i+1).padStart(2,'0')}}</span><div class="preview-device"><div class="preview-island"></div><span>16:42</span><div class="preview-caller"><Phone :size="28"/><h3>澄云服务联络</h3><p>未存入通讯录</p></div><div class="preview-call-actions"><i><Phone :size="21"/></i><i><Phone :size="21"/></i></div></div><div class="visual-message"><MessageCircle :size="20"/><div>一条新消息<small>“关于您账户中的一项服务……”</small></div></div><span class="visual-time">TUESDAY<br><b>16:42</b></span></div><div class="story-description"><div class="story-meta"><span>{{item.tags.slice(0, 2).join(' / ')}}</span><span>{{String(i+1).padStart(2,'0')}}</span></div><h2>{{item.title}}</h2><p>{{item.summary}}</p><div class="story-features"><template v-if="item.id === 'service-call'"><span>模拟手机</span><span>多应用探索</span></template><span>分支回看</span></div><button class="enter-story" @click="$emit('start',item)">{{item.id === 'service-call' ? '进入这个下午' : '进入这段经历'}} <ArrowUpRight :size="23"/></button><div class="story-duration"><Clock3 :size="15"/>{{item.duration}}<span>可随时暂停</span></div></div></article>
    <div class="home-principles"><div><span>01 / 亲历</span><h3>进入另一个日常</h3><p>看看眼前发生了什么，听听在场的人怎么说。</p></div><div><span>02 / 判断</span><h3>你的动作推动故事</h3><p>继续追问，离开对话查看信息，或在任何时刻停下来。</p></div><div><span>03 / 回看</span><h3>再试另一种可能</h3><p>结束后连接证据与选择，回到关键时刻，开启新的分支。</p></div></div>
    <footer class="new-home-footer"><span>第 16 组 · 反诈宣传队</span><span>所有身份、业务与操作均为教学模拟</span><span>SHIJU / 2026</span></footer>
  </div>
</template>

<style scoped>
.featured-story.text-story { grid-template-columns: 1fr; min-height: auto; }
</style>
