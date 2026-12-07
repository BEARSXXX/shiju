<script setup lang="ts">
import { ref, computed, onActivated } from 'vue'
import { ShieldCheck, TriangleAlert, CircleHelp } from 'lucide-vue-next'
import { apps, kindNotes, checkApp } from './appBook'
import { appHandoff } from './handoff'
import './appCheck.css'

const name = ref('')
const checked = ref(false)
const matches = computed(() => checked.value ? checkApp(name.value) : [])
const examples = ['向日葵', 'ToDesk', '腾讯会议', '电报', '国家反诈中心']
const kinds = ['远程控制', '屏幕共享', '转移聊天', '官方反诈'] as const

function tryExample(value: string) {
  name.value = value
  checked.value = true
}

// 从消息疑点检查跳过来时，自动填入软件名并查一次
onActivated(() => {
  if (!appHandoff.value) return
  tryExample(appHandoff.value)
  appHandoff.value = ''
})
</script>

<template>
  <section class="tool-panel app-check">
    <h2>这个 App 该不该装</h2>
    <p class="app-intro">有人让你下载某个软件？输入软件名，看看它是做什么的，被陌生人要求安装时意味着什么。</p>

    <label>软件名称<input v-model="name" @input="checked=false" @keydown.enter="name.trim() && (checked=true)" maxlength="40" placeholder="例如 向日葵、腾讯会议"></label>
    <div class="tool-actions">
      <button class="tool-primary" :disabled="!name.trim()" @click="checked=true">查一查</button>
      <button v-if="name" @click="name='';checked=false">清空</button>
    </div>
    <div class="app-examples">试试：<button v-for="e in examples" :key="e" @click="tryExample(e)">{{e}}</button></div>

    <div v-if="checked" aria-live="polite">
      <article v-for="app in matches" :key="app.name" class="app-result" :class="kindNotes[app.kind].risk">
        <h3>
          <ShieldCheck v-if="kindNotes[app.kind].risk==='safe'" :size="22"/>
          <TriangleAlert v-else :size="22"/>
          {{app.name}}<span class="app-tag">{{app.kind}}</span>
        </h3>
        <p>{{kindNotes[app.kind].what}}</p>
        <p class="app-tip">{{kindNotes[app.kind].advice}}</p>
      </article>
      <article v-if="!matches.length" class="app-result unknown">
        <h3><CircleHelp :size="22"/>没有收录这个软件</h3>
        <p>查不到不代表它安全。先想一想：是谁让你装的？如果是刚认识的人、自称客服或警察的人，并且装完要你开权限、共享屏幕或转账，就先别装。</p>
        <p class="app-tip">真要安装软件，请从手机自带的应用商店下载，不要点对方发来的链接或二维码。</p>
      </article>
    </div>

    <details class="app-book">
      <summary>查看收录的软件（{{apps.length}} 个）</summary>
      <div v-for="k in kinds" :key="k" class="app-group">
        <b>{{k}}</b>
        <span>{{apps.filter(a => a.kind===k).map(a => a.name).join('、')}}</span>
      </div>
    </details>
  </section>
</template>
