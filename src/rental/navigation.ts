export interface Point { x:number; z:number }
export interface Obstacle { x1:number; x2:number; z1:number; z2:number }
export type Place = 'entrance' | 'living' | 'contract' | 'service'

export const PLAYER_RADIUS = .23
export const START:Point = {x:2.65,z:5.6}
export const PLACES:Record<Place,{label:string;position:Point;lookAt:Point}> = {
  entrance:{label:'公寓门口',position:{x:2.65,z:5.4},lookAt:{x:2.65,z:3.8}},
  living:{label:'房间里',position:{x:.1,z:.7},lookAt:{x:-2,z:-1.5}},
  contract:{label:'交接桌',position:{x:2.9,z:.15},lookAt:{x:1.4,z:-.8}},
  service:{label:'楼栋服务台',position:{x:-1.65,z:6.15},lookAt:{x:-1.65,z:7.6}},
}

// Floor boundaries and furniture footprints are shared by walking and navigation.
export const OBSTACLES:Obstacle[] = [
  {x1:-4.6,x2:1.9,z1:3.87,z2:4.13},
  {x1:3.35,x2:4.6,z1:3.87,z2:4.13},
  {x1:-4.02,x2:-1.38,z1:-3.45,z2:-1.12}, // bed
  {x1:-4.05,x2:-1.05,z1:1.15,z2:2.3}, // sofa
  {x1:-2.75,x2:-1.3,z1:-.32,z2:.72}, // coffee table
  {x1:.55,x2:2.35,z1:-1.4,z2:-.3}, // contract table
  {x1:1.1,x2:2.05,z1:.05,z2:.8}, // chair
  {x1:3.3,x2:4.15,z1:-3.45,z2:-2.5}, // planter
  {x1:-3.45,x2:.1,z1:7.05,z2:8.12}, // service counter
  {x1:3.42,x2:3.88,z1:-1.4,z2:-.9}, // agent at the handover desk
  {x1:-1.9,x2:-1.4,z1:8.12,z2:8.6}, // service clerk
  {x1:-1,x2:2.16,z1:-3.91,z2:-3.12}, // kitchenette
  {x1:2.29,x2:3.01,z1:-3.86,z2:-3.11}, // refrigerator
  {x1:3.91,x2:4.4,z1:2.22,z2:3.18}, // shoe rack
  {x1:3.94,x2:4.38,z1:1.52,z2:1.84}, // suitcase
  {x1:-1.34,x2:-.84,z1:-3.12,z2:-2.6}, // bedside table
  {x1:1.4,x2:2.45,z1:7.72,z2:8.7}, // waiting chair
  {x1:-4.37,x2:-3.08,z1:8.35,z2:8.8}, // file cabinet
  {x1:3.93,x2:4.36,z1:-1.22,z2:.48}, // media cabinet
]
const CLOSED_DOOR:Obstacle = {x1:1.9,x2:3.35,z1:3.9,z2:4.1}
const OPEN_DOOR:Obstacle = {x1:1.84,x2:2.02,z1:2.55,z2:4.05}

export function distance(a:Point,b:Point) { return Math.hypot(a.x-b.x,a.z-b.z) }
function intersects(p:Point,box:Obstacle) {
  const x=Math.max(box.x1,Math.min(box.x2,p.x)), z=Math.max(box.z1,Math.min(box.z2,p.z))
  return Math.hypot(p.x-x,p.z-z)<PLAYER_RADIUS
}
export function isWalkable(p:Point,doorOpen:boolean) {
  return p.x>=-4.25 && p.x<=4.25 && p.z>=-3.75 && p.z<=8.65
    && ![...OBSTACLES,doorOpen?OPEN_DOOR:CLOSED_DOOR].some(box=>intersects(p,box))
}
export function movePlayer(start:Point,dx:number,dz:number,doorOpen:boolean):Point {
  let p={...start}
  const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.055))
  for(let i=0;i<steps;i++) {
    const nextX={x:p.x+dx/steps,z:p.z}
    if(isWalkable(nextX,doorOpen))p=nextX
    const nextZ={x:p.x,z:p.z+dz/steps}
    if(isWalkable(nextZ,doorOpen))p=nextZ
  }
  return p
}

// Small floor: breadth-first navigation is predictable and needs no external navmesh.
export function findPath(start:Point,goal:Point,doorOpen:boolean):Point[] {
  if(!isWalkable(goal,doorOpen))return []
  const step=.25, width=35, height=51
  const point=(id:number):Point=>({x:-4.25+(id%width)*step,z:-3.75+Math.floor(id/width)*step})
  const nearest=(p:Point) => {
    let found=-1, best=Infinity
    for(let id=0;id<width*height;id++) {
      const candidate=point(id), d=distance(p,candidate)
      if(d<best && isWalkable(candidate,doorOpen)){found=id;best=d}
    }
    return found
  }
  const from=nearest(start),to=nearest(goal)
  if(from<0 || to<0 || distance(point(from),start)>.5 || distance(point(to),goal)>.5)return []
  const queue=[from], parents=new Int32Array(width*height).fill(-1)
  parents[from]=from
  for(let i=0;i<queue.length && parents[to]===-1;i++) {
    const current=queue[i]!,x=current%width,z=Math.floor(current/width)
    for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nx=x+dx!, nz=z+dz!
      if(nx<0||nx>=width||nz<0||nz>=height)continue
      const id=nz*width+nx
      if(parents[id]!==-1 || !isWalkable(point(id),doorOpen))continue
      parents[id]=current;queue.push(id)
    }
  }
  if(parents[to]===-1)return []
  const ids=[to]
  while(ids[ids.length-1]!==from)ids.push(parents[ids[ids.length-1]!]!)
  const raw=ids.reverse().map(point)
  raw.push(goal)
  const smooth:Point[]=[]
  let origin=start
  for(let i=0;i<raw.length;) {
    let furthest=i
    for(let j=i;j<raw.length;j++) {
      const target=raw[j]!, samples=Math.max(1,Math.ceil(distance(origin,target)/.04))
      let clear=true
      for(let s=1;s<=samples;s++) {
        if(!isWalkable({x:origin.x+(target.x-origin.x)*s/samples,z:origin.z+(target.z-origin.z)*s/samples},doorOpen)){clear=false;break}
      }
      if(!clear)break
      furthest=j
    }
    smooth.push(raw[furthest]!);origin=raw[furthest]!;i=furthest+1
  }
  return smooth
}

export function locationName(p:Point) {
  if(p.z>4.15)return p.x<.5?'楼栋服务区':'公寓门口'
  if(distance(p,PLACES.contract.position)<1.3)return '交接桌附近'
  return '603室内'
}
