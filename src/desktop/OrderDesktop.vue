<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import {
  ArrowUp, BatteryFull, CheckCircle2, FileText, FolderOpen, MessageSquare,
  Pause, ShieldCheck, Signal, Smartphone, Wifi, X
} from 'lucide-vue-next'
import type { Action, Message, OpenedTool, Session } from '../types'
import SceneDialog from '../SceneDialog.vue'
import { useDialogFocus } from '../useDialogFocus'

const props = defineProps<{ session: Session; busy: boolean; tool: OpenedTool | null; error: string }>()
const emit = defineEmits<{ action: [id: string, text?: string]; leave: []; 'close-tool': [] }>()

const paused = ref(false)
const consent = ref<Action | null>(null)
const file = ref(false)
const draft = ref('')
const tab = ref<'sms' | 'files'>('sms')
const streamEl = ref<HTMLElement | null>(null)

useDialogFocus(() => paused.value || Boolean(consent.value) || file.value, '.order-phone-stage')

const actions = computed(() => props.session.actions.filter(a => a.id !== 'stop'))

// 按时间顺序展示全部真实短信与系统提示，形成完整连续对话流
const chatMessages = computed<Message[]>(() =>
  props.session.messages.filter(m => m.text?.trim() || m.card)
)

// 当前顶部联系人随对话对象动态切换（周琪 vs 自行联系的门店服务台）
const activeActorKey = computed(() => {
  for (let i = chatMessages.value.length - 1; i >= 0; i--) {
    const m = chatMessages.value[i]
    if (m.role === 'actor' && m.actor && m.actor !== 'self') return m.actor
  }
  return 'zhou'
})

const contactHeader = computed(() => {
  const actor = props.session.actors[activeActorKey.value]
  if (activeActorKey.value === 'desk') {
    return {
      initial: actor?.initial || '店',
      name: '青禾生活馆 · 门店服务台',
      sub: '原小票官方服务通道 · 模拟',
      tone: 'desk',
    }
  }
  return {
    initial: actor?.initial || '周',
    name: `${actor?.name || '周琪'} · 青禾生活馆售后`,
    sub: '短信 / 彩信 · 1069 0821 0416',
    tone: 'zhou',
  }
})

function showSenderHeader(index: number): boolean {
  const cur = chatMessages.value[index]
  if (!cur || cur.role !== 'actor' || !cur.actor || cur.actor === 'self') return false
  if (index === 0) return true
  const prev = chatMessages.value[index - 1]
  return prev.role !== 'actor' || prev.actor !== cur.actor
}

function actorName(key: string | null): string {
  if (!key) return '系统'
  return props.session.actors[key]?.name || '售后联系人'
}

function actorInitial(key: string | null): string {
  if (!key) return '讯'
  return props.session.actors[key]?.initial || '讯'
}

async function scrollToBottom() {
  await nextTick()
  if (streamEl.value) {
    streamEl.value.scrollTop = streamEl.value.scrollHeight
  }
}

watch(() => chatMessages.value.length, () => {
  if (tab.value === 'sms') void scrollToBottom()
}, { immediate: true })

watch(tab, (v) => {
  if (v === 'sms') void scrollToBottom()
})

function choose(a: Action) {
  if (a.confirm) consent.value = a
  else emit('action', a.id)
}

function open(id: string) {
  file.value = true
  emit('close-tool')
  emit('action', 'tool:' + id)
}

function confirm() {
  if (consent.value) {
    emit('action', consent.value.id)
    consent.value = null
  }
}

function ask() {
  if (draft.value.trim()) {
    emit('action', 'system:say', draft.value.trim())
    draft.value = ''
  }
}
</script>

