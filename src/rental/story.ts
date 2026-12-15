import data from '../../cases/keys-in-hand/case.json'
import type {Action,Session} from '../types'
import type {AgentStage} from './world'
import {PLACES,distance,type Place,type Point} from './navigation'

export const WALKING_NODES=new Set(['walk_up','inspect_room','walk_down','walk_property'])
export const FREE_WALK_NODES=new Set(['inspect_room','walk_down','walk_property'])
export function actionTarget(currentNode:string,actionId:string):string|null{
  const entry=(data.nodes as Record<string,{actions?:{id:string;target?:string}[]}>)[currentNode]
  return entry?.actions?.find(a=>a.id===actionId)?.target||null
}
export function nodeId(session:Session):string{
  return [...session.messages].reverse().find(m=>m.role==='actor'&&m.node&&m.node in data.nodes)?.node||'notice'
}
export function actionPlace(action:Action):Place|null{
  return ({arrive_upstairs:'entrance',receive_contract:'contract',arrive_ground:'courtyard',u_contact_desk:'property'} as Record<string,Place>)[action.id]||null
}
export function atPlace(position:Point,place:Place){return distance(position,PLACES[place].position)<(place==='courtyard'?4:2.65)}
export function faceActor(node:string):'xu'|'desk'|'lin'|'self'{
  return (data.nodes as Record<string,{actor:'xu'|'desk'|'lin'|'self'}>)[node]?.actor||'self'
}
export function agentStage(node:string):AgentStage{
  if(['notice','price_ground'].includes(node))return 'meet'
  if(['walk_up','door_chat'].includes(node))return 'tour'
  if(['walk_down','farewell','farewell_rights'].includes(node))return 'downstairs'
  if(['inspect_room','hub_unpaid','rights','authorization','documents_unavailable','terms','haggle','signing'].includes(node))return 'room'
  return 'gone'
}
