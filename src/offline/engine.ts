// Browser implementation of backend/engine.py. Differential tests keep both in sync.
import type { Actor, Card, CaseInfo, Scene, Message, TrainingResult, Verdict, ResultPresentation, FormalDocument } from '../types'

interface Choice { id:string; label:string; target:string; requires?:string[]; sets?:string[]; nodes?:string[]; kind?:string; confirm?:string; utterance?:string|null; utterance_channel?:string; typed_questions?:string[] }
interface Node { phase:string; actor:string; messages:string[]; actions?:Choice[]; scene?:Scene; sets?:string[]; card?:Card; outcome?:string; message_channel?:string; stop_target?:string; reply?:string }
interface Row { label:string; value:string; time_from_channel?:string }
interface Tool { title:string; subtitle:string; icon:string; requires?:string[]; sets?:string[]; rows:Row[]; preview_row?:string; source_label:string; finding:string; body:string; document?:FormalDocument }
export interface CasePack extends CaseInfo {
  start:string; nodes:Record<string,Node>; tools:Record<string,Tool>; actors:Record<string,Actor>; global_actions:Choice[];
  outcomes:Record<string,{title:string; summary:string; consequence?:string; consequence_rules?:{when_any:string[]; text:string}[]; score_rules?:{when_any:string[]; score:number; reason:string}[]; verdict?:Verdict; score:number; score_reason:string; result_label?:string}>;
  reaction_scoring?:{stages:{node:string; also_nodes?:string[]; score:number; label:string}[]; actions:string[]; reset_actions?:string[]};
  deductions?:{action:string; points:number; reason:string}[];
  warning_signs?:{id:string; title:string; detail:string; source:string; when_any:string[]}[];
  review_points?:{id:string; title:string; detail:string; source:string; when_any:string[]}[];
  result_presentation?:Omit<ResultPresentation,'status_label'>;
  sources:{title:string; url:string; summary?:string}[]; takeaways:string[]; adaptation?:string;
}
interface State {
  case_id:string; case_version:string; status:string; outcome:string|null; node:string; flags:string[];
  messages:(Message & {clock?:string})[]; actions_taken:string[]; revision:number; free_messages:number;
  created_at:string; completed_at?:string; parent_id:null; scene_day:string|null; scene_clock:string;
  reaction_stage?:number; first_reaction?:[number,string]; reconsidered_reaction?:{previous:string; choice:string}
}
export interface Limits { max_events:number; max_free_messages:number }
export class HttpError extends Error {
  constructor(readonly status:number, message:string) { super(message) }
}
export const copy = <T>(value:T):T => JSON.parse(JSON.stringify(value))
const union = (a:string[], b:string[] = []) => [...new Set([...a,...b])].sort()
const has = (required:string[] = [], flags:string[]) => required.every(f=>flags.includes(f))
const fail = (message:string):never => { throw new HttpError(400,message) }
const now = () => new Date().toISOString()
function message(s:State, role:Message['role'], text:string, actor:string|null=null, card:Card|null=null) {
  s.messages.push({id:crypto.randomUUID(),role,text,actor,card,at:now(),day:s.scene_day,clock:s.scene_clock,step:s.revision,node:s.node})
}
function enter(s:State,c:CasePack,id:string) {
  const node=c.nodes[id]; s.node=id
  const stage=c.reaction_scoring?.stages.findIndex(item=>[item.node,...(item.also_nodes||[])].includes(id)) ?? -1
  if(stage>=0) s.reaction_stage=Math.max(stage,s.reaction_stage ?? -1)
  s.flags=union(s.flags,node.sets)
  const day=node.scene?.day === undefined ? s.scene_day : node.scene.day
  const clock=node.scene?.clock ?? '16:42'
  s.scene_clock=day!==s.scene_day ? clock : (clock>s.scene_clock?clock:s.scene_clock)
  s.scene_day=day ?? null
  node.messages.forEach((text,i)=>{
    message(s,'actor',text,node.actor,i===node.messages.length-1 ? node.card ?? null : null)
    Object.assign(s.messages[s.messages.length-1],{channel:node.message_channel ?? node.scene?.channel ?? 'chat',surface:node.scene?.surface ?? 'chat'})
  })
  if(node.outcome) {s.status='completed';s.outcome=node.outcome;s.completed_at=now()}
}
export function newState(c:CasePack):State {
  const s:State={case_id:c.id,case_version:c.version,status:'active',outcome:null,node:c.start,flags:[],messages:[],actions_taken:[],revision:0,free_messages:0,created_at:now(),parent_id:null,scene_day:null,scene_clock:'16:42'}
  enter(s,c,c.start);return s
}
export function availableActions(s:State,c:CasePack):Choice[] {
  if(s.status!=='active') return []
  const node=c.nodes[s.node], candidates=[...(node.actions||[])]
  for(const action of c.global_actions) {
    if(action.nodes && !action.nodes.includes(s.node))continue
    candidates.push(action.id==='stop' && node.stop_target ? {...action,target:node.stop_target} : action)
  }
  return candidates.filter(a=>a.target!==s.node && has(a.requires,s.flags))
}
function questionKey(text:string) {
  return text.normalize('NFKC').replace(/\s+/gu,'').replace(/^(?:我想问一下|我想问问|请问一下|请问)[,:、]*/u,'').replace(/[?!。.]+$/u,'').toLowerCase()
}
function takeChoice(s:State,c:CasePack,a:Choice,text?:string) {
  if(c.reaction_scoring?.reset_actions?.includes(a.id) && s.first_reaction) {
    s.reconsidered_reaction={previous:s.first_reaction[1],choice:text || a.label}
    delete s.first_reaction
  }
  if(s.reaction_stage!==undefined && !s.first_reaction && c.reaction_scoring?.actions.includes(a.id))
    s.first_reaction=[s.reaction_stage,text || a.label]
  const utterance=text || (a.utterance === undefined ? a.label : a.utterance)
  if(utterance) {
    message(s,'user',utterance)
    s.messages[s.messages.length-1].channel=a.utterance_channel ?? c.nodes[s.node].scene?.channel ?? 'chat'
  }
  s.flags=union(s.flags,a.sets);enter(s,c,a.target)
}
export function applyAction(s:State,c:CasePack,id:string,text:string,limits:Limits) {
  if(s.status!=='active')fail('这次演练已经结束，可以在复盘中重新选择。')
  if(s.revision>=limits.max_events && id!=='stop')fail('本次操作已达到上限，请结束本次演练查看复盘。')
  if(id.startsWith('tool:')) {
    const tool=c.tools[id.slice(5)]
    if(!tool)fail('查证工具不存在。')
    if(!has(tool.requires,s.flags))fail('这份资料还未送达。')
    s.flags=union(s.flags,tool.sets);message(s,'system','已查看：'+tool.title)
  } else if(id==='system:say') {
    text=text.trim()
    if(!text || [...text].length>400)fail('请输入1至400字的回复。')
    if(s.free_messages>=limits.max_free_messages)fail('本次自由回复已达上限，请通过操作继续或结束演练。')
    s.free_messages++
    const key=questionKey(text)
    const action=availableActions(s,c).find(a=>a.typed_questions?.length && [a.label,...a.typed_questions].some(p=>questionKey(p)===key))
    if(action){takeChoice(s,c,action,text);id=action.id}
    else {
      const node=c.nodes[s.node],channel=node.scene?.channel ?? 'chat'
      message(s,'user',text);s.messages[s.messages.length-1].channel=channel
      message(s,'actor',node.reply ?? '您可以查看当前信息，再决定下一步如何处理。',node.actor)
      s.messages[s.messages.length-1].channel=channel
    }
  } else {
    const action=availableActions(s,c).find(a=>a.id===id)
    if(!action)fail('当前阶段不允许此操作，请刷新后重新选择。')
    takeChoice(s,c,action!)
  }
  s.actions_taken=union(s.actions_taken,[id]);s.revision++
}
function verdict(c:CasePack,id:string|null):Verdict {
  if(!id)return null
  if('verdict' in c.outcomes[id])return c.outcomes[id].verdict ?? null
  return c.id==='service-call' ? ({verified:'success',stopped:'success',risk:'failure'} as Record<string,Verdict>)[id] ?? null : null
}
export function publicState(id:string,s:State,c:CasePack) {
  const node=c.nodes[s.node]
  return {id,case_id:s.case_id,case_version:s.case_version,title:c.title,status:s.status,revision:s.revision,phase:node.phase,outcome:s.outcome,verdict:verdict(c,s.outcome),
    messages:s.messages,scene:{...(node.scene ?? {surface:'chat',channel:'chat',chapter:'故事进行中'}),clock:s.scene_clock,day:s.scene_day},
    brief:c.brief,actors:c.actors,parent_id:s.parent_id,created_at:s.created_at,
    actions:availableActions(s,c).map(a=>Object.fromEntries(['id','label','kind','confirm'].filter(k=>k in a).map(k=>[k,a[k as keyof Choice]]))),
    tools:Object.entries(c.tools).filter(([,t])=>has(t.requires,s.flags)).map(([id,t])=>({id,title:t.title,subtitle:t.subtitle,icon:t.icon,preview:t.rows.find(r=>r.label===t.preview_row)?.value ?? '',viewed:s.actions_taken.includes('tool:'+id)})),
    event_count:s.revision}
}
export function trainingResult(s:State,c:CasePack):TrainingResult {
  const outcome=c.outcomes[s.outcome!],taken=s.actions_taken
  const consequence=outcome.consequence_rules?.find(r=>r.when_any.some(a=>taken.includes(a)))?.text ?? outcome.consequence ?? outcome.summary
  let v=verdict(c,s.outcome),score:number|null,explanation:string|null=null
  let deductions:NonNullable<CasePack['deductions']>=[]
  if(v==='failure'){score=0;explanation='本次已触发受骗结局，得 0 分。'}
  else if(v==='partial'){
    const matched=outcome.score_rules?.find(r=>r.when_any.some(a=>taken.includes(a)))
    score=matched?.score ?? outcome.score;explanation=matched?.reason ?? outcome.score_reason
  }
  else if(c.reaction_scoring) {
    if(s.first_reaction) {
      const [index,reply]=s.first_reaction,stage=c.reaction_scoring.stages[index];score=stage.score
      explanation='在「'+stage.label+'」这一步，你首次选择了「'+reply+'」，得 '+score+' 分。'
      if(s.reconsidered_reaction) explanation='你先前说过「'+s.reconsidered_reaction.previous+'」，随后又选择了「'+s.reconsidered_reaction.choice+'」。本次按之后重新查证的时点计分。'+explanation
    } else {score=null;v=null;explanation='本次在作出防范判断前结束，未评分。'}
  } else {deductions=(c.deductions||[]).filter(r=>taken.includes(r.action));score=Math.max(0,100-deductions.reduce((n,r)=>n+r.points,0))}
  const result:TrainingResult={case_id:c.id,score,score_reason:v==='partial'?explanation:outcome.score_reason ?? explanation,deductions,consequence,headline:outcome.title,sources:c.sources,adaptation:c.adaptation ?? '',tip:c.takeaways[0],verdict:v,
    warning_signs:(c.warning_signs||[]).filter(r=>['failure','partial'].includes(v||'') && r.when_any.some(a=>taken.includes(a))).map(({id,title,detail,source})=>({id,title,detail,source}))}
  if(c.result_presentation)result.presentation={...c.result_presentation,status_label:outcome.result_label ?? ''}
  if(c.review_points)result.review_points=c.review_points.filter(r=>r.when_any.some(a=>taken.includes(a))).map(({id,title,detail,source})=>({id,title,detail,source}))
  return result
}
export function toolDetails(s:State,c:CasePack,id:string) {
  const tool=c.tools[id]
  return {...tool,rows:tool.rows.map(row=>{
    const {time_from_channel,...result}=row
    if(time_from_channel) {
      const notice=s.messages.find(m=>m.channel===time_from_channel)
      if(notice)result.value=[notice.day,notice.clock].filter(Boolean).join(' ')
    }
    return result
  })}
}
export function catalogue(c:CasePack) {
  return Object.fromEntries(['id','version','title','summary','duration','tags','brief'].map(k=>[k,c[k as keyof CasePack]]))
}
type Reply=ReturnType<typeof publicState> & {opened_tool?:ReturnType<typeof toolDetails>} | {id:string;status:string;revision:number;outcome:string|null;result:TrainingResult}
interface Request {action_id:string;expected_revision:number;request_id:string;text?:string}
export class OfflineRepository {
  private attempts=new Map<string,{state:State|null;response:Reply;touched:number;request_id?:string;payload?:string}>()
  constructor(private cases:Record<string,CasePack>,private limits:Limits){}
  create(caseId:string) {
    const c=this.cases[caseId];if(!c)throw new HttpError(404,'案例不存在。')
    const id=crypto.randomUUID(),state=newState(c),response=publicState(id,state,c)
    this.attempts.set(id,{state,response,touched:Date.now()});return copy(response)
  }
  private lookup(id:string) {
    for(const [key,a] of this.attempts)if(a.touched<Date.now()-3600000)this.attempts.delete(key)
    const a=this.attempts.get(id);if(!a)throw new HttpError(404,'本次体验已结束，请重新开始。')
    a.touched=Date.now();return a
  }
  get(id:string){return copy(this.lookup(id).response)}
  discard(id:string){this.attempts.delete(id)}
  perform(id:string,r:Request) {
    const a=this.lookup(id),payload=JSON.stringify([r.action_id,r.text||'',r.expected_revision])
    if(r.request_id===a.request_id) {
      if(payload!==a.payload)throw new HttpError(409,'请求编号已用于其他操作。')
      return copy(a.response)
    }
    if(!a.state)fail('本次作答已结束。')
    if(r.expected_revision!==a.state!.revision)throw new HttpError(409,'作答状态已更新。')
    const s=copy(a.state!),c=this.cases[s.case_id]
    applyAction(s,c,r.action_id,r.text||'',this.limits)
    let response:Reply
    if(s.status==='completed')response={id,status:'completed',revision:s.revision,outcome:s.outcome,result:trainingResult(s,c)}
    else {
      response=publicState(id,s,c)
      if(r.action_id.startsWith('tool:'))response.opened_tool=toolDetails(s,c,r.action_id.slice(5))
    }
    this.attempts.set(id,{state:s.status==='completed'?null:s,response,touched:Date.now(),request_id:r.request_id,payload})
    return copy(response)
  }
}
