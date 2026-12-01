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
import {START,type Point} from './navigation'

export type Hotspot = 'door' | 'contract' | 'notice' | 'service' | 'agent'
export const HOTSPOT_LABELS:Record<Hotspot,string> = {
  door:'公寓门锁',contract:'桌上的租赁合同',notice:'楼栋服务公示',service:'楼栋服务台',agent:'许明',
}
export interface RentalWorld {
  ready:Promise<void>
  pose(position:Point,yaw:number,pitch:number):void
  door(open:boolean):void
  story(state:{inside:boolean;talking:'xu'|'desk'|'lin'|'self'|null;monday:boolean;handover:boolean}):void
  target(id:Hotspot):THREE.Vector3
  agentReady():boolean
  nearby():Hotspot[]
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
  scene.fog=new THREE.Fog('#dbe4df',19,40)
  const camera=new THREE.PerspectiveCamera(66,1,.06,65)
  const environment=new RoomEnvironment(),pmrem=new THREE.PMREMGenerator(renderer)
  const environmentTarget=pmrem.fromScene(environment,.04)
  scene.environment=environmentTarget.texture;scene.environmentIntensity=.42
  environment.dispose();pmrem.dispose()
  camera.rotation.order='YXZ'
  const ray=new THREE.Raycaster(), blockers:THREE.Object3D[]=[], picks:THREE.Object3D[]=[]
  const anchors:Record<Hotspot,THREE.Vector3>={
    door:new THREE.Vector3(),contract:new THREE.Vector3(1.5,.84,-.83),
    notice:new THREE.Vector3(4.3,1.5,6.4),service:new THREE.Vector3(-1.65,1.72,8.35),agent:new THREE.Vector3(3.65,1.7,4.9),
  }
  const palette={wall:'#ece9df',trim:'#e2dbce',wood:'#967252',oak:'#c1a080',green:'#687e70',dark:'#344c46',fabric:'#c0c2aa'}
  const material=(color:string,roughness=.8)=>new THREE.MeshStandardMaterial({color,roughness})
  const mats={wall:material(palette.wall),trim:material(palette.trim),wood:material(palette.wood),
    oak:material(palette.oak),green:material(palette.green),dark:material(palette.dark),
    fabric:material(palette.fabric),cream:material('#e1d6c3'),white:material('#f5f0e5'),metal:new THREE.MeshStandardMaterial({color:'#938e84',roughness:.28,metalness:.8})}
  function mesh(geometry:THREE.BufferGeometry,mat:THREE.Material,parent:THREE.Object3D=scene) {
    const object=new THREE.Mesh(geometry,mat)
    object.castShadow=true;object.receiveShadow=true;parent.add(object)
    return object
  }
  function box(w:number,h:number,d:number,x:number,y:number,z:number,mat:THREE.Material,parent:THREE.Object3D=scene,rounded=0) {
    const object=mesh(rounded?new RoundedBoxGeometry(w,h,d,2,Math.min(rounded,w/3,h/3,d/3)):new THREE.BoxGeometry(w,h,d),mat,parent)
    object.position.set(x,y,z);return object
  }
  function cylinder(radius:number,height:number,x:number,y:number,z:number,mat:THREE.Material,parent:THREE.Object3D=scene) {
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
  function floor(w:number,d:number,x:number,z:number,mat:THREE.Material) {
    const object=mesh(new THREE.PlaneGeometry(w,d),mat)
    object.rotation.x=-Math.PI/2;object.position.set(x,0,z);object.castShadow=false
    return object
  }
  floor(9,8,0,0,floorMat)
  floor(9,5,0,6.5,material('#c9ccbf'))
  for(let x=-4.5;x<=4.5;x+=1.5)box(.012,.003,5,x,.002,6.5,material('#aeb5ab'))
  for(let z=4;z<=9;z+=1.25)box(9,.003,.012,0,.002,z,material('#aeb5ab'))
  const wall=(w:number,h:number,d:number,x:number,y:number,z:number,mat:THREE.Material=mats.wall)=>{
    const object=box(w,h,d,x,y,z,mat);blockers.push(object);picks.push(object);return object
  }
  wall(.16,3.1,13,-4.5,1.55,2.5)
  wall(.16,3.1,13,4.5,1.55,2.5)
  wall(9,3.1,.16,0,1.55,9)
  wall(6.4,3.1,.2,-1.3,1.55,4)
  wall(1.15,3.1,.2,3.925,1.55,4)
  wall(1.45,.66,.2,2.625,2.77,4)
  wall(2.55,3.1,.16,-3.225,1.55,-4)
  wall(1.55,3.1,.16,3.725,1.55,-4)
  wall(4.9,.8,.16,.45,.4,-4)
  wall(4.9,.38,.16,.45,2.91,-4)
  // Ceiling, skirting and window reveal give the small room a coherent scale.
  box(9,.1,13,0,3.15,2.5,mats.white)
  for(const x of [-4.39,4.39])box(.055,.105,12.85,x,.052,2.5,mats.trim)
  box(6.2,.105,.07,-1.3,.052,3.87,mats.trim)
  box(9,.105,.07,0,.052,8.87,mats.trim)
  for(const x of [-2.0,2.9])box(.07,2,.16,x,1.75,-3.98,mats.dark)
  for(const y of [.8,2.7])box(4.98,.07,.16,.45,y,-3.98,mats.dark)
  box(.05,1.85,.08,.45,1.75,-3.96,mats.dark)
  const glass=new THREE.MeshStandardMaterial({color:'#d4e5df',transparent:true,opacity:.17,roughness:.15,side:THREE.DoubleSide})
  const windowGlass=box(4.8,1.82,.012,.45,1.75,-4,glass);windowGlass.castShadow=false
  box(5.25,.09,.42,.45,.76,-3.82,mats.white)
  // A neighbouring residential courtyard, with windows, sills and balconies.
  for(let building=0;building<4;building++) {
    const x=-9+building*5.5,z=-14-(building%2)*3,h=13+random()*3
    box(4.8,h,3.8,x,h/2-7,z,material(building%2?'#b9b4a8':'#c9c3b3'))
    const windows=new THREE.InstancedMesh(new THREE.BoxGeometry(.72,1.05,.07),material('#6e8585',.32),24)
    const sills=new THREE.InstancedMesh(new THREE.BoxGeometry(.84,.07,.21),material('#c9c7bb'),24)
    const matrix=new THREE.Matrix4();let n=0
    for(let row=0;row<6;row++)for(let col=0;col<4;col++){
      const wx=x-1.7+col*1.12,wy=-5.6+row*2.1
      windows.setMatrixAt(n,matrix.makeTranslation(wx,wy,z+1.94));sills.setMatrixAt(n,matrix.makeTranslation(wx,wy-.54,z+2));n++
    }
    scene.add(windows,sills)
    for(const y of [-3.2,1,5.2])box(4.86,.07,.22,x,y,z+1.96,material('#ddd9ca'))
  }
  // A calm daylight direction; local lamps supplement the public service area.
  scene.add(new THREE.HemisphereLight('#dce9f2','#655647',.78))
  scene.add(new THREE.AmbientLight('#fff5e4',.09))
  const sun=new THREE.DirectionalLight('#fff0d8',2.6)
  sun.position.set(-3,4,-9);sun.target.position.set(0,0,2);scene.add(sun,sun.target)
  sun.castShadow=true;sun.shadow.mapSize.set(1024,1024)
  Object.assign(sun.shadow.camera,{left:-10,right:10,top:12,bottom:-10,near:.5,far:30})
  sun.shadow.bias=-.00035;sun.shadow.normalBias=.025
  const lobbyLight=new THREE.PointLight('#fff0d7',24,11,2)
  lobbyLight.position.set(-1,2.65,6.6);scene.add(lobbyLight)
  const windowFill=new THREE.DirectionalLight('#dceafa',.65);windowFill.position.set(1,2,-3);windowFill.target.position.set(0,1,2);scene.add(windowFill,windowFill.target)
  const roomLight=new THREE.PointLight('#fff0da',10,8,2);roomLight.position.set(0,2.85,1.5);scene.add(roomLight)
  for(const z of [1.5,6.7]) {
    cylinder(.36,.055,0,3.04,z,mats.dark)
    cylinder(.3,.025,0,3.0,z,new THREE.MeshStandardMaterial({color:'#fff2d9',emissive:'#fff1d1',emissiveIntensity:1.3}))
  }
  // Soft contact occlusion keeps furniture grounded without a costly full-screen pass.
  const shadowMap=texture(ctx=>{
    ctx.clearRect(0,0,512,512);const gradient=ctx.createRadialGradient(256,256,40,256,256,250)
    gradient.addColorStop(0,'rgba(24,23,18,.43)');gradient.addColorStop(.5,'rgba(24,23,18,.22)');gradient.addColorStop(1,'rgba(24,23,18,0)');ctx.fillStyle=gradient;ctx.fillRect(0,0,512,512)
  })
  const shadowMaterial=new THREE.MeshBasicMaterial({map:shadowMap,transparent:true,depthWrite:false,toneMapped:false})
  for(const [x,z,w,d] of [[-2.7,-2.28,3.2,2.9],[-2.6,1.7,3.5,1.8],[1.45,-.85,2.4,1.7],[-1.65,7.6,4.4,1.8],[.6,-3.5,3.5,1.3],[2.65,-3.5,1.1,1.1],[4.15,2.7,.8,1.3],[4.15,1.68,.7,.8],[-1.09,-2.86,.8,.8]]){
    const contact=floor(w!,d!,x!,z!,shadowMaterial);contact.position.y=.006
  }
  // Bed and living furniture are original procedural models; no CDN assets.
  box(2.6,.38,2.3,-2.7,.24,-2.28,mats.wood,scene,.06)
  box(2.48,.22,2.18,-2.7,.52,-2.28,mats.white,scene,.09)
  box(2.5,1,.12,-2.7,.8,-3.44,mats.fabric,scene,.06)
  // A draped duvet with a turned edge instead of a rigid rectangular slab.
  const blanketGeometry=new THREE.PlaneGeometry(2.5,1.7,40,28),blanketPoints=blanketGeometry.getAttribute('position')
  for(let i=0;i<blanketPoints.count;i++){
    const x=blanketPoints.getX(i),z=blanketPoints.getY(i)
    const edge=Math.max(0,(Math.abs(x)-1.08)/.17)
    blanketPoints.setXYZ(i,x,.71-edge*.26+Math.sin(x*24+z*4)*.009+Math.cos(z*10+x*3)*.008,z)
  }
  blanketGeometry.computeVertexNormals();const blanket=mesh(blanketGeometry,duvet);blanket.position.set(-2.7,0,-1.92);blanket.material.side=THREE.DoubleSide
  for(const x of [-3.3,-2.1])box(1.05,.17,.55,x,.72,-3.0,linen,scene,.08)
  for(const x of [-3.9,-1.5])for(const z of [1.35,2.1])cylinder(.035,.22,x,.11,z,mats.dark)
  box(2.9,.3,1.08,-2.6,.33,1.7,mats.fabric,scene,.08)
  box(2.85,.75,.24,-2.6,.8,2.12,mats.fabric,scene,.08)
  for(const x of [-4,-1.2])box(.22,.63,1.12,x,.63,1.7,mats.fabric,scene,.07)
  for(const x of [-3.3,-1.95])box(1.23,.18,.8,x,.57,1.61,linen,scene,.07)
  const pillow=box(.5,.5,.15,-3.45,.92,1.92,mats.green,scene,.08);pillow.rotation.z=.15
  const pillow2=box(.52,.5,.16,-1.75,.9,1.93,material('#af8c6e'),scene,.08);pillow2.rotation.z=-.13
  const rugMap=texture(ctx=>{
    ctx.fillStyle='#c7c1ae';ctx.fillRect(0,0,512,512)
    for(let i=0;i<512;i+=4){ctx.fillStyle=i%8?'rgba(255,255,255,.08)':'rgba(60,55,40,.06)';ctx.fillRect(i,0,1,512);ctx.fillRect(0,i,512,1)}
    ctx.strokeStyle='#a29e88';ctx.lineWidth=6;ctx.strokeRect(17,17,478,478)
  })
  const rug=floor(3.5,2.5,-2.25,.4,new THREE.MeshStandardMaterial({map:rugMap,roughness:1}));rug.position.y=.007
  box(1.4,.1,.95,-2.02,.47,.2,mats.oak,scene,.08)
  for(const x of [-2.48,-1.55])for(const z of [-.08,.48])cylinder(.04,.43,x,.22,z,mats.dark)
  cylinder(.1,.14,-2.1,.59,.14,mats.white)
  const handle=mesh(new THREE.TorusGeometry(.065,.014,8,18),mats.white);handle.position.set(-1.99,.6,.14)
  for(let i=0;i<3;i++)box(.4,.025,.29,-1.75,.54+i*.026,.23,i%2?mats.green:mats.cream)
  // Contract table and its paper are physical picking targets.
  const table=box(1.8,.08,1.1,1.45,.77,-.85,mats.oak,scene,.04);blockers.push(table);picks.push(table)
  for(const x of [.72,2.18])for(const z of [-1.2,-.5])box(.07,.75,.07,x,.375,z,mats.dark)
  const paperMap=texture(ctx=>{
    ctx.fillStyle='#faf6e8';ctx.fillRect(0,0,512,512)
    ctx.fillStyle='#31443e';ctx.font='bold 32px "Microsoft YaHei",sans-serif';ctx.textAlign='center'
    ctx.fillText('房屋租赁合同',256,78)
    ctx.font='22px "Microsoft YaHei",sans-serif';ctx.textAlign='left'
    for(const [i,line] of ['栖禾公寓 · 603室','租期：三个月','月租：1800元','押金：1800元'].entries())ctx.fillText(line,60,150+i*52)
    ctx.strokeStyle='#b6b3a4';ctx.beginPath();ctx.moveTo(60,405);ctx.lineTo(450,405);ctx.stroke()
  })
  const contractPaper=mesh(new THREE.PlaneGeometry(.62,.82),new THREE.MeshStandardMaterial({map:paperMap,roughness:1,side:THREE.DoubleSide}))
  contractPaper.rotation.x=-Math.PI/2;contractPaper.position.set(1.45,.816,-.84)
  contractPaper.userData.hotspot='contract';picks.push(contractPaper)
  box(.38,.015,.52,.93,.817,-.9,mats.green,scene,.01)
  const pen=cylinder(.009,.29,1.95,.823,-.65,mats.metal);pen.rotation.z=Math.PI/2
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
  box(1.5,.32,.2,-3.15,2.55,-3.77,mats.white,scene,.05)
  for(let i=0;i<7;i++)box(1.29,.012,.018,-3.15,2.43+i*.012,-3.65,mats.trim)
  box(1.04,1.55,.5,-4.08,.775,-.25,mats.oak,scene,.025)
  for(const y of [.06,.52,1.01,1.52])box(1.02,.04,.51,-4.08,y,-.25,mats.wood)
  for(let i=0;i<7;i++)box(.045,.23+random()*.12,.23,-4.45+i*.09,.7,-.22,i%3?mats.green:mats.cream)
  const art=texture(ctx=>{
    ctx.fillStyle='#e9e5da';ctx.fillRect(0,0,512,512)
    ctx.fillStyle='#bb9c6a';ctx.beginPath();ctx.arc(330,175,70,0,Math.PI*2);ctx.fill()
    for(let i=0;i<5;i++){ctx.fillStyle=['#aeb9aa','#8c9e90','#6e877a','#486c60','#2c544a'][i]!;ctx.beginPath();ctx.moveTo(0,512);ctx.lineTo(0,230+i*45);for(let x=0;x<=512;x+=16)ctx.lineTo(x,230+i*45+Math.sin(x*.009+i)*50);ctx.lineTo(512,512);ctx.fill()}
  })
  box(.07,1.16,1.7,-4.38,1.97,1.58,mats.wood)
  const artwork=mesh(new THREE.PlaneGeometry(1.52,1),new THREE.MeshStandardMaterial({map:art,roughness:1}));artwork.position.set(-4.335,1.97,1.58);artwork.rotation.y=Math.PI/2
  function sign(text:string,width:number,height:number,x:number,y:number,z:number,rotation=0):THREE.Mesh {
    const board=document.createElement('canvas');board.width=1024;board.height=Math.round(1024*height/width)
    const ctx=board.getContext('2d')!,lines=text.split('\n'),font=Math.min(board.height/(lines.length+1.4),130)
    ctx.fillStyle='#eff0e6';ctx.fillRect(0,0,board.width,board.height)
    ctx.fillStyle='#35524a';ctx.textAlign='center';ctx.textBaseline='middle'
    ctx.font=`500 ${font}px "Microsoft YaHei",sans-serif`
    lines.forEach((line,i)=>ctx.fillText(line,512,board.height/2+(i-(lines.length-1)/2)*font*1.35,930))
    const map=new THREE.CanvasTexture(board);map.colorSpace=THREE.SRGBColorSpace
    const panel=mesh(new THREE.PlaneGeometry(width,height),new THREE.MeshStandardMaterial({map,roughness:1,side:THREE.DoubleSide}))
    panel.position.set(x,y,z);panel.rotation.y=rotation;return panel
  }
  // Hinged door, lock cylinder and handle are a single interactive assembly.
  const door=new THREE.Group();door.position.set(1.94,0,4);scene.add(door)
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
  sign('603',.32,.16,3.76,1.7,4.12)
  sign('栖禾公寓',1.4,.38,.4,2.2,4.12)
  // Service counter and public notice board are reached by walking through the door.
  const counter=box(3.5,1.02,1.0,-1.65,.51,7.6,mats.green,scene,.035)
  blockers.push(counter);picks.push(counter)
  box(3.65,.07,1.1,-1.65,1.055,7.6,mats.oak,scene,.03)
  const serviceSign=sign('楼栋服务台',1.8,.35,-1.65,.65,7.075,Math.PI)
  serviceSign.userData.hotspot='service';picks.push(serviceSign)
  const deskHit=box(3.45,.16,.05,-1.65,1.05,7.04,new THREE.MeshBasicMaterial({visible:false}))
  deskHit.userData.hotspot='service';picks.unshift(deskHit)
  sign('楼栋事务\n入住交接',2.0,.75,-1.7,2.0,8.89,Math.PI)
  for(let i=0;i<27;i++)box(.045,.86,.025,-3.3+i*.126,.5,7.08,mats.oak,scene,.004)
  box(.07,1.55,1.25,4.35,1.5,6.4,mats.oak)
  const notice=sign('楼栋服务公示\n入住与交接\n服务台受理',1.1,1.3,4.3,1.5,6.4,-Math.PI/2)
  notice.userData.hotspot='notice';picks.push(notice)
  const agent=createPerson('agent'),clerk=createPerson('clerk')
  agent.group.position.set(3.65,0,4.9);agent.group.rotation.y=Math.atan2(START.x-3.65,START.z-4.9);agent.group.userData.hotspot='agent'
  clerk.group.position.set(-1.65,0,8.35);clerk.group.rotation.y=Math.PI;clerk.group.userData.hotspot='service'
  scene.add(agent.group,clerk.group)
  // Interaction uses stable body volumes, not a per-triangle raycast against
  // tens of thousands of skinned clothing vertices on every pointer update.
  function personHit(person:THREE.Group,id:Hotspot){
    const hit=mesh(new THREE.CapsuleGeometry(.23,1.3,4,8),new THREE.MeshBasicMaterial({visible:false}),person)
    hit.position.y=.88;hit.castShadow=false;hit.receiveShadow=false;hit.userData.hotspot=id;picks.push(hit);return hit
  }
  const agentHit=personHit(agent.group,'agent');personHit(clerk.group,'service')
  const details=createInteriorDetails(scene,mats.oak)
  const ready=Promise.all([agent.ready,clerk.ready,details.ready]).then(()=>{renderer.shadowMap.needsUpdate=true})
  const agentShadow=floor(.9,.7,3.65,4.9,shadowMaterial);agentShadow.position.y=.01
  const clerkShadow=floor(.9,.7,-1.65,8.35,shadowMaterial);clerkShadow.position.y=.01
  // A desk handset is used for the independently obtained owner's callback.
  box(.24,.055,.2,-.45,1.13,7.45,mats.dark,scene,.04)
  const handset=box(.27,.05,.06,-.45,1.18,7.45,mats.dark,scene,.025)
  let doorTarget=0,doorAngle=0,elapsed=0,firstStory=true,storyState:{inside:boolean;talking:'xu'|'desk'|'lin'|'self'|null;monday:boolean;handover:boolean}={inside:false,talking:null,monday:false,handover:false}
  let agentArrived=false,agentStep=0
  let shadowTime=1,slowTime=0,economy=false
  const agentRoute=[new THREE.Vector3(2.95,0,4.75),new THREE.Vector3(2.95,0,2),new THREE.Vector3(3.65,0,.85),new THREE.Vector3(3.65,0,-1.15)]
  function updateDoorAnchor(){door.updateMatrixWorld(true);anchors.door.copy(door.localToWorld(new THREE.Vector3(.7,1.2,.08)))}
  function visible(id:Hotspot) {
    if(id==='agent'&&!agent.group.visible)return false
    updateDoorAnchor()
    if(id==='agent')anchors.agent.set(agent.group.position.x,1.68,agent.group.position.z)
    const delta=anchors[id].clone().sub(camera.position),length=delta.length()
    if(length>2.8)return false
    ray.set(camera.position,delta.normalize());ray.near=.03;ray.far=Math.max(.03,length-.13)
    return ray.intersectObjects(blockers,true).length===0
  }
  return {
    ready,
    pose(position,yaw,pitch){camera.position.set(position.x,1.64,position.z);camera.rotation.set(pitch,yaw,0,'YXZ');camera.updateMatrixWorld()},
    door(open){doorTarget=open?Math.PI/2:0},
    story(state){
      if(firstStory&&state.inside&&state.handover){agent.group.position.copy(agentRoute.at(-1)!);agentArrived=true;agentStep=agentRoute.length}
      firstStory=false;storyState=state;agent.group.visible=!state.monday;agentShadow.visible=!state.monday
    },
    target(id){if(id==='agent')return new THREE.Vector3(agent.group.position.x,1.68,agent.group.position.z);return anchors[id].clone()},
    agentReady(){return agentArrived},
    nearby(){scene.updateMatrixWorld(true);return (Object.keys(anchors) as Hotspot[]).filter(visible)},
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
      elapsed+=dt;doorAngle+=(doorTarget-doorAngle)*(1-Math.exp(-dt*9));door.rotation.y=doorAngle
      shadowTime+=dt
      if(shadowTime>(economy?.8:.16)){renderer.shadowMap.needsUpdate=true;shadowTime=0}
      slowTime=elapsed>5&&dt>.12?slowTime+dt:Math.max(0,slowTime-dt*.3)
      if(!economy&&slowTime>1.8){
        economy=true;renderer.setPixelRatio(Math.min(devicePixelRatio,1));sun.shadow.mapSize.set(512,512)
        sun.shadow.map?.dispose();sun.shadow.map=null;renderer.shadowMap.needsUpdate=true
      }
      if(storyState.inside&&!agentArrived&&doorAngle>1.45&&!storyState.talking){
        const destination=agentRoute[agentStep]!
        const delta=destination.clone().sub(agent.group.position)
        const remaining=delta.length()
        if(remaining<.045){agent.group.position.copy(destination);agentStep++;agentArrived=agentStep>=agentRoute.length;if(agentArrived)agent.group.rotation.y=Math.atan2(camera.position.x-agent.group.position.x,camera.position.z-agent.group.position.z)}
        else{agent.group.rotation.y=Math.atan2(delta.x,delta.z);agent.group.position.addScaledVector(delta.normalize(),Math.min(dt*3,remaining))}
      }
      if(agentArrived||!storyState.inside||storyState.talking==='xu')agent.group.rotation.y+=Math.atan2(Math.sin(Math.atan2(camera.position.x-agent.group.position.x,camera.position.z-agent.group.position.z)-agent.group.rotation.y),Math.cos(Math.atan2(camera.position.x-agent.group.position.x,camera.position.z-agent.group.position.z)-agent.group.rotation.y))*Math.min(1,dt*3)
      agentShadow.position.x=agent.group.position.x;agentShadow.position.z=agent.group.position.z
      agent.animate(elapsed,storyState.talking==='xu',camera.position,storyState.inside&&!agentArrived&&!storyState.talking);clerk.animate(elapsed,storyState.talking==='desk',camera.position)
      handset.rotation.z=storyState.talking==='lin'?.05:0
      if(storyState.monday){sun.intensity=1.2;scene.environmentIntensity=.3;lobbyLight.intensity=28}else{sun.intensity=2.6;scene.environmentIntensity=.42;lobbyLight.intensity=24}
      renderer.render(scene,camera)
    },
    dispose(){
      agent.dispose();clerk.dispose();details.dispose()
      const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>(),textures=new Set<THREE.Texture>()
      const skeletons=new Set<THREE.Skeleton>()
      scene.traverse(object=>{if(object instanceof THREE.Mesh){geometries.add(object.geometry);for(const mat of Array.isArray(object.material)?object.material:[object.material])materials.add(mat);if(object instanceof THREE.SkinnedMesh)skeletons.add(object.skeleton)}})
      for(const mat of materials)for(const value of Object.values(mat))if(value instanceof THREE.Texture)textures.add(value)
      geometries.forEach(g=>g.dispose());textures.forEach(t=>t.dispose());materials.forEach(m=>m.dispose());skeletons.forEach(s=>s.dispose())
      surfaceTextures.forEach(t=>t.dispose());environmentTarget.dispose();renderer.dispose();renderer.forceContextLoss()
    },
  }
}
