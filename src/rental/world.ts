import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { createPerson } from './people'
import { createInteriorDetails } from './details'
import floorColor from '../assets/rental/wood-floor-diff.jpg?url'
import floorNormal from '../assets/rental/wood-floor-nor_gl.jpg?url'
import floorRough from '../assets/rental/wood-floor-rough.jpg?url'
import fabricNormal from '../assets/rental/interior/fabric_pattern_07-nor_gl.jpg?url'
import fabricRough from '../assets/rental/interior/fabric_pattern_07-Rough.jpg?url'
import plasterNormal from '../assets/rental/interior/painted_plaster_wall-nor_gl.jpg?url'
import plasterRough from '../assets/rental/interior/painted_plaster_wall-Rough.jpg?url'
import {START,UPPER_FLOOR,STAIRS,EXIT,floorHeight,findPath,movePlayer,distance,type Point} from './navigation'
import {createExterior} from './exterior'
export type AgentStage='meet'|'tour'|'room'|'downstairs'|'gone'

export type Hotspot = 'door' | 'contract' | 'service' | 'agent'
export const HOTSPOT_LABELS:Record<Hotspot,string> = {
  door:'203房门',contract:'桌上的租赁合同',service:'物业工作人员',agent:'许明',
}
export interface RentalWorld {
  ready:Promise<void>
  pose(position:Point,yaw:number,pitch:number):void
  arriveUpstairs(position:Point):void
  door(open:boolean):void
  story(state:{stage:AgentStage;inside:boolean;talking:'xu'|'desk'|'lin'|'self'|null;paused?:boolean}):void
  target(id:Hotspot):THREE.Vector3
  agentVisible():boolean
  agentDeparted():boolean
  agentFootClearance():number|null
  nearby(range?:number):Hotspot[]
  pick(clientX:number,clientY:number):Hotspot|null
  resize(width:number,height:number):void
  render(dt:number):void
  dispose():void
}

