<script setup lang="ts">
import {computed,ref} from 'vue'
import {Archive,FileText,FolderOpen,Globe,Inbox,Mail,Monitor,Pause,Search,X} from 'lucide-vue-next'
import type {Action,OpenedTool,Session} from '../types'
import {currentCard,passage} from '../narrative'
import SceneDialog from '../SceneDialog.vue'
import {useDialogFocus} from '../useDialogFocus'
const props=defineProps<{session:Session;busy:boolean;tool:OpenedTool|null;error:string}>()
const emit=defineEmits<{action:[id:string,text?:string];leave:[];'close-tool':[]}>()
const paused=ref(false),consent=ref<Action|null>(null),file=ref(false),draft=ref(''),tab=ref<'mail'|'files'>('mail')
useDialogFocus(()=>paused.value||Boolean(consent.value)||file.value,'.order-desktop')
const lines=computed(()=>passage(props.session)),card=computed(()=>currentCard(props.session))
const speaker=computed(()=>props.session.actors[lines.value[0]?.actor||'self'])
const actions=computed(()=>props.session.actions.filter(a=>a.id!=='stop'))
function choose(a:Action){if(a.confirm)consent.value=a;else emit('action',a.id)}
function open(id:string){file.value=true;emit('close-tool');emit('action','tool:'+id)}
function confirm(){if(consent.value){emit('action',consent.value.id);consent.value=null}}
function ask(){if(draft.value.trim()){emit('action','system:say',draft.value.trim());draft.value=''}}
</script>
<template>
  <section class="order-desktop" aria-label="旧订单售后电脑桌面">
    <header class="desktop-menubar"><span><Monitor :size="17"/>我的工作台</span><span>一年前的那笔订单</span><button @click="paused=true"><Pause :size="16"/>暂停</button><time>{{session.scene.day}} {{session.scene.clock}}</time></header>
    <aside class="desktop-shortcuts"><button @click="tab='mail';file=false"><span><Mail :size="28"/></span>售后来信</button><button @click="tab='files';file=false"><span><FolderOpen :size="28"/></span>我的资料</button><div class="desktop-sticky"><small>便签 · 今天办好</small><p>去年的一笔旧订单，<br>突然发来退差价。</p><span>先翻翻自己的记录。</span></div></aside>
    <main class="desktop-browser"><div class="browser-tabs"><div><span></span><span></span><span></span></div><button :class="{active:tab==='mail'}" @click="tab='mail';file=false"><Inbox :size="16"/>售后来信</button><button :class="{active:tab==='files'}" @click="tab='files';file=false"><Archive :size="16"/>我的订单与资料</button></div><div class="browser-address"><Globe :size="15"/><span>{{tab==='mail'?'本地模拟 / 售后来信与办理':'本地模拟 / 自己保存的订单资料'}}</span><small>教学环境</small></div>
      <div class="browser-body"><aside class="mail-folders"><small>青禾生活馆</small><h2>售后事务</h2><button :class="{active:tab==='mail'}" @click="tab='mail';file=false"><Mail :size="16"/>当前事项</button><button :class="{active:tab==='files'}" @click="tab='files';file=false"><FileText :size="16"/>已取得的材料 <span>{{session.tools.length}}</span></button><div><small>办理进度</small><p>{{session.phase}}</p><span>切换窗口不会替你确认领取。</span></div></aside>
        <section v-if="tab==='mail'" class="aftersales-window" aria-label="售后事项"><div class="mail-heading"><small>当前事项 · {{session.scene.day}}</small><h1>{{session.phase}}</h1><div><span class="mail-sender">{{speaker?.initial||'记'}}</span><p><b>{{speaker?.name||'我的记录'}}</b><small>{{speaker?.role}}</small></p><time>{{session.scene.clock}}</time></div></div><article class="mail-content"><p v-for="line in lines" :key="line.id">{{line.text}}</p></article><section v-if="card" class="order-card"><small>{{card.eyebrow}}</small><h2>{{card.title}}</h2><dl><div v-for="row in card.rows" :key="row.label"><dt>{{row.label}}</dt><dd>{{row.value}}</dd></div></dl><p v-if="card.note">{{card.note}}</p></section><div v-if="error" class="desktop-error" role="alert">{{error}}</div><div class="aftersales-actions"><button v-for="a in actions" :key="a.id" :disabled="busy" @click="choose(a)">{{a.label}}</button></div><form class="mail-question" @submit.prevent="ask"><input v-model="draft" aria-label="询问售后事项" placeholder="询问这次售后事项…" maxlength="400" :disabled="busy"/><button :disabled="busy||!draft.trim()">询问</button></form></section>
        <section v-else class="desktop-files" aria-label="订单资料夹"><div><Search :size="20"/><h1>你已取得的材料</h1></div><p>这里显示本次已取得的记录，进一步核对后会出现相应材料。</p><button v-for="item in session.tools" :key="item.id" :aria-label="item.title" :disabled="busy" @click="open(item.id)"><FileText :size="28"/><span>{{item.title}}<small>{{item.subtitle}}</small></span><b>{{item.viewed?'已查看':'打开'}}</b></button><button class="return-task" @click="tab='mail';file=false">返回当前事项</button></section>
      </div>
      <div v-if="file" class="browser-file-overlay"><section role="dialog" aria-modal="true" aria-labelledby="order-file-title"><button aria-label="关闭资料" @click="file=false;emit('close-tool')"><X/></button><small>{{tool?.source_label||'正在打开'}}</small><h2 id="order-file-title">{{tool?.title||'请稍候…'}}</h2><p>{{tool?.body}}</p><dl><div v-for="row in tool?.rows" :key="row.label"><dt>{{row.label}}</dt><dd>{{row.value}}</dd></div></dl><button class="close-document" @click="file=false;emit('close-tool')">关闭资料，返回工作台</button></section></div>
    </main>
    <footer class="desktop-taskbar"><span class="desktop-start">识</span><button @click="tab='mail';file=false"><Mail :size="22"/>售后来信</button><button @click="tab='files';file=false"><FolderOpen :size="22"/>我的资料</button><span>所有联系与退款均为本地模拟</span></footer>
    <SceneDialog v-if="consent" title="确认模拟操作" :description="consent.confirm!" :busy="busy" @cancel="consent=null" @confirm="confirm"/>
    <div v-if="paused" class="desktop-shade"><section role="dialog" aria-modal="true" aria-labelledby="desktop-pause-title"><h2 id="desktop-pause-title">先暂停这件事。</h2><p>可以继续办理，也可以结束并查看本次结果。</p><button @click="paused=false">继续体验</button><button :disabled="busy" @click="paused=false;emit('action','stop')">结束并查看结果</button><button @click="emit('leave')">退出本次，回到首页</button></section></div>
  </section>
