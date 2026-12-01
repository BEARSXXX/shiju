import {test,expect} from '@playwright/test'
import {START,PLACES,isWalkable,movePlayer,findPath,distance} from '../../src/rental/navigation'

test('关闭的门和家具阻止穿行，较大步长也不穿墙',()=>{
  const blocked=movePlayer(START,0,-20,false)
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
      for(let i=1;i<=steps;i++)expect(isWalkable({x:position.x+(target.x-position.x)*i/steps,z:position.z+(target.z-position.z)*i/steps},true)).toBe(true)
      position=target
    }
    expect(distance(position,to.position)).toBeLessThan(.01)
  }
})

test('墙边移动允许沿墙滑动，不能越过房间边界',()=>{
  let p={x:4.24,z:5.1}
  for(let i=0;i<40;i++)p=movePlayer(p,.05,.04,true)
  expect(p.x).toBeLessThanOrEqual(4.25)
  expect(p.z).toBeGreaterThan(6)
})