export function createRentalWorld(canvas:HTMLCanvasElement):RentalWorld {
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.6))
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=THREE.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate=false
  renderer.toneMapping=THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure=.92
  const scene=new THREE.Scene()
  scene.background=new THREE.Color('#dbe4df')
  scene.fog=new THREE.Fog('#dbe4df',35,85)
  const upper=new THREE.Group();upper.position.y=UPPER_FLOOR;scene.add(upper)
  const property=new THREE.Group();scene.add(property)
  const camera=new THREE.PerspectiveCamera(66,1,.06,100)
  const environment=new RoomEnvironment(),pmrem=new THREE.PMREMGenerator(renderer)
  const environmentTarget=pmrem.fromScene(environment,.04)
  scene.environment=environmentTarget.texture;scene.environmentIntensity=.42
  environment.dispose();pmrem.dispose()
  camera.rotation.order='YXZ'
  const ray=new THREE.Raycaster(), blockers:THREE.Object3D[]=[], picks:THREE.Object3D[]=[]
  const anchors:Record<Hotspot,THREE.Vector3>={
    door:new THREE.Vector3(),contract:new THREE.Vector3(1.45,UPPER_FLOOR+.816,-.84),
    service:new THREE.Vector3(-1.65,1.72,23.75),agent:new THREE.Vector3(3.65,1.7,14.9),
  }
  const palette={wall:'#ece9df',trim:'#e2dbce',wood:'#967252',oak:'#c1a080',green:'#687e70',dark:'#344c46',fabric:'#c0c2aa'}
  const material=(color:string,roughness=.8)=>new THREE.MeshStandardMaterial({color,roughness})
  const mats={wall:material(palette.wall),trim:material(palette.trim),wood:material(palette.wood),
    oak:material(palette.oak),green:material(palette.green),dark:material(palette.dark),
    fabric:material(palette.fabric),cream:material('#e1d6c3'),white:material('#f5f0e5'),metal:new THREE.MeshStandardMaterial({color:'#938e84',roughness:.28,metalness:.8})}
  function mesh(geometry:THREE.BufferGeometry,mat:THREE.Material,parent:THREE.Object3D=upper) {
    const object=new THREE.Mesh(geometry,mat)
    object.castShadow=true;object.receiveShadow=true;parent.add(object)
    return object
  }
  function box(w:number,h:number,d:number,x:number,y:number,z:number,mat:THREE.Material,parent:THREE.Object3D=upper,rounded=0) {
    const object=mesh(rounded?new RoundedBoxGeometry(w,h,d,2,Math.min(rounded,w/3,h/3,d/3)):new THREE.BoxGeometry(w,h,d),mat,parent)
    object.position.set(x,y,z);return object
  }
  function cylinder(radius:number,height:number,x:number,y:number,z:number,mat:THREE.Material,parent:THREE.Object3D=upper) {
    const object=mesh(new THREE.CylinderGeometry(radius,radius,height,24),mat,parent)
    object.position.set(x,y,z);return object
  }
  let seed=31
  const random=()=>{seed=(seed*16807)%2147483647;return seed/2147483647}
  function texture(draw:(ctx:CanvasRenderingContext2D)=>void,size=512) {
    const paper=document.createElement('canvas');paper.width=paper.height=size
    const ctx=paper.getContext('2d')!
    draw(ctx)
    const map=new THREE.CanvasTexture(paper)
    map.colorSpace=THREE.SRGBColorSpace
    map.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy())
    return map
  }
  const loader=new THREE.TextureLoader(),surfaceTextures:THREE.Texture[]=[]
  function loadSurface(url:string,color=false,repeatX=3,repeatY=2.7){
    const map=loader.load(url);map.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace
    map.wrapS=map.wrapT=THREE.RepeatWrapping;map.repeat.set(repeatX,repeatY)
    map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());surfaceTextures.push(map);return map
  }
  const floorMat=new THREE.MeshStandardMaterial({map:loadSurface(floorColor,true),normalMap:loadSurface(floorNormal),roughnessMap:loadSurface(floorRough),normalScale:new THREE.Vector2(.35,.35),roughness:.8})
  const woodMap=loadSurface(floorColor,true,.65,.8)
  mats.wood.map=woodMap;mats.oak.map=woodMap;mats.wood.color.set('#bca58a');mats.oak.color.set('#dfccb2')
  mats.wall.normalMap=loadSurface(plasterNormal,false,4,2);mats.wall.normalScale.set(.16,.16)
  mats.wall.roughnessMap=loadSurface(plasterRough,false,4,2);mats.wall.color.set('#faf8f0')
  mats.fabric.normalMap=loadSurface(fabricNormal,false,3,2);mats.fabric.normalScale.set(.32,.32)
  mats.fabric.roughnessMap=loadSurface(fabricRough,false,3,2);mats.fabric.color.set('#b3b7a7')
  const linen=mats.fabric.clone();linen.color.set('#ece3cf')
  const duvet=mats.fabric.clone();duvet.color.set('#7e8e79')
  function floor(w:number,d:number,x:number,z:number,mat:THREE.Material,parent:THREE.Object3D=upper) {
    const object=mesh(new THREE.PlaneGeometry(w,d),mat,parent)
    object.rotation.x=-Math.PI/2;object.position.set(x,0,z);object.castShadow=false
    return object
  }
  floor(9,8,0,0,floorMat)
  floor(9,3,0,5.5,material('#c9ccbf'))
  for(let x=-4.5;x<=4.5;x+=1.5)box(.012,.003,3,x,.002,5.5,material('#aeb5ab'))
  for(let z=4;z<=7;z+=1.25)box(9,.003,.012,0,.002,z,material('#aeb5ab'))
  const wall=(w:number,h:number,d:number,x:number,y:number,z:number,mat:THREE.Material=mats.wall)=>{
    const object=box(w,h,d,x,y,z,mat);blockers.push(object);picks.push(object);return object
  }
  wall(.16,3.1,11,-4.5,1.55,1.5)
  wall(.16,3.1,8,4.5,1.55,0)
  // Open gallery on the courtyard side; balustrade supplied by exterior.ts.
  wall(6.4,3.1,.2,-1.3,1.55,4)
  wall(1.15,3.1,.2,3.925,1.55,4)
  wall(1.45,.66,.2,2.625,2.77,4)
  wall(2.55,3.1,.16,-3.225,1.55,-4)
  wall(1.55,3.1,.16,3.725,1.55,-4)
  wall(4.9,.8,.16,.45,.4,-4)
  wall(4.9,.38,.16,.45,2.91,-4)
  // Ceiling, skirting and window reveal give the small room a coherent scale.
  box(9,.1,11,0,3.15,1.5,mats.white)
  for(const x of [-4.39,4.39])box(.055,.105,7.85,x,.052,0,mats.trim)
  box(6.2,.105,.07,-1.3,.052,3.87,mats.trim)
  box(9,.105,.07,0,.052,6.87,mats.trim)
  for(const x of [-2.0,2.9])box(.07,2,.16,x,1.75,-3.98,mats.dark)
  for(const y of [.8,2.7])box(4.98,.07,.16,.45,y,-3.98,mats.dark)
  box(.05,1.85,.08,.45,1.75,-3.96,mats.dark)
  const glass=new THREE.MeshStandardMaterial({color:'#d4e5df',transparent:true,opacity:.17,roughness:.15,side:THREE.DoubleSide})
  const windowGlass=box(4.8,1.82,.012,.45,1.75,-4,glass);windowGlass.castShadow=false
  box(5.25,.09,.42,.45,.76,-3.82,mats.white)
  const exterior=createExterior(scene,blockers,picks,Math.min(8,renderer.capabilities.getMaxAnisotropy()))
  // A calm daylight direction; local lamps supplement the public service area.
  scene.add(new THREE.HemisphereLight('#dce9f2','#655647',.78))
  scene.add(new THREE.AmbientLight('#fff5e4',.09))
  const sun=new THREE.DirectionalLight('#fff0d8',2.6)
  sun.position.set(-10,18,-12);sun.target.position.set(0,0,10);scene.add(sun,sun.target)
  sun.castShadow=true;sun.shadow.mapSize.set(1024,1024)
  Object.assign(sun.shadow.camera,{left:-24,right:24,top:24,bottom:-24,near:.5,far:75})
  sun.shadow.bias=-.00035;sun.shadow.normalBias=.025
  const lobbyLight=new THREE.PointLight('#fff0d7',24,11,2)
  lobbyLight.position.set(-1,UPPER_FLOOR+2.65,5.6);scene.add(lobbyLight)
  const windowFill=new THREE.DirectionalLight('#dceafa',.65);windowFill.position.set(1,UPPER_FLOOR+2,-3);windowFill.target.position.set(0,UPPER_FLOOR+1,2);scene.add(windowFill,windowFill.target)
  const roomLight=new THREE.PointLight('#fff0da',10,8,2);roomLight.position.set(0,UPPER_FLOOR+2.85,1.5);scene.add(roomLight)
  for(const z of [1.5,5.7]) {
    cylinder(.36,.055,0,3.04,z,mats.dark)
    cylinder(.3,.025,0,3.0,z,new THREE.MeshStandardMaterial({color:'#fff2d9',emissive:'#fff1d1',emissiveIntensity:1.3}))
  }
  // Soft contact occlusion keeps furniture grounded without a costly full-screen pass.
  const shadowMap=texture(ctx=>{
    ctx.clearRect(0,0,512,512);const gradient=ctx.createRadialGradient(256,256,40,256,256,250)
    gradient.addColorStop(0,'rgba(24,23,18,.43)');gradient.addColorStop(.5,'rgba(24,23,18,.22)');gradient.addColorStop(1,'rgba(24,23,18,0)');ctx.fillStyle=gradient;ctx.fillRect(0,0,512,512)
  })
  const shadowMaterial=new THREE.MeshBasicMaterial({map:shadowMap,transparent:true,depthWrite:false,toneMapped:false})
  for(const [x,z,w,d] of [[-2.7,-2.28,3.2,2.9],[-2.6,1.7,3.5,1.8],[1.45,-.85,2.4,1.7],[.6,-3.5,3.5,1.3],[2.65,-3.5,1.1,1.1],[4.15,2.7,.8,1.3],[4.15,1.68,.7,.8],[-1.09,-2.86,.8,.8]]){
    const contact=floor(w!,d!,x!,z!,shadowMaterial);contact.position.y=.006
  }
  // Bed and living furniture are original procedural models; no CDN assets.
  box(2.6,.38,2.3,-2.7,.24,-2.28,mats.wood,upper,.06)
  box(2.48,.22,2.18,-2.7,.52,-2.28,mats.white,upper,.09)
  box(2.5,1,.12,-2.7,.8,-3.44,mats.fabric,upper,.06)
  // A draped duvet with a turned edge instead of a rigid rectangular slab.
  const blanketGeometry=new THREE.PlaneGeometry(2.5,1.7,40,28),blanketPoints=blanketGeometry.getAttribute('position')
  for(let i=0;i<blanketPoints.count;i++){
    const x=blanketPoints.getX(i),z=blanketPoints.getY(i)
    const edge=Math.max(0,(Math.abs(x)-1.08)/.17)
    blanketPoints.setXYZ(i,x,.71-edge*.26+Math.sin(x*24+z*4)*.009+Math.cos(z*10+x*3)*.008,z)
  }
  blanketGeometry.computeVertexNormals();const blanket=mesh(blanketGeometry,duvet);blanket.position.set(-2.7,0,-1.92);blanket.material.side=THREE.DoubleSide
  for(const x of [-3.3,-2.1])box(1.05,.17,.55,x,.72,-3.0,linen,upper,.08)
  for(const x of [-3.9,-1.5])for(const z of [1.35,2.1])cylinder(.035,.22,x,.11,z,mats.dark)
  box(2.9,.3,1.08,-2.6,.33,1.7,mats.fabric,upper,.08)
  box(2.85,.75,.24,-2.6,.8,2.12,mats.fabric,upper,.08)
  for(const x of [-4,-1.2])box(.22,.63,1.12,x,.63,1.7,mats.fabric,upper,.07)
  for(const x of [-3.3,-1.95])box(1.23,.18,.8,x,.57,1.61,linen,upper,.07)
  const pillow=box(.5,.5,.15,-3.45,.92,1.92,mats.green,upper,.08);pillow.rotation.z=.15
  const pillow2=box(.52,.5,.16,-1.75,.9,1.93,material('#af8c6e'),upper,.08);pillow2.rotation.z=-.13
  const rugMap=texture(ctx=>{
    ctx.fillStyle='#c7c1ae';ctx.fillRect(0,0,512,512)
    for(let i=0;i<512;i+=4){ctx.fillStyle=i%8?'rgba(255,255,255,.08)':'rgba(60,55,40,.06)';ctx.fillRect(i,0,1,512);ctx.fillRect(0,i,512,1)}
    ctx.strokeStyle='#a29e88';ctx.lineWidth=6;ctx.strokeRect(17,17,478,478)
  })
  const rug=floor(3.5,2.5,-2.25,.4,new THREE.MeshStandardMaterial({map:rugMap,roughness:1}));rug.position.y=.007
  box(1.4,.1,.95,-2.02,.47,.2,mats.oak,upper,.08)
  for(const x of [-2.48,-1.55])for(const z of [-.08,.48])cylinder(.04,.43,x,.22,z,mats.dark)
  cylinder(.1,.14,-2.1,.59,.14,mats.white)
  const handle=mesh(new THREE.TorusGeometry(.065,.014,8,18),mats.white);handle.position.set(-1.99,.6,.14)
  for(let i=0;i<3;i++)box(.4,.025,.29,-1.75,.54+i*.026,.23,i%2?mats.green:mats.cream)
  // Contract table and its paper are physical picking targets.
  const table=box(1.8,.08,1.1,1.45,.77,-.85,mats.oak,upper,.04);blockers.push(table);picks.push(table)
  for(const x of [.72,2.18])for(const z of [-1.2,-.5])box(.07,.75,.07,x,.375,z,mats.dark)
  const paperMap=texture(ctx=>{
    ctx.fillStyle='#faf6e8';ctx.fillRect(0,0,512,512)
    ctx.fillStyle='#31443e';ctx.font='bold 32px "Microsoft YaHei",sans-serif';ctx.textAlign='center'
    ctx.fillText('房屋租赁合同',256,78)
    ctx.font='22px "Microsoft YaHei",sans-serif';ctx.textAlign='left'
    for(const [i,line] of ['栖禾公寓 · 203室','租期：三个月','月租：1800澳元','押金：1800澳元'].entries())ctx.fillText(line,60,150+i*52)
    ctx.strokeStyle='#b6b3a4';ctx.beginPath();ctx.moveTo(60,405);ctx.lineTo(450,405);ctx.stroke()
  })
  // World units are metres: keep the physical sheet at A4 size; F opens its readable view.
  const contractPaper=mesh(new THREE.PlaneGeometry(.21,.297),new THREE.MeshStandardMaterial({map:paperMap,roughness:1,side:THREE.DoubleSide}))
  contractPaper.rotation.x=-Math.PI/2;contractPaper.position.set(1.45,.816,-.84)
  contractPaper.userData.hotspot='contract';picks.push(contractPaper)
  box(.24,.008,.32,.93,.817,-.9,mats.green,upper,.01)
  const pen=cylinder(.004,.15,1.68,.817,-.65,mats.metal);pen.rotation.z=Math.PI/2
  const lampBase=cylinder(.12,.035,2.08,.83,-1.18,mats.dark)
  box(.025,.47,.025,2.08,1.08,-1.18,mats.dark)
  const shade=mesh(new THREE.ConeGeometry(.2,.2,24,1,true),mats.cream);shade.position.set(2.08,1.35,-1.18)
  lampBase.castShadow=false
  function plant(x:number,z:number,size=1) {
    cylinder(.22*size,.45*size,x,.225*size,z,mats.cream)
    cylinder(.17*size,.015,x,.455*size,z,material('#5b5142'))
    const leafMaterials=['#546f4c','#6b8256','#3e604b'].map(color=>new THREE.MeshStandardMaterial({color,roughness:.72,side:THREE.DoubleSide}))
    const stemMaterial=material('#607044')
    for(let i=0;i<9;i++) {
      const angle=i*2.4,radius=(.16+random()*.18)*size,height=(.65+random()*.4)*size
      const base=new THREE.Vector3(x+Math.cos(angle)*radius,height,z+Math.sin(angle)*radius)
      mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(x,.43*size,z),new THREE.Vector3(x+Math.cos(angle)*radius*.4,height*.78,z+Math.sin(angle)*radius*.4),base]),12,.006*size,6,false),stemMaterial)
      const geometry=new THREE.PlaneGeometry(1,1,12,16),positions=geometry.getAttribute('position')
      for(let j=0;j<positions.count;j++){
        const u=positions.getX(j)*2,v=positions.getY(j)+.5
        const width=Math.pow(Math.sin(v*Math.PI),.8)*.13*size
        positions.setXYZ(j,u*width,v*.46*size,(Math.sin(v*Math.PI)*.045+Math.abs(u)*.018)*size)
      }
      geometry.computeVertexNormals();const leaf=mesh(geometry,leafMaterials[i%3]!)
      leaf.position.copy(base);leaf.rotation.set(.25+random()*.3,angle,Math.sin(angle)*.55)
    }
  }
  plant(3.75,-2.98,1.1)
  plant(-3.8,6.1,.8)
  // More lived-in detail: curtains, bed stitching, storage, air conditioning and framed art.
  const curtainMaterial=linen.clone();curtainMaterial.side=THREE.DoubleSide
  for(const side of [-1,1]){
    const geometry=new THREE.PlaneGeometry(.61,2.35,60,16),points=geometry.getAttribute('position')
    for(let i=0;i<points.count;i++){
      const x=points.getX(i),y=points.getY(i),fold=Math.cos((x+.305)/.61*Math.PI*14)
      points.setXYZ(i,x,y+(y<-.9?Math.sin(x*48)*.012:0),fold*.045)
    }
    geometry.computeVertexNormals();const curtain=mesh(geometry,curtainMaterial);curtain.position.set(side<0?-1.93:2.68,1.58,-3.64)
  }
  const curtainRail=cylinder(.025,5.6,.45,2.84,-3.64,mats.metal);curtainRail.rotation.z=Math.PI/2
  box(1.5,.32,.2,-3.15,2.55,-3.77,mats.white,upper,.05)
  for(let i=0;i<7;i++)box(1.29,.012,.018,-3.15,2.43+i*.012,-3.65,mats.trim)
  box(1.04,1.55,.5,-4.08,.775,-.25,mats.oak,upper,.025)
  for(const y of [.06,.52,1.01,1.52])box(1.02,.04,.51,-4.08,y,-.25,mats.wood)
  for(let i=0;i<7;i++)box(.045,.23+random()*.12,.23,-4.45+i*.09,.7,-.22,i%3?mats.green:mats.cream)
  const art=texture(ctx=>{
    ctx.fillStyle='#e9e5da';ctx.fillRect(0,0,512,512)
    ctx.fillStyle='#bb9c6a';ctx.beginPath();ctx.arc(330,175,70,0,Math.PI*2);ctx.fill()
    for(let i=0;i<5;i++){ctx.fillStyle=['#aeb9aa','#8c9e90','#6e877a','#486c60','#2c544a'][i]!;ctx.beginPath();ctx.moveTo(0,512);ctx.lineTo(0,230+i*45);for(let x=0;x<=512;x+=16)ctx.lineTo(x,230+i*45+Math.sin(x*.009+i)*50);ctx.lineTo(512,512);ctx.fill()}
  })
  box(.07,1.16,1.7,-4.38,1.97,1.58,mats.wood)
  const artwork=mesh(new THREE.PlaneGeometry(1.52,1),new THREE.MeshStandardMaterial({map:art,roughness:1}));artwork.position.set(-4.335,1.97,1.58);artwork.rotation.y=Math.PI/2
  function sign(text:string,width:number,height:number,x:number,y:number,z:number,rotation=0,parent:THREE.Object3D=upper):THREE.Mesh {
    const board=document.createElement('canvas');board.width=1024;board.height=Math.round(1024*height/width)
    const ctx=board.getContext('2d')!,lines=text.split('\n'),font=Math.min(board.height/(lines.length+1.4),130)
    ctx.fillStyle='#eff0e6';ctx.fillRect(0,0,board.width,board.height)
    ctx.fillStyle='#35524a';ctx.textAlign='center';ctx.textBaseline='middle'
    ctx.font=`500 ${font}px "Microsoft YaHei",sans-serif`
    lines.forEach((line,i)=>ctx.fillText(line,512,board.height/2+(i-(lines.length-1)/2)*font*1.35,930))
    const map=new THREE.CanvasTexture(board);map.colorSpace=THREE.SRGBColorSpace
    const panel=mesh(new THREE.PlaneGeometry(width,height),new THREE.MeshStandardMaterial({map,roughness:1,side:THREE.DoubleSide}),parent)
    panel.position.set(x,y,z);panel.rotation.y=rotation;return panel
  }
  // Hinged door, lock cylinder and handle are a single interactive assembly.
  const door=new THREE.Group();door.position.set(1.94,0,4);upper.add(door)
  const leaf=box(1.38,2.37,.085,.69,1.185,0,mats.wood,door,.018)
  leaf.userData.hotspot='door';blockers.push(door);picks.push(door)
  for(const z of [-.052,.052]) {
    const panel=box(1.12,1.7,.018,.69,1.3,z,mats.oak,door,.016)
    panel.userData.hotspot='door'
    const grip=box(.19,.035,.035,1.13,1.05,z*1.8,mats.metal,door,.01);grip.userData.hotspot='door'
    const lock=cylinder(.03,.026,1.13,.92,z*1.6,mats.metal,door);lock.rotation.x=Math.PI/2;lock.userData.hotspot='door'
  }
  for(const x of [1.88,3.38])box(.09,2.45,.2,x,1.225,4,mats.trim)
  box(1.58,.09,.2,2.63,2.45,4,mats.trim)
  // Property furniture belongs to the independent ground-floor office.
  const counter=box(3.5,1.02,1,-1.65,.51,23,mats.green,property,.035)
  blockers.push(counter);picks.push(counter)
  box(3.65,.07,1.1,-1.65,1.055,23,mats.oak,property,.03)
  const serviceSign=sign('PROPERTY OFFICE',1.8,.35,-1.65,.65,22.475,Math.PI,property)
  serviceSign.userData.hotspot='service';picks.push(serviceSign)
  const deskHit=box(3.45,.16,.05,-1.65,1.05,22.44,new THREE.MeshBasicMaterial({visible:false}),property)
  deskHit.userData.hotspot='service';picks.unshift(deskHit)
  sign('物业管理\n住户事务',2,.75,-1.7,2,24.89,Math.PI,property)
  for(let i=0;i<27;i++)box(.045,.86,.025,-3.3+i*.126,.5,22.48,mats.oak,property,.004)
  const agent=createPerson('agent'),clerk=createPerson('clerk')
  agent.group.position.set(3.65,0,14.9);agent.group.rotation.y=Math.atan2(START.x-3.65,START.z-14.9);agent.group.userData.hotspot='agent'
  clerk.group.position.set(-1.65,0,23.75);clerk.group.rotation.y=Math.PI;clerk.group.userData.hotspot='service'
  scene.add(agent.group,clerk.group)
  // Interaction uses stable body volumes, not a per-triangle raycast against
  // tens of thousands of skinned clothing vertices on every pointer update.
  function personHit(person:THREE.Group,id:Hotspot){
    const hit=mesh(new THREE.CapsuleGeometry(.23,1.3,4,8),new THREE.MeshBasicMaterial({visible:false}),person)
    hit.position.y=.88;hit.castShadow=false;hit.receiveShadow=false;hit.userData.hotspot=id;picks.push(hit);return hit
  }
  const agentHit=personHit(agent.group,'agent');personHit(clerk.group,'service')
  const details=createInteriorDetails(upper,property,mats.oak)
  const ready=Promise.all([agent.ready,clerk.ready,details.ready,exterior.ready]).then(()=>{renderer.shadowMap.needsUpdate=true})
  const agentShadow=floor(.9,.7,3.65,14.9,shadowMaterial,scene);agentShadow.position.y=.01
  const clerkShadow=floor(.9,.7,-1.65,23.75,shadowMaterial,scene);clerkShadow.position.y=.01
  // A desk handset is used for the independently obtained owner's callback.
  box(.24,.055,.2,-.45,1.13,22.85,mats.dark,property,.04)
  const handset=box(.27,.05,.06,-.45,1.18,22.85,mats.dark,property,.025)
  let doorTarget=0,doorAngle=0,elapsed=0,firstStory=true
  let storyState:{stage:AgentStage;inside:boolean;talking:'xu'|'desk'|'lin'|'self'|null;paused?:boolean}={stage:'meet',inside:false,talking:null}
  let agentArrived=false,agentPath:Point[]=[],pathClock=1,walked=false
  let shadowTime=1,slowTime=0,economy=false
  let cameraFoot=0,targetFoot=0,posed=false,departed=false
  function updateDoorAnchor(){door.updateMatrixWorld(true);anchors.door.copy(door.localToWorld(new THREE.Vector3(.7,1.2,.08)))}
  function visible(id:Hotspot,range=2.8) {
    if(id==='agent'&&!agent.group.visible)return false
    updateDoorAnchor()
    if(id==='agent')anchors.agent.set(agent.group.position.x,agent.group.position.y+1.68,agent.group.position.z)
    const delta=anchors[id].clone().sub(camera.position),length=delta.length()
    if(length>range)return false
    ray.set(camera.position,delta.normalize());ray.near=.03;ray.far=Math.max(.03,length-.13)
    return ray.intersectObjects(blockers,true).length===0
  }
  return {
    ready,
    pose(position,yaw,pitch){targetFoot=floorHeight(position);if(!posed){cameraFoot=targetFoot;posed=true}camera.position.set(position.x,cameraFoot+1.64,position.z);camera.rotation.set(pitch,yaw,0,'YXZ');camera.updateMatrixWorld()},
    arriveUpstairs(position){
      cameraFoot=targetFoot=floorHeight(position);posed=true
      agent.group.position.set(3.65,UPPER_FLOOR,5.3)
      agent.group.rotation.y=Math.atan2(position.x-3.65,position.z-5.3)
      agentPath=[];pathClock=0;agentArrived=true
      renderer.shadowMap.needsUpdate=true
    },
    door(open){doorTarget=open?Math.PI/2:0},
    story(state){
      if(firstStory&&state.stage==='tour'&&targetFoot===UPPER_FLOOR){agent.group.position.set(3.65,UPPER_FLOOR,5.3);agentArrived=true}
      if(firstStory&&state.stage==='room'){agent.group.position.set(3.65,UPPER_FLOOR,-1.7);agentArrived=true}
      if(state.stage!==storyState.stage){agentPath=[];pathClock=1;agentArrived=false}
      firstStory=false;storyState=state
    },
    target(id){if(id==='agent')return new THREE.Vector3(agent.group.position.x,agent.group.position.y+1.68,agent.group.position.z);return anchors[id].clone()},
    agentVisible(){return agent.group.visible},
    agentDeparted(){return departed},
    agentFootClearance(){return agent.group.userData.footClearance??null},
    nearby(range=2.8){scene.updateMatrixWorld(true);return (Object.keys(anchors) as Hotspot[]).filter(id=>visible(id,range))},
    pick(clientX,clientY){
      scene.updateMatrixWorld(true)
      const bounds=canvas.getBoundingClientRect()
      ray.near=.03;ray.far=2.9
      ray.setFromCamera(new THREE.Vector2((clientX-bounds.left)/bounds.width*2-1,-(clientY-bounds.top)/bounds.height*2+1),camera)
      const hit=ray.intersectObjects(picks.filter(object=>object!==agentHit||agent.group.visible),true)[0]
      if(!hit)return null
      let object:THREE.Object3D|null=hit.object
      while(object){if(object.userData.hotspot)return object.userData.hotspot as Hotspot;object=object.parent}
      return null
    },
    resize(width,height){renderer.setSize(Math.max(1,width),Math.max(1,height),false);camera.aspect=width/height;camera.updateProjectionMatrix()},
    render(dt){
      cameraFoot=THREE.MathUtils.damp(cameraFoot,targetFoot,22,dt);camera.position.y=cameraFoot+1.64;camera.updateMatrixWorld()
      elapsed+=dt;doorAngle+=(doorTarget-doorAngle)*(1-Math.exp(-dt*9));door.rotation.y=doorAngle
      shadowTime+=dt
      if(shadowTime>(economy?.8:.16)){renderer.shadowMap.needsUpdate=true;shadowTime=0}
      slowTime=elapsed>5&&dt>.12?slowTime+dt:Math.max(0,slowTime-dt*.3)
      if(!economy&&slowTime>1.8){
        economy=true;renderer.setPixelRatio(Math.min(devicePixelRatio,1));sun.shadow.mapSize.set(512,512)
        sun.shadow.map?.dispose();sun.shadow.map=null;renderer.shadowMap.needsUpdate=true
      }
      pathClock+=dt;walked=false
      const current:Point={x:agent.group.position.x,z:agent.group.position.z}
      const destination:Point=storyState.stage==='tour'?{x:3.65,z:5.3}:storyState.stage==='room'?{x:3.65,z:-1.7}:storyState.stage==='gone'?EXIT:{x:3.65,z:14.9}
      const mayWalk=storyState.stage!=='meet'&&storyState.talking!=='xu'&&!storyState.paused&&agent.group.visible
        &&(storyState.stage!=='room'||storyState.inside&&doorAngle>1.45)
        &&(!['tour','downstairs'].includes(storyState.stage)||distance(current,{x:camera.position.x,z:camera.position.z})<4
          ||distance({x:camera.position.x,z:camera.position.z},destination)<distance(current,destination))
      if(mayWalk&&distance(current,destination)>.12){
        if(pathClock>.65){agentPath=findPath(current,destination,storyState.inside,.33);pathClock=0}
        while(agentPath.length&&distance(current,agentPath[0]!)<.08)agentPath.shift()
        const next=agentPath[0]
        if(next){
          const length=distance(current,next),amount=Math.min(length,dt*1.65)
          const pos=movePlayer(current,(next.x-current.x)/length*amount,(next.z-current.z)/length*amount,storyState.inside,.33)
          walked=distance(current,pos)>.0001;agent.group.position.set(pos.x,floorHeight(pos),pos.z)
          if(walked)agent.group.rotation.y=Math.atan2(next.x-current.x,next.z-current.z)
        }
      }
      agentArrived=distance({x:agent.group.position.x,z:agent.group.position.z},destination)<.2
      if(storyState.stage==='gone'&&agentArrived){
        departed=true
        const delta=agent.group.position.clone().add(new THREE.Vector3(0,1.3,0)).sub(camera.position)
        ray.set(camera.position,delta.clone().normalize());ray.near=.03;ray.far=delta.length()-.15
        // Leave through the real gate; disappear only once hidden by the exit wall.
        if(ray.intersectObjects(blockers,true).length){agent.group.visible=false;agentShadow.visible=false}
      }
      if(!walked&&agent.group.visible){
        const target=Math.atan2(camera.position.x-agent.group.position.x,camera.position.z-agent.group.position.z)
        agent.group.rotation.y+=Math.atan2(Math.sin(target-agent.group.rotation.y),Math.cos(target-agent.group.rotation.y))*Math.min(1,dt*3)
      }
      agentShadow.position.set(agent.group.position.x,agent.group.position.y+.012,agent.group.position.z)
      const onStairs=agent.group.position.x>STAIRS.left&&agent.group.position.x<STAIRS.right&&agent.group.position.z>STAIRS.top-.3&&agent.group.position.z<STAIRS.bottom+.3
      agent.animate(elapsed,storyState.talking==='xu',camera.position,walked,onStairs?(x,z)=>floorHeight({x,z}):undefined)
      clerk.animate(elapsed,storyState.talking==='desk',camera.position)
      handset.rotation.z=storyState.talking==='lin'?.05:0
      renderer.render(scene,camera)
    },
    dispose(){
      agent.dispose();clerk.dispose();details.dispose();exterior.dispose()
      const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>(),textures=new Set<THREE.Texture>()
      const skeletons=new Set<THREE.Skeleton>()
      scene.traverse(object=>{if(object instanceof THREE.Mesh){geometries.add(object.geometry);for(const mat of Array.isArray(object.material)?object.material:[object.material])materials.add(mat);if(object instanceof THREE.SkinnedMesh)skeletons.add(object.skeleton)}})
      for(const mat of materials)for(const value of Object.values(mat))if(value instanceof THREE.Texture)textures.add(value)
      geometries.forEach(g=>g.dispose());textures.forEach(t=>t.dispose());materials.forEach(m=>m.dispose());skeletons.forEach(s=>s.dispose())
      surfaceTextures.forEach(t=>t.dispose());environmentTarget.dispose();renderer.dispose();renderer.forceContextLoss()
    },
  }
}
