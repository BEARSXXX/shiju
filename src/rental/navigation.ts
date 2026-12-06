export interface Point { x:number; z:number }
export interface Obstacle { x1:number; x2:number; z1:number; z2:number }
export type Place = 'courtyard' | 'stairs' | 'entrance' | 'living' | 'contract' | 'property'
export const PLAYER_RADIUS=.23
export const UPPER_FLOOR=3.4
export const STAIRS={left:5.37,right:7.68,top:6.5,bottom:13.3,count:20} as const
export const STAIR_RUN=(STAIRS.bottom-STAIRS.top)/STAIRS.count
export const STAIR_RISE=UPPER_FLOOR/STAIRS.count
export const EXIT:Point={x:14.25,z:12.25}
export function stairTreads(){return Array.from({length:STAIRS.count},(_,index)=>({
  height:(index+1)*STAIR_RISE,front:STAIRS.bottom-index*STAIR_RUN,back:STAIRS.bottom-(index+1)*STAIR_RUN,
}))}
export const START:Point={x:2.65,z:16.2}
export const PLACES:Record<Place,{label:string;position:Point;lookAt:Point}>={
  courtyard:{label:'一楼院区',position:{...START},lookAt:{x:3.65,z:14.9}},
  stairs:{label:'楼梯下口',position:{x:6.5,z:14},lookAt:{x:6.5,z:10}},
  entrance:{label:'二楼203门口',position:{x:2.65,z:5.7},lookAt:{x:2.65,z:4}},
  living:{label:'公寓起居区',position:{x:.1,z:.7},lookAt:{x:-2,z:-1.5}},
  contract:{label:'屋内交接桌',position:{x:2.9,z:.15},lookAt:{x:1.45,z:-.85}},
  property:{label:'一楼物业办公室',position:{x:-1.65,z:21.55},lookAt:{x:-1.65,z:23.75}},
}
// Floors never overlap in X/Z. The stair flight is the only connection.
export function floorHeight(p:Point):number{
  if(p.x>=STAIRS.left&&p.x<=STAIRS.right&&p.z>=STAIRS.top&&p.z<STAIRS.bottom){
    return Math.min(STAIRS.count,Math.ceil((STAIRS.bottom-p.z)/STAIR_RUN-1e-8))*STAIR_RISE
  }
  return p.z<7.1?UPPER_FLOOR:0
}
const inRect=(p:Point,x1:number,x2:number,z1:number,z2:number)=>p.x>=x1&&p.x<=x2&&p.z>=z1&&p.z<=z2
export const OBSTACLES:Obstacle[]=[
  {x1:-4.6,x2:1.9,z1:3.87,z2:4.13},{x1:3.35,x2:4.6,z1:3.87,z2:4.13},
  {x1:-4.6,x2:5.5,z1:6.78,z2:7.1},
  {x1:STAIRS.left-.055,x2:STAIRS.left+.055,z1:STAIRS.top,z2:STAIRS.bottom},
  {x1:STAIRS.right-.055,x2:STAIRS.right+.055,z1:4.65,z2:STAIRS.bottom},
  {x1:4.4,x2:STAIRS.right+.06,z1:4.60,z2:4.70}, // landing head rail
  {x1:4.4,x2:STAIRS.left+.06,z1:6.45,z2:6.55}, // landing lower rail ends before the flight
  {x1:-4.02,x2:-1.38,z1:-3.45,z2:-1.12},
  {x1:-4.05,x2:-1.05,z1:1.15,z2:2.3},
  {x1:-2.75,x2:-1.3,z1:-.32,z2:.72},
  {x1:.55,x2:2.35,z1:-1.4,z2:-.3},
  {x1:1.1,x2:2.05,z1:.05,z2:.8},
  {x1:3.3,x2:4.15,z1:-3.45,z2:-2.5},
  {x1:-1,x2:2.16,z1:-3.91,z2:-3.12},{x1:2.29,x2:3.01,z1:-3.86,z2:-3.11},
  {x1:3.91,x2:4.4,z1:2.22,z2:3.18},{x1:3.94,x2:4.38,z1:1.52,z2:1.84},
  {x1:-1.34,x2:-.84,z1:-3.12,z2:-2.6},{x1:3.93,x2:4.36,z1:-1.22,z2:.48},
  {x1:-4.6,x2:-.78,z1:19.88,z2:20.12},{x1:.78,x2:4.6,z1:19.88,z2:20.12},
  {x1:-3.45,x2:.1,z1:22.45,z2:23.52},
  {x1:-1.9,x2:-1.4,z1:23.52,z2:24.05},
  {x1:1.4,x2:2.45,z1:23.12,z2:24.1},
  {x1:-4.37,x2:-3.08,z1:23.75,z2:24.2},
  {x1:-5.2,x2:-3.9,z1:13.5,z2:15.5},{x1:7.15,x2:8.2,z1:16.9,z2:18.7},
  {x1:-5.4,x2:-4.4,z1:7.84,z2:8.36},{x1:-5.15,x2:-4.45,z1:16.3,z2:18.1},
  {x1:-.94,x2:-.78,z1:20,z2:21.35}, // held-open property door
  {x1:10.15,x2:10.45,z1:7.35,z2:14.3},{x1:10.15,x2:10.45,z1:16.5,z2:20},
]
const CLOSED_DOOR:Obstacle={x1:1.9,x2:3.35,z1:3.9,z2:4.1}
const OPEN_DOOR:Obstacle={x1:1.84,x2:2.02,z1:2.55,z2:4.05}
export function distance(a:Point,b:Point){return Math.hypot(a.x-b.x,a.z-b.z)}
function intersects(p:Point,box:Obstacle,radius=PLAYER_RADIUS){
  const x=Math.max(box.x1,Math.min(box.x2,p.x)),z=Math.max(box.z1,Math.min(box.z2,p.z))
  return Math.hypot(p.x-x,p.z-z)<radius
}
export function isWalkable(p:Point,doorOpen:boolean,radius=PLAYER_RADIUS){
  const floor=inRect(p,-4.25,4.25,-3.75,6.78)||inRect(p,4.25,STAIRS.right,4.65,6.5)
    ||inRect(p,STAIRS.left,STAIRS.right,STAIRS.top,STAIRS.bottom)||inRect(p,-5.5,8.6,13.3,19.88)
    ||inRect(p,-5.5,5.23,7.35,13.3)||inRect(p,-.78,.78,19.7,20.4)
    ||inRect(p,-4.25,4.25,20.12,24.75)
    ||inRect(p,8.3,15.15,14.55,16.25)||inRect(p,12.8,15.15,11.7,16.25)
  return floor&&!OBSTACLES.some(box=>intersects(p,box,radius))&&!intersects(p,doorOpen?OPEN_DOOR:CLOSED_DOOR,radius)
}
export function movePlayer(start:Point,dx:number,dz:number,doorOpen:boolean,radius=PLAYER_RADIUS):Point{
  let p={...start}
  const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.055))
  for(let i=0;i<steps;i++){
    const x={x:p.x+dx/steps,z:p.z};if(isWalkable(x,doorOpen,radius))p=x
    const z={x:p.x,z:p.z+dz/steps};if(isWalkable(z,doorOpen,radius))p=z
  }
  return p
}
// Companion routing only: the player is moved exclusively by physical keys.
export function findPath(start:Point,goal:Point,doorOpen:boolean,radius=PLAYER_RADIUS):Point[]{
  if(!isWalkable(goal,doorOpen,radius))return []
  const step=.25,width=84,height=116,minX=-5.5,minZ=-3.75
  const point=(id:number):Point=>({x:minX+(id%width)*step,z:minZ+Math.floor(id/width)*step})
  const walkable=(p:Point)=>isWalkable(p,doorOpen,radius)&&![...OBSTACLES,doorOpen?OPEN_DOOR:CLOSED_DOOR].some(box=>intersects(p,box,radius+.025))
  const nearest=(p:Point)=>{
    let found=-1,best=Infinity
    const gx=Math.round((p.x-minX)/step),gz=Math.round((p.z-minZ)/step)
    for(let x=gx-2;x<=gx+2;x++)for(let z=gz-2;z<=gz+2;z++){
      if(x<0||x>=width||z<0||z>=height)continue
      const id=z*width+x,candidate=point(id),d=distance(p,candidate)
      if(d<best&&walkable(candidate)){found=id;best=d}
    }
    return found
  }
  const from=nearest(start),to=nearest(goal)
  if(from<0||to<0||distance(point(from),start)>.5||distance(point(to),goal)>.5)return []
  const queue=[from],parents=new Int32Array(width*height).fill(-1);parents[from]=from
  const clear=(a:Point,b:Point)=>{
    const samples=Math.max(1,Math.ceil(distance(a,b)/.025))
    for(let s=1;s<=samples;s++)if(!walkable({x:a.x+(b.x-a.x)*s/samples,z:a.z+(b.z-a.z)*s/samples}))return false
    return true
  }
  for(let i=0;i<queue.length&&parents[to]===-1;i++){
    const current=queue[i]!,x=current%width,z=Math.floor(current/width)
    for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
      const nx=x+dx!,nz=z+dz!;if(nx<0||nx>=width||nz<0||nz>=height)continue
      const id=nz*width+nx
      if(parents[id]!==-1||!clear(point(current),point(id)))continue
      parents[id]=current;queue.push(id)
    }
  }
  if(parents[to]===-1)return []
  const ids=[to];while(ids.at(-1)!==from)ids.push(parents[ids.at(-1)!]!)
  const raw=ids.reverse().map(point);raw.push(goal)
  const smooth:Point[]=[];let origin=start
  for(let i=0;i<raw.length;){
    let furthest=i
    for(let j=i;j<raw.length;j++){if(!clear(origin,raw[j]!))break;furthest=j}
    smooth.push(raw[furthest]!);origin=raw[furthest]!;i=furthest+1
  }
  return smooth
}
export function locationName(p:Point){
  if(p.z>20)return '一楼 · 物业办公室'
  if(p.x>5.4&&p.z>=6.5&&p.z<13.3)return '公寓楼梯'
  if(p.z>=7.1)return '一楼 · 院区'
  if(p.z>4.15||p.x>4.25)return '二楼 · 203门口'
  return distance(p,PLACES.contract.position)<1.3?'203室 · 交接桌旁':'203室 · 起居区'
}
