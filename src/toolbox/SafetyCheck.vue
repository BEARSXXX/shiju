<script setup lang="ts">
import { onMounted } from 'vue'
import { ArrowRight, ExternalLink, FileSearch, KeyRound, Link2, QrCode, Radar, ShieldCheck } from 'lucide-vue-next'
import QrPreview from './QrPreview.vue'
import FileCheck from './FileCheck.vue'
import type { SafetyTab } from './safetyNavigation'
import { refreshThreatBookStatus, threatbookState } from './threatbookState'

defineEmits<{ 'open-tool': [id: string] }>()
const tab = defineModel<SafetyTab>('tab', { default: 'qr' })
const tabs = [
  { id: 'qr', name: '二维码', hint: '不跳转解码', icon: QrCode },
  { id: 'url', name: '网址链接', hint: '隔离拆域名', icon: Link2 },
  { id: 'file', name: '陌生文件', hint: '不运行验真', icon: FileSearch },
] as const

onMounted(() => { void refreshThreatBookStatus() })

function openExternal(url: string) {
  window.open(url, '_blank', 'noopener,noreferrer')
}

function jumpToTab(target: SafetyTab) {
  tab.value = target
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

function move(event: KeyboardEvent) {
  const index = tabs.findIndex(t => t.id === tab.value)
  const next = event.key === 'ArrowRight' ? (index + 1) % 3 : event.key === 'ArrowLeft' ? (index + 2) % 3 : event.key === 'Home' ? 0 : event.key === 'End' ? 2 : -1
  if (next < 0) return
  event.preventDefault()
  tab.value = tabs[next].id
  ;(event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('[role=tab]')[next]?.focus()
}
</script>

<template>
  <section class="tool-panel safety-check">
    <header class="tool-head compact">
      <div>
        <h2>陌生内容安全预检</h2>
        <p class="tool-head-sub">给陌生二维码、链接和文件套一层本机隔离安检舱：只做静态拆解，绝不访问页面、绝不运行文件。</p>
      </div>
      <span class="tool-privacy-pill"><ShieldCheck :size="14"/>隔离静态预检 · 不联网、不执行</span>
    </header>

    <div class="safety-tabs" role="tablist" aria-label="预检内容类型" @keydown="move">
      <button
        v-for="item in tabs"
        :id="'safety-tab-' + item.id"
        :key="item.id"
        role="tab"
        :aria-selected="tab === item.id"
        aria-controls="safety-content"
        :tabindex="tab === item.id ? 0 : -1"
        @click="tab = item.id"
      >
        <component :is="item.icon" :size="16" aria-hidden="true"/>
        <span>{{ item.name }}</span>
      </button>
    </div>

    <div id="safety-content" role="tabpanel" :aria-labelledby="'safety-tab-' + tab">
      <Transition name="tab-swap" mode="out-in">
        <KeepAlive>
          <FileCheck v-if="tab === 'file'" key="file" embedded @open-tool="$emit('open-tool', $event)"/>
          <QrPreview v-else :key="tab" :mode="tab" embedded @open-tool="$emit('open-tool', $event)"/>
        </KeepAlive>
      </Transition>
    </div>

    <!-- 微步在线云端威胁情报配额总览 & 个人免费自配引导 -->
    <section class="tb-hub" aria-label="微步在线威胁情报配额与自配引导">
      <div class="tb-hub-head">
        <div class="tb-hub-title">
          <Radar :size="16"/>
          <div>
            <strong>云端权威威胁情报支持：微步在线（ThreatBook）</strong>
            <p>本机静态预检完全离线免费；按需复核时可一键调用微步多引擎病毒库、云沙箱、域名失陷与 IP 信誉接口（已开启本机缓存，重复查询不重复扣额）。</p>
          </div>
        </div>
        <span class="tb-conn-pill" :class="{ on: threatbookState.configured }">
          {{ threatbookState.configured ? '已接入微步免费 API' : '未配置 API Key（支持免费自配）' }}
        </span>
      </div>

      <div class="tb-quota-grid">
        <button type="button" class="tb-q-item" @click="jumpToTab('file')">
          <span class="tb-q-name">文件指纹查毒（含 28 引擎）</span>
          <div class="tb-q-nums">
            <b>{{ threatbookState.quotas.file_report.remaining }}</b>
            <small>/ {{ threatbookState.quotas.file_report.limit }} 次（{{ threatbookState.quotas.file_report.period_cn }}重置）</small>
          </div>
          <span class="tb-q-go">去「陌生文件」拖入后点击 <ArrowRight :size="12"/></span>
        </button>
        <button type="button" class="tb-q-item" @click="jumpToTab('file')">
          <span class="tb-q-name">云沙箱深度上传分析</span>
          <div class="tb-q-nums">
            <b>{{ threatbookState.quotas.file_upload.remaining }}</b>
            <small>/ {{ threatbookState.quotas.file_upload.limit }} 次（{{ threatbookState.quotas.file_upload.period_cn }}重置）</small>
          </div>
          <span class="tb-q-go">去「陌生文件」授权上传 <ArrowRight :size="12"/></span>
        </button>
        <button type="button" class="tb-q-item" @click="jumpToTab('url')">
          <span class="tb-q-name">域名失陷检测（DNS）</span>
          <div class="tb-q-nums">
            <b>{{ threatbookState.quotas.dns.remaining }}</b>
            <small>/ {{ threatbookState.quotas.dns.limit }} 次（{{ threatbookState.quotas.dns.period_cn }}重置）</small>
          </div>
          <span class="tb-q-go">去「网址链接」预览后查询 <ArrowRight :size="12"/></span>
        </button>
        <button type="button" class="tb-q-item" @click="jumpToTab('url')">
          <span class="tb-q-name">IP 信誉与归属情报</span>
          <div class="tb-q-nums">
            <b>{{ threatbookState.quotas.ip_reputation.remaining }}</b>
            <small>/ {{ threatbookState.quotas.ip_reputation.limit }} 次（{{ threatbookState.quotas.ip_reputation.period_cn }}重置）</small>
          </div>
          <span class="tb-q-go">去「网址链接」贴 IP 链接 <ArrowRight :size="12"/></span>
        </button>
      </div>

      <details class="tb-guide">
        <summary><KeyRound :size="14"/>额度不够或想独立使用？关注微步在线，3 步免费领取自己的永久个人 API</summary>
        <div class="tb-guide-body">
          <p class="tb-intro">
            <strong>微步在线（ThreatBook）</strong>是国内领先的威胁情报与云沙箱安全厂商，其 <b>X 情报社区</b>与<b>微步云沙箱</b>向个人开发者、学生及安全学习者长期开放免费社区配额（无需绑卡：文件查毒与云沙箱各 300 次/天、域名失陷与 IP 信誉各 20 次/月）。
          </p>
          <ol class="tb-steps">
            <li>访问微步 <b>X 情报社区</b> 或 <b>微步云沙箱</b> 免费注册登录账号；</li>
            <li>在顶部导航进入 <b>「API &amp; MCP → API 管理」</b>，复制你的个人 <code>API Key</code>；</li>
            <li>在本机设置系统环境变量 <code>SHIJU_THREATBOOK_API_KEY=你的Key</code> 后重启识局，即可独享自己的免费云端查毒与威胁情报额度。</li>
          </ol>
          <div class="tb-guide-links">
            <button type="button" class="tb-ext-btn" @click="openExternal('https://x.threatbook.com/v5/myApi')">
              <span>前往微步 X 情报社区领免费 Key</span><ExternalLink :size="12"/>
            </button>
            <button type="button" class="tb-ext-btn secondary" @click="openExternal('https://s.threatbook.com/')">
              <span>了解微步在线云沙箱</span><ExternalLink :size="12"/>
            </button>
          </div>
        </div>
      </details>
    </section>

    <p class="scope-note">隔离边界说明：所有解码、域名分析与文件头读取均在浏览器内存中静态完成，不会发起外部网络请求或执行文件；隔离实景截图与微步云端威胁情报仅在用户主动点击对应按钮后触发。本工具并非杀毒软件，高疑点文件仍请直接删除或使用专业安全软件复查。</p>
  </section>
</template>

<style scoped>
.tool-head.compact { margin-bottom:12px; padding-bottom:10px; align-items:center; }
.safety-tabs { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:8px; margin:0 0 14px; padding:5px; border-radius:11px; background:#edf3f5; border:1px solid #d4e0e4; }
.safety-tabs button { display:inline-flex; align-items:center; justify-content:center; gap:7px; padding:9px 10px; border:0; border-radius:8px; background:transparent; color:#31505e; font-size:16px; font-weight:600; transition:all .15s; }
.safety-tabs button:hover { background:#ffffff9e; }
.safety-tabs [aria-selected=true] { background:#234a5a; color:#fff; box-shadow:0 2px 8px #18364226; }
.tb-hub { margin-top:16px; padding:12px 14px; border-radius:11px; background:#f3f8fa; border:1px solid #cde0e6; display:grid; gap:10px; }
.tb-hub-head { display:flex; align-items:flex-start; justify-content:space-between; gap:10px; flex-wrap:wrap; }
.tb-hub-title { display:flex; align-items:flex-start; gap:8px; color:#1c4555; flex:1; min-width:240px; }
.tb-hub-title svg { flex:none; margin-top:2px; color:#215b70; }
.tb-hub-title strong { display:block; font-size:15.5px; color:#173947; }
.tb-hub-title p { margin:3px 0 0; font-size:14px; color:#4f6975; line-height:1.5; }
.tb-conn-pill { flex:none; padding:3px 10px; border-radius:999px; background:#eef2f4; border:1px solid #cad7dc; color:#4c6572; font-size:13px; font-weight:700; }
.tb-conn-pill.on { background:#e4f4eb; border-color:#aad4bc; color:#1a5a3a; }
.tb-quota-grid { display:grid; grid-template-columns:repeat(4, minmax(0, 1fr)); gap:8px; }
.tb-q-item { padding:11px 13px; border-radius:12px; background:#fff; border:0; box-shadow:0 1px 4px rgba(0,0,0,0.04); display:grid; gap:4px; text-align:left; cursor:pointer; transition:all .16s ease; }
.tb-q-item:hover { transform:translateY(-2px); box-shadow:0 6px 16px rgba(0,113,227,0.12); }
.tb-q-name { font-size:14px; color:#515154; font-weight:600; }
.tb-q-nums { display:flex; align-items:baseline; gap:4px; flex-wrap:wrap; }
.tb-q-nums b { font-size:18px; font-family:ui-monospace,Consolas,monospace; color:#1d1d1f; }
.tb-q-nums small { font-size:13px; color:#86868b; }
.tb-q-go { display:inline-flex; align-items:center; gap:3px; margin-top:3px; font-size:14px; font-weight:600; color:#0071e3; }
.tb-guide { padding:8px 11px; border-radius:8px; background:#fff; border:1px dashed #9fc0cb; font-size:14.5px; }
.tb-guide summary { display:flex; align-items:center; gap:6px; cursor:pointer; font-weight:600; color:#1d4b5d; }
.tb-guide-body { margin-top:9px; display:grid; gap:8px; }
.tb-intro { margin:0; font-size:14.5px; color:#35515e; line-height:1.6; }
.tb-steps { margin:0; padding-left:18px; display:grid; gap:4px; font-size:14px; color:#445f6c; line-height:1.55; }
.tb-steps code { padding:1px 5px; border-radius:4px; background:#edf4f6; color:#193e4d; font-size:13px; }
.tb-guide-links { display:flex; flex-wrap:wrap; gap:8px; }
.tb-ext-btn { display:inline-flex; align-items:center; gap:5px; padding:6px 12px; border-radius:7px; background:#234a5a; border:1px solid #234a5a; color:#fff; font-size:14px; font-weight:600; }
.tb-ext-btn:hover { filter:brightness(1.08); }
.tb-ext-btn.secondary { background:#edf5f7; border-color:#a8c4ce; color:#1e4a5b; }
.tb-ext-btn.secondary:hover { background:#dfeef2; filter:none; }
.scope-note { margin:14px 0 0; padding-top:10px; border-top:1px solid #e1eaed; font-size:14.5px; line-height:1.6; color:#5d7480; }
@media(max-width:860px) {
  .tb-quota-grid { grid-template-columns:repeat(2, minmax(0, 1fr)); }
}
@media(max-width:520px) {
  .safety-tabs button { font-size:15px; padding:8px 6px; gap:4px; }
  .tb-quota-grid { grid-template-columns:1fr; }
}
</style>
