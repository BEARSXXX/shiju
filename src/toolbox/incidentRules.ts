export const situations = [
  {id:'message', name:'只收到消息或来电'},
  {id:'code', name:'透露过密码或验证码'},
  {id:'share', name:'开启过屏幕共享或远程控制'},
  {id:'payment', name:'已经转账或发生扣款'},
  {id:'software', name:'安装过陌生软件'},
  {id:'identity', name:'泄露过身份证或银行卡信息'},
  {id:'login', name:'账户出现异常登录'},
  {id:'unauthorized', name:'发现未经本人授权的交易'},
]
interface Rule { id:string; text:string; when:string[] }
export interface Task extends Rule { phase:'紧急处置'|'后续处置'; priority:number }
const account=['code','share','software','identity','login','payment','unauthorized']
const tasks:Task[] = [
  {id:'police',phase:'紧急处置',priority:0,when:['payment','unauthorized'],text:'在中国大陆请立即拨打 110 报警，同时联系开户银行或支付平台的官方客服说明交易，申请紧急处置。材料可以稍后整理。'},
  {id:'disconnect',phase:'紧急处置',priority:1,when:['share','software'],text:'结束屏幕共享和远程会话；停止在可疑设备上输入凭据，必要时断开该设备网络，改用可信设备联系官方客服。'},
  {id:'stop',phase:'紧急处置',priority:2,when:account,text:'停止继续转账、提供验证码或按对方要求操作，不向声称能追回资金的人支付费用。'},
  {id:'secure',phase:'紧急处置',priority:3,when:account,text:'通过可信设备上的官方应用联系账户安全客服，核查登录和交易记录；按官方流程保护账户、修改已泄露的密码并处理陌生登录。'},
  {id:'verify',phase:'后续处置',priority:10,when:['message'],text:'保留原消息和联系方式，从独立官方渠道核实对方身份。'},
  {id:'software',phase:'后续处置',priority:11,when:['software'],text:'记录陌生软件名称、来源和相关权限，咨询官方支持处理可疑软件；不要为了取证重新打开或安装它。'},
  {id:'identity',phase:'后续处置',priority:12,when:['identity'],text:'向相关银行或平台官方客服说明证件或银行卡信息泄露，按其流程处理，并持续关注账户和信用异常。'},
  {id:'evidence',phase:'后续处置',priority:13,when:situations.map(s=>s.id),text:'在紧急处置后保存原始聊天、通知和凭证，补充事件时间；根据警方或平台要求提交材料。'},
]
const evidence:Rule[] = [
  {id:'time',text:'事件日期、时刻及经过',when:situations.map(s=>s.id)},
  {id:'chat',text:'原始聊天记录、通话记录及对方联系方式',when:situations.map(s=>s.id)},
  {id:'payment',text:'转账凭证、交易订单号及收款方信息',when:['payment','unauthorized']},
  {id:'account',text:'账户异常通知、登录记录及客服受理记录',when:account},
  {id:'software',text:'相关软件名称、来源或链接的信息（无需重新打开）',when:['software','share']},
  {id:'identity',text:'信息泄露的时间、渠道及涉及的信息种类（无需抄录完整证件号）',when:['identity','code']},
]
export function incidentTasks(selected:string[]) { return tasks.filter(t=>t.when.some(id=>selected.includes(id))).sort((a,b)=>a.priority-b.priority) }
export function incidentEvidence(selected:string[]) { return evidence.filter(t=>t.when.some(id=>selected.includes(id))) }

// Integer cents avoid floating-point totals; blank and invalid inputs are distinct.
export function amountCents(value:string|number):number|null {
  const text=String(value).trim()
  if (!text) return null
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return NaN
  const [whole,fraction='']=text.split('.')
  const cents=Number(whole)*100+Number(fraction.padEnd(2,'0'))
  return Number.isSafeInteger(cents) && cents<=99999999999999 ? cents : NaN
}
export function formatCents(cents:number) { return `${Math.floor(cents/100)}.${String(cents%100).padStart(2,'0')}` }
export function safeAttachmentName(name:string) { return name.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g,'_').replace(/[. ]+$/g,'_').slice(-120) || '附件' }
