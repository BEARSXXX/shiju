import data from '../../cases/keys-in-hand/case.json'
import type { Action, Session } from '../types'
import type { Place } from './navigation'

export function nodeId(session:Session):string {
  const id=session.actions.find(action=>action.id!=='stop')?.id
  return Object.entries(data.nodes).find(([,node])=>node.phase===session.phase&&(!id||('actions' in node&&node.actions.some(a=>a.id===id))))?.[0]||'notice'
}
export function actionPlace(action:Action):Place|null {
  const id=action.id
  if(/find_desk|contact_desk|request_owner|check_identity|check_scope|finish_verified|read_monday_message/.test(id))return 'service'
  if(/directory_return|desk_return|owner_return|identity_return|terms_return|forwarded_return/.test(id))return 'contract'
  if(/receive_contract|read_terms|ask_rights|open_signing|signature|payment|choose_|confirm_(deposit|balance|full)|cancel_(deposit|balance|full)|open_balance/.test(id))return 'contract'
  return null
}
export function faceActor(node:string):'xu'|'desk'|'lin'|'self' {
  if(node.startsWith('owner_')||node.startsWith('checked_'))return 'lin'
  if(node.startsWith('desk_')||node==='hub_late')return 'desk'
  if(node.startsWith('identity_')||node.startsWith('directory_'))return 'self'
  return (data.nodes as Record<string,{actor:string}>)[node]?.actor as 'xu'|'self'||'self'
}