<template>
  <section class="order-phone-stage" aria-label="旧订单售后手机短信">
    <!-- 顶部克制环境栏 -->
    <header class="stage-bar">
      <div class="stage-bar-left">
        <Smartphone :size="17"/>
        <strong>一年前的那笔订单</strong>
        <span class="stage-chip">手机短信对话模拟</span>
      </div>
      <div class="stage-bar-right">
        <span class="stage-phase">当前进度：{{ session.phase }}</span>
        <button type="button" class="stage-pause-btn" @click="paused = true">
          <Pause :size="15"/>暂停
        </button>
      </div>
    </header>

    <!-- 主体：居中 iPhone 手机短信 + 右侧轻量提示卡 -->
    <div class="stage-main">
      <div class="iphone-shell">
        <div class="iphone-screen">
          <!-- iOS 顶部状态栏 + 灵动岛 -->
          <div class="ios-status">
            <time>{{ session.scene.clock }}</time>
            <span class="ios-island" aria-hidden="true"></span>
            <div class="ios-icons" aria-hidden="true">
              <Signal :size="14"/>
              <Wifi :size="14"/>
              <BatteryFull :size="17"/>
            </div>
          </div>

          <!-- 短信应用顶栏 -->
          <header v-if="tab === 'sms'" class="sms-nav">
            <div class="sms-contact">
              <span class="sms-avatar" :class="contactHeader.tone">{{ contactHeader.initial }}</span>
              <div class="sms-contact-meta">
                <h1>{{ contactHeader.name }}</h1>
                <small>{{ contactHeader.sub }}</small>
              </div>
            </div>
            <button type="button" class="nav-records-btn" @click="tab = 'files'; file = false">
              <FolderOpen :size="15"/>
              <span>记录</span>
              <b>{{ session.tools.length }}</b>
            </button>
          </header>

          <!-- 我的记录顶栏 -->
          <header v-else class="sms-nav files-nav">
            <div class="sms-contact-meta">
              <h1>我的订单与购物记录</h1>
              <small>本地留存凭证 · 切换查看不会触发领取</small>
            </div>
            <button type="button" class="nav-back-sms" @click="tab = 'sms'; file = false">
              返回短信
            </button>
          </header>

          <!-- ==================== 视图 A：手机短信连续对话流 ==================== -->
          <template v-if="tab === 'sms'">
            <div ref="streamEl" class="sms-stream" role="log" aria-live="polite" aria-label="短信对话记录">
              <div class="sms-date-pill">{{ session.scene.day }} {{ session.scene.clock }} · 短信 / 彩信</div>

              <template v-for="(msg, idx) in chatMessages" :key="msg.id">
                <!-- 用户自己发出的短信（右侧绿色气泡） -->
                <div v-if="msg.role === 'user'" class="msg-row is-user">
                  <div class="bubble user-bubble">{{ msg.text }}</div>
                </div>

                <!-- 旁白 / 本人翻查动作（居中轻量系统提示条） -->
                <div v-else-if="msg.role === 'system' || msg.actor === 'self'" class="msg-row is-note">
                  <div v-if="msg.text" class="note-pill">{{ msg.text }}</div>
                  <section v-if="msg.card" class="sms-rich-card">
                    <small>{{ msg.card.eyebrow }}</small>
                    <h2>{{ msg.card.title }}</h2>
                    <dl>
                      <div v-for="row in msg.card.rows" :key="row.label">
                        <dt>{{ row.label }}</dt>
                        <dd>{{ row.value }}</dd>
                      </div>
                    </dl>
                    <p v-if="msg.card.note">{{ msg.card.note }}</p>
                  </section>
                </div>

                <!-- 对方发来的短信（左侧灰白气泡 + 联系人标识） -->
                <div v-else class="msg-row is-incoming">
                  <div v-if="showSenderHeader(idx)" class="incoming-sender">
                    <span class="mini-av" :class="msg.actor === 'desk' ? 'desk' : 'zhou'">{{ actorInitial(msg.actor) }}</span>
                    <span>{{ actorName(msg.actor) }}</span>
                    <small v-if="msg.actor === 'desk'" class="desk-tag">自行联系的官方服务台</small>
                  </div>
                  <div v-if="msg.text" class="bubble incoming-bubble" :class="{ 'is-desk': msg.actor === 'desk' }">
                    {{ msg.text }}
                  </div>
                  <section v-if="msg.card" class="sms-rich-card">
                    <small>{{ msg.card.eyebrow }}</small>
                    <h2>{{ msg.card.title }}</h2>
                    <dl>
                      <div v-for="row in msg.card.rows" :key="row.label">
                        <dt>{{ row.label }}</dt>
                        <dd>{{ row.value }}</dd>
                      </div>
                    </dl>
                    <p v-if="msg.card.note">{{ msg.card.note }}</p>
                  </section>
                </div>
              </template>
            </div>

            <div v-if="error" class="phone-error" role="alert">{{ error }}</div>

            <!-- 底部回复操作区：快捷回复气泡 + 短信输入框 -->
            <div class="sms-dock">
              <div class="sms-actions" aria-label="快捷回复选项">
                <button
                  v-for="a in actions"
                  :key="a.id"
                  type="button"
                  :class="{ 'is-reject': a.id.startsWith('reject_') }"
                  :disabled="busy"
                  @click="choose(a)"
                >
                  {{ a.label }}
                </button>
              </div>
              <form class="sms-composer" @submit.prevent="ask">
                <input
                  v-model="draft"
                  aria-label="询问售后事项"
                  placeholder="发一条短信回复或追问…"
                  maxlength="400"
                  :disabled="busy"
                />
                <button type="submit" class="sms-send-btn" :disabled="busy || !draft.trim()" aria-label="发送短信">
                  <ArrowUp :size="18"/>
                </button>
              </form>
            </div>
          </template>

          <!-- ==================== 视图 B：手机里的购物记录与凭证 ==================== -->
          <div v-else class="phone-files" aria-label="订单资料夹">
            <p class="files-intro">这里是你手机里保存的购物小票、付款记录和核对后取得的新凭证，点开可随时对照。</p>
            <div class="files-list">
              <button
                v-for="item in session.tools"
                :key="item.id"
                type="button"
                class="file-card"
                :aria-label="item.title"
                :disabled="busy"
                @click="open(item.id)"
              >
                <span class="fc-icon"><FileText :size="20"/></span>
                <span class="fc-text">
                  <strong>{{ item.title }}</strong>
                  <small>{{ item.subtitle }}</small>
                </span>
                <span class="fc-state" :class="{ viewed: item.viewed }">
                  <CheckCircle2 v-if="item.viewed" :size="13"/>
                  {{ item.viewed ? '已查看' : '打开' }}
                </span>
              </button>
            </div>
            <button type="button" class="return-sms-btn" @click="tab = 'sms'; file = false">
              返回短信对话
            </button>
          </div>

          <!-- 手机底部 Tab 栏 -->
          <nav class="ios-tabbar" aria-label="手机视图切换">
            <button type="button" :class="{ active: tab === 'sms' }" @click="tab = 'sms'; file = false">
              <MessageSquare :size="19"/>
              <span>短信对话</span>
            </button>
            <button type="button" :class="{ active: tab === 'files' }" @click="tab = 'files'; file = false">
              <FolderOpen :size="19"/>
              <span>我的购物记录 ({{ session.tools.length }})</span>
            </button>
          </nav>

          <div class="ios-home-bar" aria-hidden="true"><span></span></div>

          <!-- 手机内上拉资料 Sheet 弹窗 -->
          <div v-if="file" class="phone-sheet-backdrop" @click.self="file = false; emit('close-tool')">
            <section class="phone-sheet" role="dialog" aria-modal="true" aria-labelledby="order-file-title">
              <div class="sheet-handle" aria-hidden="true"></div>
              <button type="button" class="sheet-close" aria-label="关闭资料" @click="file = false; emit('close-tool')">
                <X :size="18"/>
              </button>
              <small class="sheet-badge">{{ tool?.source_label || '正在打开' }}</small>
              <h2 id="order-file-title">{{ tool?.title || '请稍候…' }}</h2>
              <p v-if="tool?.body" class="sheet-body">{{ tool.body }}</p>
              <dl v-if="tool?.rows?.length" class="sheet-dl">
                <div v-for="row in tool.rows" :key="row.label">
                  <dt>{{ row.label }}</dt>
                  <dd>{{ row.value }}</dd>
                </div>
              </dl>
              <button type="button" class="sheet-done-btn" @click="file = false; emit('close-tool')">
                关闭资料，返回手机
              </button>
            </section>
          </div>
        </div>
      </div>

      <!-- 右侧轻量情境便签（宽屏可见，不抢手机视觉重心） -->
      <aside class="side-guide" aria-label="当前情景提示">
        <div class="sg-card">
          <span class="sg-pill"><ShieldCheck :size="14"/>情景提示</span>
          <h2>去年的旧订单，突然收到退差价短信</h2>
          <p>你去年在青禾生活馆买过一副 899 元的耳机，现在突然收到自称售后周琪发来的短信，说要退还 300 元差价。</p>
          <ul>
            <li>可以在手机里<strong>直接对话追问</strong>、<strong>翻查自己保存的旧小票与记录</strong>；</li>
            <li>觉得可疑也可以<strong>直接忽略不管</strong>，或通过自己保存的渠道核实真假后再做决定。</li>
          </ul>
          <div class="sg-foot">所有短信、门店核验与退款均为本地教学模拟，不收集真实信息。</div>
        </div>
      </aside>
    </div>

    <SceneDialog
      v-if="consent"
      title="确认模拟操作"
      :description="consent.confirm!"
      :busy="busy"
      @cancel="consent = null"
      @confirm="confirm"
    />

    <div v-if="paused" class="pause-backdrop">
      <section class="pause-modal" role="dialog" aria-modal="true" aria-labelledby="desktop-pause-title">
        <h2 id="desktop-pause-title">先暂停这件事。</h2>
        <p>可以继续查看短信与核对记录，也可以结束并查看本次结果。</p>
        <button type="button" class="pm-primary" @click="paused = false">继续体验</button>
        <button type="button" :disabled="busy" @click="paused = false; emit('action', 'stop')">结束并查看结果</button>
        <button type="button" @click="emit('leave')">退出本次，回到首页</button>
      </section>
    </div>
  </section>