</template>
<style scoped>
.order-desktop{position:fixed;inset:0;z-index:60;overflow:hidden;min-width:940px;background:radial-gradient(ellipse at 85% 12%,rgba(59,130,246,0.28),transparent 52%),radial-gradient(ellipse at 12% 85%,rgba(14,165,233,0.18),transparent 48%),linear-gradient(145deg,#1d2d44,#111d2e 58%,#0b1320);font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","PingFang SC","Microsoft YaHei",sans-serif;color:#1d1d1f}
.desktop-menubar{height:44px;display:flex;align-items:center;gap:24px;padding:0 24px;background:rgba(12,20,34,0.72);backdrop-filter:blur(20px);border-bottom:1px solid rgba(255,255,255,0.08);color:#f5f5f7;font-size:14.5px;font-weight:500}
.desktop-menubar>span:first-child{display:flex;align-items:center;gap:8px;font-weight:600}
.desktop-menubar>button{margin-left:auto;display:flex;align-items:center;gap:6px;font-size:14px;font-weight:600;padding:6px 14px;border-radius:980px;background:rgba(255,255,255,0.14);color:#ffffff;transition:background .15s}
.desktop-menubar>button:hover{background:rgba(255,255,255,0.24)}
.desktop-menubar time{font-size:14px;color:rgba(245,245,247,0.78);font-variant-numeric:tabular-nums}

.desktop-shortcuts{position:absolute;left:22px;top:74px;width:162px;display:flex;flex-direction:column;gap:22px}
.desktop-shortcuts>button{display:flex;align-items:center;flex-direction:column;gap:8px;font-size:14.5px;font-weight:500;color:#f5f5f7;text-shadow:0 2px 6px rgba(0,0,0,0.45)}
.desktop-shortcuts>button>span{display:grid;place-items:center;width:58px;height:58px;border:1px solid rgba(255,255,255,0.28);border-radius:16px;background:linear-gradient(160deg,rgba(255,255,255,0.92),rgba(232,240,254,0.86));color:#0071e3;box-shadow:0 10px 24px rgba(0,0,0,0.28);transition:transform .18s}
.desktop-shortcuts>button:hover>span{transform:translateY(-2px)}
.desktop-sticky{margin-top:8px;background:linear-gradient(180deg,#fef3c7,#fde68a);color:#451a03;padding:16px 14px;box-shadow:0 12px 28px rgba(0,0,0,0.32);transform:rotate(-2deg);border-radius:10px;border:1px solid rgba(255,255,255,0.45)}
.desktop-sticky small{display:block;font-size:12.5px;font-weight:700;color:#92400e}
.desktop-sticky p{font-size:14px;line-height:1.65;margin:9px 0 8px;color:#451a03;font-weight:500}
.desktop-sticky>span{font-size:12.5px;color:#78350f;display:block}

.desktop-browser{position:absolute;inset:68px 34px 78px 206px;display:flex;flex-direction:column;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 28px 80px rgba(0,0,0,0.48),0 0 0 1px rgba(255,255,255,0.16)}
.browser-tabs{height:46px;display:flex;gap:6px;align-items:flex-end;background:#e8e8ed;padding:8px 16px 0}
.browser-tabs>div{display:flex;align-items:center;gap:7px;margin:0 18px 11px 0}
.browser-tabs>div>span{width:12px;height:12px;border-radius:50%;background:#c7c7cc}
.browser-tabs>div>span:first-child{background:#ff5f57}
.browser-tabs>div>span:nth-child(2){background:#febc2e}
.browser-tabs>div>span:last-child{background:#28c840}
.browser-tabs>button{display:flex;align-items:center;gap:8px;padding:9px 20px;border-radius:10px 10px 0 0;font-size:14.5px;font-weight:500;color:#515154;min-width:185px;transition:background .15s}
.browser-tabs>button:hover{background:rgba(255,255,255,0.5);color:#1d1d1f}
.browser-tabs>button.active{background:#ffffff;color:#1d1d1f;font-weight:600;box-shadow:0 -1px 4px rgba(0,0,0,0.04)}

.browser-address{display:flex;gap:10px;align-items:center;padding:10px 20px;background:#ffffff;border-bottom:1px solid rgba(0,0,0,0.07);font-size:13.5px;color:#6e6e73}
.browser-address>span{flex:1;background:#f5f5f7;border-radius:980px;padding:7px 16px;color:#424245;font-size:14px}
.browser-address>small{font-size:13px;padding:3px 10px;border-radius:980px;background:rgba(0,113,227,0.08);color:#0071e3;font-weight:600}

.browser-body{flex:1;min-height:0;display:grid;grid-template-columns:236px 1fr}
.mail-folders{padding:24px 16px;border-right:1px solid rgba(0,0,0,0.07);background:#f5f5f7;display:flex;flex-direction:column}
.mail-folders>small{font-size:13px;font-weight:600;letter-spacing:.04em;color:#0071e3}
.mail-folders h2{font-size:22px;font-weight:700;margin:6px 0 22px;color:#1d1d1f;letter-spacing:-0.02em}
.mail-folders>button{display:flex;align-items:center;gap:9px;width:100%;height:44px;padding:0 13px;border-radius:11px;font-size:15px;font-weight:500;text-align:left;color:#424245;margin-bottom:6px;transition:all .15s}
.mail-folders>button:hover{background:rgba(0,0,0,0.05);color:#1d1d1f}
.mail-folders>button.active{background:#ffffff;color:#0071e3;font-weight:600;box-shadow:0 2px 8px rgba(0,0,0,0.06)}
.mail-folders>button>span{margin-left:auto;font-size:13px;font-weight:700;padding:2px 8px;border-radius:980px;background:rgba(0,113,227,0.12);color:#0071e3}
.mail-folders>div{margin-top:auto;padding:16px 14px;border-radius:14px;background:#ffffff;box-shadow:0 2px 8px rgba(0,0,0,0.04)}
.mail-folders>div small{font-size:13px;font-weight:600;color:#6e6e73}
.mail-folders>div p{font-size:15.5px;font-weight:600;line-height:1.5;color:#1d1d1f;margin:6px 0 6px}
.mail-folders>div>span{font-size:13px;color:#6e6e73;line-height:1.55;display:block}

.aftersales-window{overflow:auto;padding:30px 42px 36px;scrollbar-width:thin;background:#ffffff}
.mail-heading>small{display:inline-block;font-size:13.5px;font-weight:600;color:#0071e3;background:rgba(0,113,227,0.08);padding:3px 11px;border-radius:980px}
.mail-heading h1{font-size:28px;font-weight:700;margin:12px 0 18px;letter-spacing:-0.02em;color:#1d1d1f}
.mail-heading>div{display:flex;gap:12px;align-items:center;padding-bottom:18px;border-bottom:1px solid rgba(0,0,0,0.08)}
.mail-sender{height:42px;width:42px;border-radius:50%;display:grid;place-items:center;background:rgba(0,113,227,0.12);color:#0071e3;font-size:17px;font-weight:700}
.mail-heading p{margin:0;line-height:1.4}
.mail-heading b{font-size:16px;font-weight:600;color:#1d1d1f}
.mail-heading p small{font-size:13.5px;color:#6e6e73;display:block;margin-top:2px}
.mail-heading time{margin-left:auto;font-size:14px;color:#6e6e73;font-variant-numeric:tabular-nums}

.mail-content{margin:20px 0;padding:20px 24px;border-radius:16px;background:#f5f5f7}
.mail-content p{font-size:16.5px;line-height:1.85;color:#1d1d1f;margin:0 0 12px}
.mail-content p:last-child{margin-bottom:0}

.order-card{background:#ffffff;border:1px solid rgba(0,0,0,0.09);border-radius:16px;margin:20px 0;padding:20px 24px;box-shadow:0 2px 10px rgba(0,0,0,0.03)}
.order-card>small{font-size:13px;font-weight:600;color:#0071e3}
.order-card h2{font-size:19px;font-weight:700;margin:6px 0 12px;color:#1d1d1f}
.order-card dl>div,.browser-file-overlay dl>div{display:grid;grid-template-columns:138px 1fr;gap:16px;font-size:15px;line-height:1.7;padding:9px 0;border-bottom:1px solid rgba(0,0,0,0.06)}
.order-card dt,.browser-file-overlay dt{color:#6e6e73;font-weight:500}
.order-card dd,.browser-file-overlay dd{color:#1d1d1f;font-weight:500}
.order-card p{font-size:14px;color:#6e6e73;margin:14px 0 0;line-height:1.6}

.aftersales-actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:22px}
.aftersales-actions button{border:1px solid rgba(0,113,227,0.26);background:rgba(0,113,227,0.07);color:#0071e3;border-radius:980px;padding:11px 20px;font-size:15.5px;font-weight:600;line-height:1.5;transition:all .16s}
.aftersales-actions button:hover:not(:disabled){background:#0071e3;border-color:#0071e3;color:#ffffff;transform:translateY(-1px);box-shadow:0 6px 16px rgba(0,113,227,0.28)}

.mail-question{display:flex;gap:10px;border-top:1px solid rgba(0,0,0,0.08);margin-top:24px;padding-top:20px}
.mail-question input{width:0;flex:1;border:1px solid rgba(0,0,0,0.14);border-radius:980px;background:#f5f5f7;padding:11px 18px;font-size:15.5px;color:#1d1d1f}
.mail-question input:focus{background:#ffffff;border-color:#0071e3;outline:none;box-shadow:0 0 0 3px rgba(0,113,227,0.16)}
.mail-question button{padding:0 22px;border-radius:980px;background:#0071e3;color:#ffffff;font-size:15px;font-weight:600}
.mail-question button:disabled{background:#e8e8ed;color:#86868b;opacity:1}

.desktop-files{padding:30px 42px;overflow:auto;background:#ffffff}
.desktop-files>div{display:flex;align-items:center;gap:10px;color:#0071e3}
.desktop-files h1{font-size:26px;font-weight:700;margin:0;color:#1d1d1f;letter-spacing:-0.02em}
.desktop-files>p{font-size:15.5px;color:#6e6e73;margin:12px 0 22px;line-height:1.65}
.desktop-files>button{width:100%;display:flex;align-items:center;gap:16px;text-align:left;padding:18px 20px;border:1px solid rgba(0,0,0,0.08);border-radius:16px;background:#f5f5f7;margin-bottom:12px;color:#0071e3;transition:all .16s}
.desktop-files>button:hover:not(.return-task){background:#eef5ff;border-color:rgba(0,113,227,0.35);transform:translateY(-1px)}
.desktop-files>button>span{flex:1;font-size:16.5px;font-weight:600;color:#1d1d1f}
.desktop-files>button small{display:block;margin-top:5px;font-size:14px;font-weight:400;color:#6e6e73}
.desktop-files>button>b{font-size:14px;font-weight:600;padding:5px 13px;border-radius:980px;background:#ffffff;color:#0071e3;box-shadow:0 1px 4px rgba(0,0,0,0.06)}
.desktop-files .return-task{justify-content:center;margin-top:20px;background:#0071e3;border:0;color:#ffffff;font-size:15.5px;font-weight:600;border-radius:980px;padding:13px 20px}
.desktop-files .return-task:hover{background:#0077ed}

.desktop-taskbar{position:absolute;bottom:0;left:0;right:0;display:flex;align-items:center;gap:14px;height:56px;padding:0 24px;background:rgba(12,20,34,0.78);backdrop-filter:blur(20px);border-top:1px solid rgba(255,255,255,0.10);color:#f5f5f7}
.desktop-start{width:34px;height:34px;border-radius:9px;display:grid;place-items:center;background:#0071e3;color:#ffffff;font-size:16px;font-weight:700}
.desktop-taskbar button{display:flex;align-items:center;gap:8px;font-size:14.5px;font-weight:500;padding:8px 14px;border-radius:10px;background:rgba(255,255,255,0.09);color:#f5f5f7;transition:background .15s}
.desktop-taskbar button:hover{background:rgba(255,255,255,0.18)}
.desktop-taskbar>span:last-child{margin-left:auto;font-size:13.5px;color:rgba(245,245,247,0.72)}

.browser-file-overlay{position:absolute;inset:46px 0 0;background:rgba(15,23,42,0.42);display:flex;align-items:center;justify-content:center;padding:24px;backdrop-filter:blur(8px)}
.browser-file-overlay>section{position:relative;background:#ffffff;border:0;width:min(720px,95%);max-height:100%;overflow:auto;padding:30px 34px;border-radius:22px;box-shadow:0 24px 64px rgba(0,0,0,0.28)}
.browser-file-overlay section>button:first-child{position:absolute;right:18px;top:18px;width:36px;height:36px;border-radius:50%;display:grid;place-items:center;background:#f5f5f7;color:#424245}
.browser-file-overlay small{display:inline-block;font-size:13px;font-weight:600;color:#0071e3;background:rgba(0,113,227,0.09);padding:3px 10px;border-radius:980px}
.browser-file-overlay h2{font-size:24px;font-weight:700;margin:12px 0 16px;color:#1d1d1f}
.browser-file-overlay p{font-size:16px;line-height:1.8;color:#424245;margin-bottom:18px}
.close-document{margin-top:22px;background:#0071e3;color:#ffffff;padding:13px 20px;border-radius:980px;font-size:15.5px;font-weight:600;display:block;width:100%}
.close-document:hover{background:#0077ed}

.desktop-error{padding:12px 16px;background:#fff2f2;color:#b91c1c;border-radius:12px;font-size:15px;font-weight:500}
.desktop-shade{position:absolute;inset:0;z-index:30;display:grid;place-items:center;background:rgba(0,0,0,0.45);backdrop-filter:blur(12px)}
.desktop-shade>section{width:480px;padding:34px;background:#ffffff;border-radius:24px;box-shadow:0 24px 70px rgba(0,0,0,0.32)}
.desktop-shade h2{font-size:24px;font-weight:700;color:#1d1d1f;margin-bottom:8px}
.desktop-shade p{font-size:16px;color:#6e6e73;margin-bottom:20px}
.desktop-shade button{display:block;width:100%;padding:13px;margin-top:10px;border:0;border-radius:980px;background:#f5f5f7;color:#1d1d1f;font-size:15.5px;font-weight:600}
.desktop-shade button:hover{background:#e8e8ed}
.desktop-shade button:first-of-type{background:#0071e3;color:#ffffff}
.desktop-shade button:first-of-type:hover{background:#0077ed}
.order-desktop button:focus-visible{outline:3px solid #0071e3;outline-offset:3px}
@media(max-height:760px){.desktop-browser{inset:58px 24px 68px 190px}.aftersales-window{padding:22px 30px}.mail-content p{font-size:15.5px}.mail-heading h1{font-size:24px;margin:9px 0 14px}}
</style>
