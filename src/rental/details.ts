import * as THREE from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import armchairModel from '../assets/rental/interior/oak-armchair.glb?url'

/** Small, correctly scaled household objects; their solids are in navigation.ts. */
export function createInteriorDetails(scene:THREE.Object3D,property:THREE.Object3D,wood:THREE.Material){
  const homeProps=new THREE.Group();homeProps.name='公寓生活细节';scene.add(homeProps)
  const officeProps=new THREE.Group();officeProps.name='一楼物业陈设';officeProps.position.z=15.4;property.add(officeProps)
  let staticProps=homeProps
  let disposed=false
  const palette=new Map<string,THREE.MeshStandardMaterial>()
  const mat=(color:string,roughness=.75,metalness=0)=>{
    const key=`${color}/${roughness}/${metalness}`
    if(!palette.has(key))palette.set(key,new THREE.MeshStandardMaterial({color,roughness,metalness}))
    return palette.get(key)!
  }
  const white=mat('#edece5',.55),ivory=mat('#d6d1c5'),ink=mat('#202c2d',.52),rubber=mat('#202422',.95),sage=mat('#718174'),steel=mat('#a8aaa4',.3,.86),glass=mat('#172728',.15,.4)
  function mesh(geometry:THREE.BufferGeometry,material:THREE.Material){
    const object=new THREE.Mesh(geometry,material);staticProps.add(object);object.castShadow=true;object.receiveShadow=true;return object
  }
  function box(w:number,h:number,d:number,x:number,y:number,z:number,material:THREE.Material,r=.006){
    const object=mesh(r?new RoundedBoxGeometry(w,h,d,2,Math.min(r,w/3,h/3,d/3)):new THREE.BoxGeometry(w,h,d),material);object.position.set(x,y,z);return object
  }
  function cylinder(r:number,h:number,x:number,y:number,z:number,material:THREE.Material,top=r){
    const object=mesh(new THREE.CylinderGeometry(top,r,h,24),material);object.position.set(x,y,z);return object
  }
  function tube(points:number[][],r:number,material:THREE.Material){return mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(p[0],p[1],p[2]))),24,r,7,false),material)}
  function ring(r:number,t:number,x:number,y:number,z:number,material:THREE.Material,flat=false){
    const object=mesh(new THREE.TorusGeometry(r,t,8,32),material);object.position.set(x,y,z);if(flat)object.rotation.x=-Math.PI/2;return object
  }
  function label(text:string,w:number,h:number,x:number,y:number,z:number,color='#f5f1e6',rotation=0){
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=Math.max(64,Math.round(512*h/w))
    const ctx=canvas.getContext('2d')!;ctx.fillStyle=color;ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.fillStyle='#445750';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font=`${Math.min(65,canvas.height*.3)}px Microsoft YaHei,sans-serif`
    text.split('\n').forEach((line,i,lines)=>ctx.fillText(line,256,canvas.height/2+(i-(lines.length-1)/2)*canvas.height/(lines.length+1),470))
    const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace
    const object=mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshStandardMaterial({map,roughness:.9,side:THREE.DoubleSide}));object.position.set(x,y,z);object.rotation.y=rotation;return object
  }
  // The kitchen sits under the rear window; worktops stay clear of the story desk.
  const cabinet=mat('#b7beb0'),stone=mat('#c6c5ba',.46),tile=mat('#dddfd5',.35)
  box(3.03,.74,.69,.58,.43,-3.52,cabinet,.012)
  box(3.12,.055,.77,.58,.825,-3.51,stone,.018)
  box(2.94,.1,.58,.58,.05,-3.53,ink)
  for(let i=0;i<5;i++){
    const x=-.62+i*.6
    box(.574,.65,.018,x,.46,-3.166,i===3?white:cabinet,.009)
    box(.22,.012,.016,x,.69,-3.147,steel,.004)
  }
  box(3.1,.16,.035,.58,.935,-3.87,tile)
  // A recessed stainless sink: rim, sloping bowl, drain and a curved tap.
  box(.64,.018,.46,-.35,.864,-3.5,steel,.035)
  box(.53,.015,.35,-.35,.874,-3.5,ink,.032)
  box(.43,.018,.25,-.35,.879,-3.5,mat('#858c84',.29,.7),.03)
  cylinder(.023,.004,-.35,.891,-3.5,steel)
  tube([[-.35,.86,-3.74],[-.35,1.06,-3.74],[-.35,1.17,-3.65],[-.35,1.14,-3.51],[-.35,1.08,-3.5]],.016,steel)
  cylinder(.026,.026,-.16,.87,-3.75,steel);box(.065,.012,.016,-.14,.9,-3.75,steel)
  cylinder(.04,.15,-.76,.93,-3.7,white);box(.034,.02,.018,-.76,1.02,-3.66,ink)
  const towel=box(.25,.025,.3,.07,.87,-3.43,sage,.012);towel.rotation.y=-.12
  // Two-ring hob, saucepan and utensils.
  box(.65,.018,.48,.73,.864,-3.51,glass,.018)
  for(const x of [.56,.92]){ring(.105,.004,x,.879,-3.52,steel,true);ring(.075,.003,x,.88,-3.52,steel,true)}
  cylinder(.105,.10,.55,.934,-3.52,steel)
  cylinder(.115,.012,.55,.991,-3.52,steel);box(.13,.017,.034,.55,1.015,-3.52,ink)
  box(.22,.025,.04,.75,.96,-3.52,ink,.012)
  cylinder(.055,.16,1.14,.94,-3.72,ivory)
  for(let i=0;i<4;i++){
    const utensil=box(.012,.3,.01,1.11+i*.02,1.13,-3.72,wood,.002);utensil.rotation.z=(i-1.5)*.075
  }
  // Kettle with a rounded lathed shell, spout and handle; two stacked cups.
  const kettle=mesh(new THREE.LatheGeometry([new THREE.Vector2(.09,0),new THREE.Vector2(.105,.02),new THREE.Vector2(.105,.11),new THREE.Vector2(.073,.19),new THREE.Vector2(.052,.205)],32),steel);kettle.position.set(1.56,.855,-3.54)
  cylinder(.064,.014,1.56,1.065,-3.54,ink)
  tube([[1.65,.89,-3.54],[1.74,.91,-3.54],[1.73,1.05,-3.54],[1.62,1.04,-3.54]],.014,ink)
  const spout=mesh(new THREE.ConeGeometry(.033,.11,16,1,true),steel);spout.position.set(1.45,.997,-3.54);spout.rotation.z=-1.05
  for(const [x,z] of [[1.91,-3.47],[1.95,-3.69]]){
    cylinder(.043,.07,x,.9,z,white);cylinder(.035,.003,x,.938,z,mat('#4c4031'));ring(.026,.007,x+.045,.905,z,white)
  }
  // Refrigerator, magnets and a modest microwave rather than an empty wall.
  box(.69,1.74,.69,2.65,.89,-3.5,white,.035)
  box(.66,1.03,.035,2.65,.64,-3.132,mat('#c7ccc5',.4,.25),.018)
  box(.66,.62,.035,2.65,1.49,-3.132,mat('#c7ccc5',.4,.25),.018)
  box(.022,.30,.034,2.38,.95,-3.09,steel)
  box(.022,.20,.034,2.38,1.34,-3.09,steel)
  label('电费 / 水费\n每月核对',.17,.18,2.73,1.33,-3.108,'#e5ddbd')
  cylinder(.022,.014,2.73,1.45,-3.09,sage).rotation.x=Math.PI/2
  box(.53,.34,.37,1.63,1.75,-3.67,white,.016)
  box(.39,.25,.02,1.57,1.75,-3.47,glass,.012)
  box(.018,.20,.03,1.76,1.75,-3.44,steel)
  for(const y of [1.68,1.81]){const knob=cylinder(.025,.012,1.86,y,-3.46,steel);knob.rotation.x=Math.PI/2}
  box(.64,.035,.43,1.63,1.56,-3.66,wood)
  tube([[1.37,1.55,-3.84],[1.37,1.32,-3.84],[1.37,1.32,-3.7]],.011,steel)
  tube([[1.89,1.55,-3.84],[1.89,1.32,-3.84],[1.89,1.32,-3.7]],.011,steel)
  // Entry: shoes, a shoe rack, umbrella, suitcase and a tray for keys.
  for(const y of [.15,.4,.66])box(.45,.025,.91,4.15,y,2.7,wood)
  for(const z of [2.3,3.1])box(.025,.66,.035,4.34,.33,z,ink)
  for(const y of [.195,.445])for(const z of [2.47,2.68]){
    const shoe=mesh(new THREE.SphereGeometry(1,20,12),y<.3?mat('#625746',.85):ivory);shoe.scale.set(.16,.055,.065);shoe.position.set(4.15,y,z)
    box(.27,.009,.13,4.15,y-.043,z,rubber,.012)
  }
  cylinder(.12,.023,4.13,.69,2.83,mat('#b08f5b',.48))
  ring(.025,.002,4.13,.709,2.83,steel,true);box(.05,.004,.016,4.19,.71,2.83,steel)
  box(.38,.57,.25,4.15,.35,1.68,mat('#495956',.7),.035)
  for(const z of [1.57,1.79])for(const x of [4.02,4.28]){const wheel=cylinder(.027,.025,x,.055,z,rubber);wheel.rotation.z=Math.PI/2}
  for(const x of [4.05,4.24])box(.012,.27,.012,x,.76,1.68,steel)
  box(.21,.028,.035,4.145,.9,1.68,ink,.01)
  for(let i=0;i<5;i++)box(.009,.42,.008,4.02+i*.063,.35,1.813,ink,.002)
  // Television/media storage fills the right wall without narrowing the route.
  box(.37,.45,1.65,4.15,.29,-.37,wood,.018)
  for(const z of [-.77,.03]){box(.018,.36,.76,3.947,.31,z,ivory);box(.014,.012,.16,3.929,.45,z,steel)}
  box(.04,.82,1.42,4.39,1.66,-.37,ink,.018)
  const screen=mesh(new THREE.PlaneGeometry(1.32,.72),new THREE.MeshStandardMaterial({color:'#253331',metalness:.65,roughness:.18}));screen.position.set(4.363,1.66,-.37);screen.rotation.y=-Math.PI/2
  const standby=mesh(new THREE.SphereGeometry(.003,8,6),new THREE.MeshBasicMaterial({color:'#bd5749'}));standby.position.set(4.356,1.273,-.37)
  tube([[4.36,1.24,-.37],[4.37,.84,-.37],[4.25,.57,-.37]],.003,ink)
  box(.15,.025,.19,4.13,.54,.08,white,.01)
  for(const z of [.015,.14]){const antenna=cylinder(.003,.17,4.17,.63,z,ink);antenna.rotation.z=.13}
  for(let i=0;i<3;i++)box(.19,.025,.26,4.13,.54+i*.025,-.78,i%2?ivory:sage)
  // Bedroom bedside storage, charger, reading material and wall outlets.
  box(.48,.47,.5,-1.09,.25,-2.86,wood,.018)
  for(const y of [.18,.39]){box(.44,.18,.018,-1.09,y,-2.596,ivory);box(.08,.012,.014,-1.09,y,-2.579,steel)}
  cylinder(.07,.012,-1.16,.5,-2.86,white);tube([[-1.16,.51,-2.86],[-1.16,.77,-2.86],[-1.07,.83,-2.86]],.009,steel)
  const bedsideShade=mesh(new THREE.ConeGeometry(.09,.10,24,1,true),ivory);bedsideShade.position.set(-1.06,.79,-2.86)
  box(.15,.009,.08,-.97,.5,-2.75,ink,.006)
  tube([[-1.04,.5,-2.75],[-1.19,.5,-2.7],[-1.31,.43,-2.7],[-1.32,.20,-3.38]],.0025,white)
  function outlet(x:number,y:number,z:number,rotation=0){
    const assembly=new THREE.Group();scene.add(assembly);assembly.position.set(x,y,z);assembly.rotation.y=rotation
    const face=new THREE.Mesh(new RoundedBoxGeometry(.09,.085,.012,2,.006),white);assembly.add(face)
    for(const dx of [-.018,.018]){const hole=new THREE.Mesh(new THREE.BoxGeometry(.006,.021,.003),ink);hole.position.set(dx,.005,.008);assembly.add(hole)}
  }
  outlet(-1.29,.3,-3.89);outlet(4.38,.32,2.55,-Math.PI/2);outlet(1.07,1.06,-3.88)
  // A doormat, high mirror, hooks, thermostat and wall switches.
  box(1.05,.012,.48,2.65,.012,3.54,mat('#978b73',1),.035)
  for(let i=0;i<13;i++)box(.98,.002,.008,2.65,.02,3.34+i*.032,mat('#706951',1),0)
  box(.035,1.1,.63,4.375,1.65,1.8,wood)
  box(.012,.98,.51,4.35,1.65,1.8,new THREE.MeshStandardMaterial({color:'#bdc8c2',metalness:1,roughness:.09}))
  for(const z of [2.38,2.67,2.96])tube([[4.38,1.8,z],[4.30,1.8,z],[4.29,1.86,z]],.009,steel)
  box(.018,.15,.14,4.38,1.45,3.46,white)
  box(.012,.09,.08,4.363,1.45,3.46,ivory)
  label('24°',.14,.10,3.87,1.5,3.885,'#e9ece2',Math.PI)
  // Desk equipment is deliberately ordinary: no clues or warnings are added.
  staticProps=officeProps
  box(.24,.025,.20,-2.7,1.11,7.64,ink)
  box(.045,.2,.04,-2.7,1.22,7.69,steel)
  box(.68,.40,.038,-2.7,1.46,7.69,ink,.016)
  label('物业管理\n访客登记   设备报修',.61,.32,-2.7,1.46,7.713,'#e6eeea')
  label('Q I H E',.21,.04,-2.7,1.46,7.667,'#273431',Math.PI)
  box(.42,.012,.15,-2.7,1.11,7.94,ink)
  for(let row=0;row<4;row++)for(let col=0;col<12;col++)box(.025,.006,.023,-2.85+col*.027,1.12,7.89+row*.028,mat('#53615b'),.002)
  const mouse=mesh(new THREE.SphereGeometry(1,16,10),ink);mouse.scale.set(.029,.018,.047);mouse.position.set(-2.35,1.12,7.91)
  box(.46,.22,.34,-.48,1.22,7.87,white,.025)
  box(.30,.025,.14,-.48,1.24,7.676,ink)
  box(.28,.008,.16,-.48,1.22,7.62,white)
  box(.34,.014,.24,-.48,1.34,7.89,ivory)
  label('登记簿',.30,.39,-1.65,1.102,7.47,'#e6e0cb').rotation.x=-Math.PI/2
  box(.31,.022,.4,-1.65,1.087,7.47,sage)
  const deskPen=cylinder(.004,.17,-1.42,1.11,7.48,ink);deskPen.rotation.z=Math.PI/2
  cylinder(.045,.13,-1.02,1.17,7.8,ivory)
  for(let i=0;i<3;i++)box(.006,.19,.006,-1.04+i*.016,1.29,7.8,ink,.001)
  const mug=cylinder(.044,.085,-2.12,1.15,7.75,white);ring(.027,.007,-2.067,1.16,7.75,white)
  cylinder(.036,.003,-2.12,1.195,7.75,mat('#504c36'))
  // Cabinet files, an analog clock, extinguisher and a waste bin in the lobby.
  box(1.25,1.22,.38,-3.72,.64,8.58,ivory,.02)
  for(const x of [-4.02,-3.42]){box(.59,1.12,.02,x,.67,8.375,white);box(.016,.18,.025,x+.20,.78,8.35,steel)}
  for(let i=0;i<7;i++){box(.055,.30,.23,-4.2+i*.095,1.42,8.58,i%2?sage:ink);label(String(2020+i),.04,.10,-4.2+i*.095,1.42,8.455,'#e5e5da',Math.PI)}
  const clock=cylinder(.23,.035,1.3,2.32,8.86,ink);clock.rotation.x=Math.PI/2
  const dial=cylinder(.21,.039,1.3,2.32,8.84,white);dial.rotation.x=Math.PI/2
  for(let i=0;i<12;i++){const a=i*Math.PI/6;box(.01,.025,.006,1.3+Math.sin(a)*.18,2.32+Math.cos(a)*.18,8.815,ink).rotation.z=-a}
  box(.012,.13,.006,1.28,2.37,8.80,ink).rotation.z=.6
  box(.008,.18,.006,1.36,2.31,8.79,ink).rotation.z=-1.3
  cylinder(.13,.32,-3.65,.17,7.05,ink)
  ring(.13,.015,-3.65,.33,7.05,steel,true)
  const red=mat('#9e4036',.55)
  cylinder(.075,.35,4.22,.27,8.53,red);box(.14,.12,.13,4.22,.5,8.53,ink)
  tube([[4.25,.5,8.53],[4.36,.44,8.52],[4.35,.22,8.52]],.012,rubber)
  label('灭火器',.27,.16,4.22,.83,8.78,'#f1e4d2',Math.PI)
  // Merge static props by material. Detail does not require hundreds of draw calls.
  for(const staticProps of [homeProps,officeProps]){
  staticProps.updateWorldMatrix(true,true)
  const inverse=staticProps.matrixWorld.clone().invert()
  const batches=new Map<THREE.Material,THREE.BufferGeometry[]>(),originals=new Set<THREE.BufferGeometry>()
  staticProps.traverse(node=>{
    if(node instanceof THREE.Mesh&&!Array.isArray(node.material)){
      const transformed=node.geometry.clone().applyMatrix4(inverse.clone().multiply(node.matrixWorld))
      const geometry=transformed.index?transformed.toNonIndexed():transformed
      if(geometry!==transformed)transformed.dispose()
      originals.add(node.geometry)
      const batch=batches.get(node.material)||[];batch.push(geometry);batches.set(node.material,batch)
    }
  })
  staticProps.clear()
  for(const [material,geometries] of batches){
    const merged=mergeGeometries(geometries,false)
    if(merged){const object=new THREE.Mesh(merged,material);object.castShadow=true;object.receiveShadow=true;staticProps.add(object)}
    geometries.forEach(geometry=>geometry.dispose())
  }
  originals.forEach(geometry=>geometry.dispose())
  }
  const ready=new GLTFLoader().loadAsync(armchairModel).then(gltf=>{
    if(disposed){gltf.scene.traverse(node=>{if(node instanceof THREE.Mesh){node.geometry.dispose();for(const material of Array.isArray(node.material)?node.material:[node.material]){for(const value of Object.values(material))if(value instanceof THREE.Texture)value.dispose();material.dispose()}}});return}
    const chair=gltf.scene;chair.name='橡木皮革扶手椅';chair.position.set(1.56,0,.42);chair.rotation.y=Math.PI;scene.add(chair)
    chair.traverse(node=>{if(node instanceof THREE.Mesh){node.castShadow=true;node.receiveShadow=true}})
    const waiting=chair.clone(true);waiting.position.set(1.9,0,23.63);waiting.rotation.y=Math.PI;property.add(waiting)
  })
  return {ready,dispose(){disposed=true}}
}