</template>

<style scoped>
.order-phone-stage {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  background:
    radial-gradient(ellipse at 20% 10%, rgba(56, 189, 248, 0.16), transparent 46%),
    radial-gradient(ellipse at 85% 90%, rgba(0, 113, 227, 0.22), transparent 50%),
    linear-gradient(155deg, #111827, #0b1320 55%, #070d17);
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Microsoft YaHei", sans-serif;
  color: #1d1d1f;
  overflow: hidden;
}

.stage-bar {
  height: 52px;
  padding: 0 clamp(16px, 3vw, 32px);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  background: rgba(10, 17, 30, 0.72);
  backdrop-filter: blur(18px);
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  color: #f5f5f7;
}
.stage-bar-left, .stage-bar-right {
  display: flex;
  align-items: center;
  gap: 10px;
}
.stage-bar-left strong { font-size: 15.5px; font-weight: 600; }
.stage-chip {
  padding: 3px 10px;
  border-radius: 980px;
  background: rgba(56, 189, 248, 0.16);
  color: #bae6fd;
  font-size: 13px;
  font-weight: 600;
}
.stage-phase { font-size: 14px; color: rgba(245, 245, 247, 0.74); }
.stage-pause-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 15px;
  border-radius: 980px;
  background: rgba(255, 255, 255, 0.14);
  color: #ffffff;
  font-size: 14px;
  font-weight: 600;
}
.stage-pause-btn:hover { background: rgba(255, 255, 255, 0.24); }

