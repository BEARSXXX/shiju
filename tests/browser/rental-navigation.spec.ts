import {test,expect} from '@playwright/test'
import {START,PLACES,isWalkable,movePlayer,findPath,distance,floorHeight,UPPER_FLOOR,STAIRS,STAIR_RISE,stairTreads,EXIT} from '../../src/rental/navigation'

test('关闭的门和家具阻止穿行，较大步长也不穿墙',()=>{
  const blocked=movePlayer(PLACES.entrance.position,0,-20,false)
  expect(blocked.z).toBeGreaterThan(4.3)
  expect(findPath(START,PLACES.living.position,false)).toEqual([])
  expect(isWalkable({x:-2.7,z:-2.3},true)).toBe(false)
  const boundary=movePlayer({x:0,z:6},-40,0,true)
  expect(boundary.x).toBeGreaterThanOrEqual(-4.25)
})

test('开门后各个位置之间有连续可走的路线，不穿过家具或门扇',()=>{
  for(const from of Object.values(PLACES))for(const to of Object.values(PLACES)){
    const path=findPath(from.position,to.position,true)
    expect(path.length).toBeGreaterThan(0)
    let position=from.position
    for(const target of path){
      const steps=Math.max(1,Math.ceil(distance(position,target)/.03))
      for(let i=1;i<=steps;i++){
        const point={x:position.x+(target.x-position.x)*i/steps,z:position.z+(target.z-position.z)*i/steps}
        expect(isWalkable(point,true),`${from.label} -> ${to.label}: ${JSON.stringify(point)}`).toBe(true)
      }
      position=target
    }
    expect(distance(position,to.position)).toBeLessThan(.01)
  }
})

test('楼梯两侧不能横穿，楼上与一楼之间没有跨层捷径',()=>{
  let p={x:6.6,z:9}
  for(let i=0;i<40;i++)p=movePlayer(p,.05,.04,true)
  expect(p.x).toBeLessThan(7.4)
  expect(p.z).toBeGreaterThan(10)
  expect(movePlayer({x:3,z:7.5},0,-4,true).z).toBeGreaterThan(7.3)
})
test('上楼路线经过实体台阶，单步不跨层，脚下不低于可见踏步',()=>{
  const path=findPath(START,PLACES.entrance.position,false)
  let origin=START,previous=0,max=0
  for(const target of path){
    const count=Math.max(1,Math.ceil(distance(origin,target)/.03))
    for(let i=1;i<=count;i++){
      const point={x:origin.x+(target.x-origin.x)*i/count,z:origin.z+(target.z-origin.z)*i/count},height=floorHeight(point)
      expect(Math.abs(height-previous)).toBeLessThanOrEqual(STAIR_RISE+.001)
      if(point.x>STAIRS.left&&point.x<STAIRS.right&&point.z>STAIRS.top&&point.z<STAIRS.bottom){
        const surface=stairTreads().find(step=>point.z<step.front&&point.z>=step.back)!
        expect(height).toBeCloseTo(surface.height)
      }
      previous=height;max=Math.max(max,height)
    }
    origin=target
  }
  expect(max).toBeCloseTo(UPPER_FLOOR)
  expect(floorHeight(PLACES.property.position)).toBe(0)
})

test('楼梯护栏与平台围栏挡住斜走和大步长，不能侧入台阶或跨栏下坠',()=>{
  for(const z of [6.8,8,10.2,12.9]){
    expect(movePlayer({x:6.5,z},-20,0,true).x).toBeGreaterThan(STAIRS.left+.23)
    expect(movePlayer({x:6.5,z},20,0,true).x).toBeLessThan(STAIRS.right-.23)
  }
  expect(movePlayer({x:6.5,z:5.4},0,-10,true).z).toBeGreaterThan(4.85)
  expect(movePlayer({x:4.9,z:5.7},0,5,true).z).toBeLessThan(6.23)
})
test('许明能沿实体出口走到围墙后面，不在院区中途消失',()=>{
  const path=findPath(PLACES.courtyard.position,EXIT,true)
  expect(path.length).toBeGreaterThan(1)
  let position=PLACES.courtyard.position
  for(const target of path){
    const steps=Math.ceil(distance(position,target)/.025)
    for(let i=1;i<=steps;i++)expect(isWalkable({x:position.x+(target.x-position.x)*i/steps,z:position.z+(target.z-position.z)*i/steps},true)).toBe(true)
    position=target
  }
  expect(distance(position,EXIT)).toBeLessThan(.01)
  expect(EXIT.x).toBeGreaterThan(10.5)
  expect(EXIT.z).toBeLessThan(14.3)
})
test('同行人物按肩宽留出护栏余量，仍可通过房门并走出院门',()=>{
  const points=[{x:3.65,z:14.9},{x:3.65,z:5.3},{x:3.65,z:-1.7},EXIT]
  for(let i=1;i<points.length;i++)expect(findPath(points[i-1]!,points[i]!,true,.33).length).toBeGreaterThan(0)
})