.stage-main {
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: clamp(24px, 4vw, 56px);
  padding: 18px clamp(14px, 3vw, 36px);
}

/* ==================== 居中仿真 iPhone 机身 ==================== */
.iphone-shell {
  width: min(560px, 96vw);
  height: min(860px, calc(100dvh - 86px));
  min-height: 540px;
  padding: 11px;
  border-radius: 48px;
  background: linear-gradient(145deg, #3a3f4a, #1c2028 45%, #2b303a);
  box-shadow:
    0 34px 90px rgba(0, 0, 0, 0.62),
    inset 0 0 0 1.5px rgba(255, 255, 255, 0.18);
  display: flex;
  flex: none;
}

.iphone-screen {
  position: relative;
  flex: 1;
  min-width: 0;
  min-height: 0;
  border-radius: 38px;
  background: #ffffff;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.ios-status {
  height: 40px;
  padding: 0 26px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: #f8f9fb;
  color: #1d1d1f;
  font-size: 14px;
  font-weight: 600;
  flex: none;
}
.ios-status time { font-variant-numeric: tabular-nums; }
.ios-island {
  width: 104px;
  height: 24px;
  border-radius: 999px;
  background: #0d0f12;
}
.ios-icons {
  display: flex;
  align-items: center;
  gap: 6px;
}

.sms-nav {
  padding: 10px 18px 12px;
  background: rgba(248, 249, 251, 0.96);
  border-bottom: 1px solid rgba(0, 0, 0, 0.08);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex: none;
}
.sms-contact {
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 0;
}
.sms-avatar {
  width: 42px;
  height: 42px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 17px;
  font-weight: 700;
  flex: none;
}
.sms-avatar.zhou { background: linear-gradient(145deg, #3b82f6, #1d4ed8); color: #ffffff; }
.sms-avatar.desk { background: linear-gradient(145deg, #10b981, #047857); color: #ffffff; }
.sms-contact-meta { min-width: 0; }
.sms-contact-meta h1 {
  margin: 0;
  font-size: 17px;
  font-weight: 700;
  color: #1d1d1f;
  line-height: 1.25;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.sms-contact-meta small {
  display: block;
  margin-top: 2px;
  font-size: 13px;
  color: #6e6e73;
}
.nav-records-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 7px 12px;
  border-radius: 980px;
  background: rgba(0, 113, 227, 0.10);
  color: #0071e3;
  font-size: 13.5px;
  font-weight: 600;
  flex: none;
}
.nav-records-btn:hover { background: rgba(0, 113, 227, 0.18); }
.nav-records-btn b {
  padding: 1px 7px;
  border-radius: 999px;
  background: #0071e3;
  color: #ffffff;
  font-size: 12.5px;
}
.nav-back-sms {
  padding: 7px 14px;
  border-radius: 980px;
  background: #0071e3;
  color: #ffffff;
  font-size: 13.5px;
  font-weight: 600;
  flex: none;
}

/* ==================== 短信对话流 ==================== */
.sms-stream {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px 16px 20px;
  background: #ffffff;
  display: flex;
  flex-direction: column;
  gap: 12px;
  scrollbar-width: thin;
}
.sms-date-pill {
  align-self: center;
  padding: 4px 12px;
  border-radius: 980px;
  background: #f2f2f7;
  color: #6e6e73;
  font-size: 13px;
  font-weight: 500;
  margin-bottom: 4px;
}

.msg-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.msg-row.is-user { align-items: flex-end; }
.msg-row.is-incoming { align-items: flex-start; }
.msg-row.is-note { align-items: center; }

.incoming-sender {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 13.5px;
  font-weight: 600;
  color: #6e6e73;
  margin-top: 4px;
}
.mini-av {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: inline-grid;
  place-items: center;
  font-size: 12px;
  font-weight: 700;
  color: #ffffff;
}
.mini-av.zhou { background: #2563eb; }
.mini-av.desk { background: #059669; }
.desk-tag {
  padding: 2px 8px;
  border-radius: 980px;
  background: #ecfdf5;
  color: #047857;
  font-size: 12px;
  font-weight: 600;
}

.bubble {
  max-width: 86%;
  padding: 12px 16px;
  font-size: 16px;
  line-height: 1.65;
  word-break: break-word;
  white-space: pre-wrap;
}
.incoming-bubble {
  background: #f0f0f5;
  color: #1d1d1f;
  border-radius: 18px 18px 18px 6px;
}
.incoming-bubble.is-desk {
  background: #ecfdf5;
  color: #064e3b;
  border: 1px solid rgba(16, 185, 129, 0.22);
}
.user-bubble {
  background: #28b858;
  color: #ffffff;
  border-radius: 18px 18px 6px 18px;
  box-shadow: 0 2px 8px rgba(40, 184, 88, 0.24);
}

.note-pill {
  max-width: 92%;
  padding: 10px 14px;
  border-radius: 14px;
  background: #f5f7fa;
  border: 1px solid rgba(0, 0, 0, 0.06);
  color: #424245;
  font-size: 14.5px;
  line-height: 1.65;
  text-align: left;
}

.sms-rich-card {
  width: min(100%, 420px);
  padding: 15px 17px;
  border-radius: 16px;
  background: #f8f9fb;
  border: 1px solid rgba(0, 0, 0, 0.09);
  display: grid;
  gap: 8px;
}
.sms-rich-card > small {
  justify-self: start;
  padding: 2px 9px;
  border-radius: 980px;
  background: rgba(0, 113, 227, 0.10);
  color: #0071e3;
  font-size: 12.5px;
  font-weight: 600;
}
.sms-rich-card h2 {
  margin: 0;
  font-size: 17px;
  font-weight: 700;
  color: #1d1d1f;
}
.sms-rich-card dl { margin: 0; }
.sms-rich-card dl > div {
  display: grid;
  grid-template-columns: 92px 1fr;
  gap: 10px;
  padding: 6px 0;
  border-bottom: 1px solid rgba(0, 0, 0, 0.06);
  font-size: 14.5px;
  line-height: 1.55;
}
.sms-rich-card dl > div:last-child { border-bottom: 0; }
.sms-rich-card dt { color: #6e6e73; }
.sms-rich-card dd { margin: 0; color: #1d1d1f; font-weight: 600; }
.sms-rich-card p { margin: 0; font-size: 13.5px; color: #6e6e73; }

.phone-error {
  margin: 0 14px 8px;
  padding: 10px 14px;
  border-radius: 12px;
  background: #fff2f2;
  color: #b91c1c;
  font-size: 14.5px;
}

/* ==================== 底部回复区 ==================== */
.sms-dock {
  flex: none;
  padding: 11px 14px 12px;
  background: #f8f9fb;
  border-top: 1px solid rgba(0, 0, 0, 0.08);
  display: grid;
  gap: 10px;
}
.sms-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  max-height: 230px;
  overflow-y: auto;
}
.sms-actions button {
  padding: 7.5px 13px;
  border-radius: 14px;
  border: 1px solid rgba(0, 113, 227, 0.26);
  background: #ffffff;
  color: #0071e3;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.35;
  text-align: left;
  transition: all .15s;
}
.sms-actions button:hover:not(:disabled) {
  background: #0071e3;
  border-color: #0071e3;
  color: #ffffff;
}
.sms-actions button.is-reject {
  border-color: rgba(220, 38, 38, 0.30);
  background: #fff5f5;
  color: #b91c1c;
}
.sms-actions button.is-reject:hover:not(:disabled) {
  background: #dc2626;
  border-color: #dc2626;
  color: #ffffff;
}

.sms-composer {
  display: flex;
  align-items: center;
  gap: 8px;
}
.sms-composer input {
  width: 0;
  flex: 1;
  padding: 10px 15px;
  border-radius: 980px;
  border: 1px solid rgba(0, 0, 0, 0.14);
  background: #ffffff;
  font-size: 15px;
  color: #1d1d1f;
}
.sms-composer input:focus {
  outline: none;
  border-color: #28b858;
  box-shadow: 0 0 0 3px rgba(40, 184, 88, 0.16);
}
.sms-send-btn {
  width: 38px;
  height: 38px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: #28b858;
  color: #ffffff;
  flex: none;
}
.sms-send-btn:disabled {
  background: #d1d1d6;
  color: #ffffff;
  opacity: 1;
}

/* ==================== 手机内的记录夹页面 ==================== */
.phone-files {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px;
  background: #f5f5f7;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.files-intro {
  margin: 0;
  font-size: 14.5px;
  line-height: 1.6;
  color: #515154;
}
.files-list {
  display: grid;
  gap: 10px;
}
.file-card {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 15px;
  border-radius: 16px;
  background: #ffffff;
  border: 1px solid rgba(0, 0, 0, 0.06);
  text-align: left;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.03);
}
.file-card:hover { border-color: #0071e3; }
.fc-icon {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: rgba(0, 113, 227, 0.10);
  color: #0071e3;
  display: grid;
  place-items: center;
  flex: none;
}
.fc-text { flex: 1; min-width: 0; }
.fc-text strong { display: block; font-size: 15.5px; color: #1d1d1f; }
.fc-text small { display: block; margin-top: 2px; font-size: 13.5px; color: #6e6e73; }
.fc-state {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border-radius: 980px;
  background: rgba(0, 113, 227, 0.10);
  color: #0071e3;
  font-size: 13px;
  font-weight: 600;
  flex: none;
}
.fc-state.viewed { background: #eefbf1; color: #15622c; }
.return-sms-btn {
  margin-top: auto;
  padding: 12px 18px;
  border-radius: 980px;
  background: #0071e3;
  color: #ffffff;
  font-size: 15px;
  font-weight: 600;
}

/* ==================== 手机底栏与 Sheet 弹窗 ==================== */
.ios-tabbar {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 0;
  border-top: 1px solid rgba(0, 0, 0, 0.08);
  background: #f8f9fb;
  flex: none;
}
.ios-tabbar button {
  height: auto !important;
  padding: 9px 8px 6px !important;
  border-radius: 0 !important;
  background: transparent !important;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  font-size: 12.5px;
  font-weight: 600;
  color: #86868b !important;
}
.ios-tabbar button:hover { background: rgba(0, 0, 0, 0.03) !important; }
.ios-tabbar button.active { background: transparent !important; color: #0071e3 !important; }

.ios-home-bar {
  height: 18px;
  display: grid;
  place-items: center;
  background: #f8f9fb;
  flex: none;
}
.ios-home-bar span {
  width: 128px;
  height: 4.5px;
  border-radius: 999px;
  background: #1d1d1f;
  opacity: 0.22;
}

.phone-sheet-backdrop {
  position: absolute;
  inset: 0;
  z-index: 20;
  background: rgba(0, 0, 0, 0.42);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: flex-end;
}
.phone-sheet {
  position: relative;
  width: 100%;
  max-height: 84%;
  overflow-y: auto;
  background: #ffffff;
  border-radius: 26px 26px 0 0;
  padding: 14px 22px 24px;
  display: grid;
  gap: 12px;
}
.sheet-handle {
  width: 40px;
  height: 4.5px;
  border-radius: 999px;
  background: #d1d1d6;
  justify-self: center;
}
.sheet-close {
  position: absolute;
  right: 16px;
  top: 16px;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: #f2f2f7;
  color: #424245;
}
.sheet-badge {
  justify-self: start;
  padding: 3px 10px;
  border-radius: 980px;
  background: rgba(0, 113, 227, 0.10);
  color: #0071e3;
  font-size: 13px;
  font-weight: 600;
}
.phone-sheet h2 { margin: 0; font-size: 20px; font-weight: 700; color: #1d1d1f; }
.sheet-body { margin: 0; font-size: 15px; line-height: 1.65; color: #515154; }
.sheet-dl { margin: 0; }
.sheet-dl > div {
  display: grid;
  grid-template-columns: 112px 1fr;
  gap: 12px;
  padding: 9px 0;
  border-bottom: 1px solid rgba(0, 0, 0, 0.07);
  font-size: 15px;
}
.sheet-dl dt { color: #6e6e73; }
.sheet-dl dd { margin: 0; color: #1d1d1f; font-weight: 600; }
.sheet-done-btn {
  margin-top: 6px;
  padding: 12px 18px;
  border-radius: 980px;
  background: #0071e3;
  color: #ffffff;
  font-size: 15px;
  font-weight: 600;
}

/* ==================== 右侧轻量情景卡（宽屏辅助） ==================== */
.side-guide {
  width: 320px;
  flex: none;
}
.sg-card {
  padding: 24px;
  border-radius: 24px;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.12);
  backdrop-filter: blur(20px);
  color: #f5f5f7;
  display: grid;
  gap: 14px;
}
.sg-pill {
  justify-self: start;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 12px;
  border-radius: 980px;
  background: rgba(56, 189, 248, 0.18);
  color: #bae6fd;
  font-size: 13px;
  font-weight: 600;
}
.sg-card h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  line-height: 1.38;
  color: #ffffff;
}
.sg-card p {
  margin: 0;
  font-size: 15px;
  line-height: 1.7;
  color: rgba(245, 245, 247, 0.82);
}
.sg-card ul {
  margin: 0;
  padding-left: 18px;
  display: grid;
  gap: 8px;
  font-size: 14.5px;
  line-height: 1.65;
  color: rgba(245, 245, 247, 0.88);
}
.sg-foot {
  padding-top: 12px;
  border-top: 1px solid rgba(255, 255, 255, 0.12);
  font-size: 13px;
  line-height: 1.55;
  color: rgba(245, 245, 247, 0.62);
}

/* ==================== 暂停弹窗 ==================== */
.pause-backdrop {
  position: absolute;
  inset: 0;
  z-index: 40;
  display: grid;
  place-items: center;
  background: rgba(0, 0, 0, 0.50);
  backdrop-filter: blur(12px);
}
.pause-modal {
  width: min(560px, 92vw);
  padding: 34px 38px;
  background: #ffffff;
  border-radius: 26px;
  box-shadow: 0 24px 70px rgba(0, 0, 0, 0.35);
}
.pause-modal h2 { margin: 0 0 8px; font-size: 23px; font-weight: 700; color: #1d1d1f; }
.pause-modal p { margin: 0 0 18px; font-size: 15.5px; color: #6e6e73; line-height: 1.6; }
.pause-modal button {
  display: block;
  width: 100%;
  padding: 13px;
  margin-top: 10px;
  border-radius: 980px;
  background: #f5f5f7;
  color: #1d1d1f;
  font-size: 15.5px;
  font-weight: 600;
}
.pause-modal button:hover { background: #e8e8ed; }
.pause-modal .pm-primary { background: #0071e3; color: #ffffff; }
.pause-modal .pm-primary:hover { background: #0077ed; }

.order-phone-stage button:focus-visible { outline: 3px solid #0071e3; outline-offset: 2px; }

@media (max-width: 960px) {
  .side-guide { display: none; }
  .stage-phase { display: none; }
}
@media (max-width: 520px) {
  .stage-main { padding: 8px; }
  .iphone-shell { width: 100%; height: calc(100dvh - 68px); border-radius: 28px; padding: 6px; }
  .iphone-screen { border-radius: 22px; }
}
</style>
