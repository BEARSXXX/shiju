import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import config from '../config/scene3d.json'

export type StageState = { speaker: string; received: boolean; showHandset: boolean; packed: boolean; paused: boolean; phoneOpen: boolean; exploring: boolean; canLeave:boolean }
export type StageMode = 'room' | 'courtyard'
export type StageReport = { holder: 'seller' | 'friend' | 'moving'; handset: boolean; frames: number; sellerX: number; friendX: number; friendVisible:boolean; yaw:number; pitch:number; cameraX:number; cameraY:number; cameraZ:number; lookLocked:boolean; dragOnly:boolean; playerX:number; playerZ:number; moving:boolean; nearDesk:boolean; nearDoor:boolean; nearFriend:boolean }
type Person = { root:T.Group; head:T.Group; left:T.Group; right:T.Group; leftHand:T.Group; rightHand:T.Group; legs:T.Group[] }

// All geometry and textures are generated here. Neither scene loads external assets.
export function createStage(canvas:HTMLCanvasElement, mode:StageMode, initial:StageState, report:(s:StageReport)=>void, failed:()=>void, pickPhone:()=>void,leaveRoom:()=>void,talk:()=>void) {
  const renderer = new T.WebGLRenderer({canvas, antialias:true, alpha:false, powerPreference:'low-power'})
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, config.maxPixelRatio))
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFSoftShadowMap
  renderer.outputColorSpace=T.SRGBColorSpace
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.2
  const scene = new T.Scene()
  scene.background=new T.Color(mode==='room' ? '#d0d4c5' : '#ccd6c4')
  const camera = new T.PerspectiveCamera(config.firstPerson.fieldOfView,1,.1,50)
  const settings=config[mode]
  let state={...initial}, disposed=false, frame=0, raf=0, last=0, elapsed=0, handover=-1
  let holder:StageReport['holder']=initial.received?'friend':'seller'
  const keys=new Set<string>()
  let yaw=0, pitch=config.firstPerson.roomPitch, moving=false, dragOnly=false
  let downX=0, startYaw=0, downY=0, startPitch=0, dragging=false
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const resources=new Set<T.BufferGeometry | T.Material | T.Texture>()
  const mats=new Map<string,T.MeshStandardMaterial>()
  const mat=(color:string, roughness=.8)=>{
    if(!mats.has(color)){const m=new T.MeshStandardMaterial({color,roughness});mats.set(color,m);resources.add(m)}
    return mats.get(color)!
  }
  function mesh(g:T.BufferGeometry,m:T.Material,parent:T.Object3D,x=0,y=0,z=0) {
    resources.add(g);resources.add(m)
    const o=new T.Mesh(g,m);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o
  }
  function box(p:T.Object3D,c:string,w:number,h:number,d:number,x=0,y=0,z=0,r=0){return mesh(r?new RoundedBoxGeometry(w,h,d,2,r):new T.BoxGeometry(w,h,d),mat(c),p,x,y,z)}
  function ball(p:T.Object3D,c:string,x:number,y:number,z:number,sx:number,sy=sx,sz=sx){const o=mesh(new T.SphereGeometry(1,16,12),mat(c),p,x,y,z);o.scale.set(sx,sy,sz);return o}
  function cylinder(p:T.Object3D,c:string,rt:number,rb:number,h:number,x:number,y:number,z:number,n=16){return mesh(new T.CylinderGeometry(rt,rb,h,n),mat(c),p,x,y,z)}
  function line(p:T.Object3D,c:string,points:number[][],radius=.015){const curve=new T.CatmullRomCurve3(points.map(v=>new T.Vector3(...v as [number,number,number])));return mesh(new T.TubeGeometry(curve,24,radius,6,false),mat(c),p)}
  function label(p:T.Object3D,text:string,w:number,h:number,x:number,y:number,z:number,bg='#354d45',fg='#f8efd9'){
    const el=document.createElement('canvas');el.width=512;el.height=128
    const ctx=el.getContext('2d')!;ctx.fillStyle=bg;ctx.fillRect(0,0,512,128);ctx.fillStyle=fg;ctx.font='bold 54px "Microsoft YaHei",sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,256,66)
    const texture=new T.CanvasTexture(el);texture.colorSpace=T.SRGBColorSpace;resources.add(texture)
    const material=new T.MeshStandardMaterial({map:texture,roughness:.9});return mesh(new T.PlaneGeometry(w,h),material,p,x,y,z)
  }
  function plant(x:number,y:number,z:number,size=1){
    const g=new T.Group();g.position.set(x,y,z);g.scale.setScalar(size);scene.add(g)
    cylinder(g,'#b48b63',.22,.15,.35,0,.175,0);cylinder(g,'#574839',.20,.20,.015,0,.35,0)
    for(let i=0;i<7;i++){const a=i*2.4;const leaf=ball(g,i%2?'#668365':'#476d57',Math.cos(a)*.13,.54+(i%3)*.09,Math.sin(a)*.13,.09,.26,.06);leaf.rotation.z=Math.cos(a)*.5;leaf.rotation.x=Math.sin(a)*.5}
  }
  function phone(parent:T.Object3D){
    const g=new T.Group();parent.add(g)
    box(g,'#354c4a',.15,.29,.023,0,0,0,.012)
    box(g,'#153036',.137,.27,.005,0,0,.014,.009)
    box(g,'#689e8f',.122,.17,.002,0,-.027,.018,.007)
    box(g,'#bdd2bb',.112,.045,.002,0,.06,.018,.004)
    for(let i=0;i<3;i++)ball(g,['#56ad7c','#d6b16b','#6697b6'][i],-.037+i*.038,-.095,.02,.013,.013,.003)
    box(g,'#122227',.044,.009,.003,0,.122,.019,.003)
    return g
  }
  function parcel(parent:T.Object3D){
    const g=new T.Group();parent.add(g)
    const c='#c7a26c',dark='#ae8756'
    box(g,c,.44,.38,.025,0,-.32,.115);box(g,c,.44,.38,.025,0,-.32,-.115)
    box(g,dark,.025,.38,.23,-.21,-.32,0);box(g,dark,.025,.38,.23,.21,-.32,0);box(g,dark,.44,.02,.23,0,-.50,0)
    for(const z of [-.10,.10])line(g,'#735b3f',[[-.12,-.15,z],[-.12,.02,z],[0,.055,z],[.12,.02,z],[.12,-.15,z]],.012)
    const contents=box(g,'#e7e6db',.29,.26,.095,0,-.25,0,.008);contents.name='phone-box'
    const handset=phone(g);handset.position.set(0,-.21,.064);handset.rotation.x=-.12;handset.name='sale-handset'
    return {root:g,handset}
  }
  function person(x:number,z:number,rotation:number,seller:boolean):Person{
    const root=new T.Group();root.position.set(x,0,z);root.rotation.y=rotation;scene.add(root)
    const shirt=seller?'#b97352':'#b5a07a',pants=seller?'#384944':'#45514c',skin='#d4a17c'
    const legs:T.Group[]=[]
    for(const side of [-1,1]){
      const pivot=new T.Group();root.add(pivot);pivot.position.set(side*.135,.80,0);legs.push(pivot)
      const leg=cylinder(pivot,pants,.115,.085,.72,0,-.37,0,10);leg.rotation.z=-side*.035
      box(pivot,'#343a36',.21,.13,.35,side*.015,-.72,.065,.045)
    }
    const torso=cylinder(root,shirt,.245,.26,.61,0,1.09,0,10);torso.scale.z=.64
    ball(root,shirt,0,1.35,0,.30,.12,.16)
    if(!seller){box(root,'#52635a',.16,.59,.018,0,1.12,.162);for(const side of [-1,1]){const collar=box(root,'#d3c3a3',.085,.16,.025,side*.10,1.34,.17);collar.rotation.z=side*.42;box(root,'#9b8764',.10,.018,.015,side*.17,1.06,.165)}}
    else {box(root,'#995e44',.43,.032,.02,0,.82,.145);cylinder(root,'#c68762',.095,.105,.08,0,1.42,0)}
    cylinder(root,skin,.085,.09,.13,0,1.47,0)
    const head=new T.Group();root.add(head);head.position.y=1.68
    ball(head,skin,0,0,.012,.185,.22,.165)
    ball(head,skin,-.183,0,.015,.036,.057,.033);ball(head,skin,.183,0,.015,.036,.057,.033)
    ball(head,'#303933',0,.12,-.025,.19,.135,.16)
    for(let i=0;i<5;i++){const hair=ball(head,'#303933',-.125+i*.056,.12+(i%2)*.018,.11,.067,.067,.045);hair.rotation.z=-.3}
    for(const s of [-1,1]){
      ball(head,'#f5e8d3',s*.066,.015,.155,.034,.021,.009)
      ball(head,'#343b33',s*.063,.014,.164,.012,.014,.006)
      const brow=box(head,'#4d4536',.058,.011,.012,s*.064,.055,.161,.004);brow.rotation.z=s*.08
    }
    ball(head,'#c68e67',0,-.033,.174,.027,.043,.035)
    line(head,'#875c48',[[-.042,-.108,.144],[0,-.115,.156],[.042,-.108,.144]],.006)
    function arm(side:number){
      const g=new T.Group();g.position.set(side*.275,1.34,0);root.add(g)
      const sleeve=mesh(new T.CapsuleGeometry(.085,.39,4,8),mat(shirt),g,side*.025,-.25,0);sleeve.rotation.z=side*.09
      const hand=new T.Group();hand.position.set(side*.05,-.51,.015);g.add(hand)
      ball(hand,skin,0,-.045,0,.060,.092,.045)
      return {g,hand}
    }
    const l=arm(-1),r=arm(1)
    return {root,head,left:l.g,right:r.g,leftHand:l.hand,rightHand:r.hand,legs}
  }

  scene.add(new T.HemisphereLight('#fff4d7','#7e9588',2.6))
  const sun=new T.DirectionalLight('#ffdfa9',3.1);sun.position.set(-3.5,7,5);sun.castShadow=true
  sun.shadow.mapSize.set(config.shadowMapSize,config.shadowMapSize)
  Object.assign(sun.shadow.camera,{left:-5,right:5,top:5,bottom:-5,near:.5,far:18})
  sun.shadow.normalBias=.025;scene.add(sun)
  const fill=new T.DirectionalLight('#d6e7f1',.7);fill.position.set(4,3,-2);scene.add(fill)
  let seller:Person|undefined,friend:Person|undefined,bag:ReturnType<typeof parcel>|undefined,heldPhone:T.Group|undefined
  let player:Person|undefined
  let emptyBag:T.Group|undefined
  let deskPhone:T.Group|undefined,roomBag:ReturnType<typeof parcel>|undefined,loosePhone:T.Group|undefined,looseBox:T.Mesh|undefined,cable:T.Group|undefined
  const floor=box(scene,mode==='room'?'#b69e7d':'#b6b59d',12,.12,10,0,-.075,0)
  floor.castShadow=false
  if(mode==='courtyard'){
    // Apartment entrance, with depth, door recess and a paved approach.
    box(scene,'#d2c3a0',9,5,.4,0,2.5,-2.15)
    box(scene,'#6f8276',2.85,2.9,.25,0,1.45,-1.85)
    for(const x of [-.68,.68]){
      box(scene,'#304c45',1.32,2.72,.10,x,1.39,-1.66)
      box(scene,'#7e9b92',1.19,2.54,.05,x,1.39,-1.59)
      const reflection=box(scene,'#99b0a4',.12,2.55,.012,x-.32,1.39,-1.55);reflection.rotation.z=-.26
      box(scene,'#3f554c',.035,.36,.05,x<0?-.12:.12,1.32,-1.51)
    }
    box(scene,'#daceb2',3.5,.18,.72,0,2.99,-1.6);box(scene,'#8b896f',3.6,.08,.77,0,2.87,-1.58)
    box(scene,'#d6c9a7',3.4,.12,1.15,0,.02,-1.15)
    label(scene,'2 单元',.76,.19,0,2.70,-1.51)
    box(scene,'#52655a',.14,.29,.06,1.67,1.5,-1.86,.01);box(scene,'#a9c0a9',.08,.08,.012,1.67,1.55,-1.82)
    for(const x of [-3.2,3.2]) for(const y of [1.25,2.75,4.25]){
      box(scene,'#e7d7b5',1.08,.96,.10,x,y,-1.89)
      box(scene,'#8ba099',.92,.79,.03,x,y,-1.82);box(scene,'#d7cbaa',.04,.83,.04,x,y,-1.79)
    }
    for(let row=0;row<15;row++) for(let col=0;col<15;col++){
      const x=-4.4+col*.62+(row%2)*.31,y=.16+row*.30
      if(Math.abs(x)<1.85&&y<3.13 || Math.abs(Math.abs(x)-3.2)<.63&&[1.25,2.75,4.25].some(v=>Math.abs(y-v)<.55))continue
      box(scene,'#c4b894',.53,.009,.008,x,y,-1.944)
    }
    for(let i=0;i<6;i++)box(scene,'#9a9f8b',.016,.004,6,-4+i*1.5,.001,1.8)
    for(let i=0;i<6;i++)box(scene,'#9a9f8b',10,.004,.014,0,.003,-.2+i*.85)
    plant(2.45,0,-.8,1.35)
    for(const x of [-4,4]){
      cylinder(scene,'#81755b',.12,.17,3.5,x,1.75,-.8)
      for(let i=0;i<5;i++)ball(scene,i%2?'#78906d':'#8f9f7d',x+Math.cos(i*2)*.55,3.0+(i%3)*.25,-.8+Math.sin(i*2)*.45,.9,.65,.8)
    }
    const bike=new T.Group();bike.position.set(-2.8,.04,-.65);bike.rotation.y=.25;scene.add(bike)
    for(const x of [-.48,.48]){const wheel=mesh(new T.TorusGeometry(.34,.026,6,32),mat('#3d5148'),bike,x,.36,0);wheel.castShadow=true;for(let i=0;i<8;i++){const a=i*Math.PI/4;line(bike,'#849084',[[x,.36,0],[x+Math.sin(a)*.31,.36+Math.cos(a)*.31,0]],.006)}}
    line(bike,'#57766b',[[-.48,.36,0],[-.19,.8,0],[.11,.36,0],[-.48,.36,0]],.021)
    line(bike,'#57766b',[[-.19,.8,0],[.30,.8,0],[.11,.36,0]],.021);line(bike,'#57766b',[[.48,.36,0],[.28,.96,0],[.42,1.02,0]],.02)
    box(bike,'#3d453a',.22,.045,.12,-.19,.85,0,.01)
    box(scene,'#aeb59e',12,.08,8,0,-.10,6)
    box(scene,'#8c9d80',9,.75,.40,0,.32,5.4)
    box(scene,'#c7c7b1',12,6,.5,0,3.0,9)
    for(const x of [-4.5,-2.25,0,2.25,4.5])for(const y of [1.2,2.8,4.4]){
      box(scene,'#e5dec7',.98,.98,.05,x,y,8.72)
      box(scene,'#829b91',.8,.8,.03,x,y,8.68)
    }
    for(const x of [-4.5,4.5])for(const z of [1.0,2.8,4.3])ball(scene,'#829876',x,.4,z,.55,.48,.65)
    seller=person(-1.02,.24,.36,true);friend=person(1.02,.02,-.4,false)
    player=seller
    bag=parcel(initial.received?friend.rightHand:seller.leftHand)
    heldPhone=phone(seller.rightHand);heldPhone.position.set(0,-.03,.045)
  }else{
    // A cutaway room keeps the desktop and the route to the door visible.
    box(scene,'#e2dec9',7,3.6,.16,0,1.8,-2.35)
    box(scene,'#9aa995',.16,3.6,6.5,-3.5,1.8,.8)
    box(scene,'#d2d3be',.16,3.6,6.5,3.5,1.8,.8)
    box(scene,'#ddd7bf',7,3.6,.16,0,1.8,4.05)
    box(scene,'#e9e5d6',7,.10,6.5,0,3.65,.8)
    cylinder(scene,'#f0e7ce',.26,.30,.08,0,3.5,.5)
    const ceilingLight=new T.PointLight('#fff2d4',15,8,2);ceilingLight.position.set(0,3.2,.5);scene.add(ceilingLight)
    box(scene,'#708675',.85,.42,1.65,2.75,.30,1.75,.07)
    box(scene,'#647b69',.16,.80,1.72,3.08,.55,1.75,.06)
    for(const z of [1.25,2.25])box(scene,'#9ca78a',.65,.13,.72,2.65,.58,z,.055)
    box(scene,'#8a785e',.95,.30,.35,-2.45,.16,3.5)
    box(scene,'#b7a180',1.25,.84,.06,.2,2.25,3.93)
    box(scene,'#95aa96',1.08,.68,.015,.2,2.25,3.89)
    ball(scene,'#decba0',.40,2.38,3.87,.17,.17,.01)
    box(scene,'#7a8875',7,.12,.07,0,.06,-2.22)
    for(let i=0;i<20;i++)box(scene,'#a79173',.008,.004,10,-5+i*.5,-.009,0)
    box(scene,'#d8c8a5',3.7,.018,2.6,0,.004,.4,.02)
    for(let i=0;i<6;i++)box(scene,'#b9b7a0',3.5,.004,.014,0,.016,-.65+i*.42)
    // Window and folded curtains.
    box(scene,'#ebe7d7',2.2,1.85,.10,-1.8,2.05,-2.23)
    box(scene,'#9dbeb7',1.99,1.65,.04,-1.8,2.05,-2.15)
    box(scene,'#d3dfc6',1.99,.42,.02,-1.8,1.45,-2.12)
    box(scene,'#f5efda',.055,1.68,.06,-1.8,2.05,-2.07);box(scene,'#f5efda',2,.05,.06,-1.8,2.05,-2.07)
    for(const x of [-3.03,-.58])for(let i=0;i<4;i++)cylinder(scene,'#c0c3ac',.067,.085,2.1,x+i*.065,1.96,-2.04)
    box(scene,'#8b9e82',.025,.01,.5,-.7,.023,1.3)
    // Table and chair.
    box(scene,'#b48c60',2.6,.10,1.28,0,.86,-.25,.035)
    for(const x of [-1.12,1.12])for(const z of [-.73,.22])box(scene,'#5e6857',.08,.80,.08,x,.4,z)
    box(scene,'#557565',.62,.10,.58,.25,.48,1.03,.04);box(scene,'#557565',.62,.53,.09,.25,.80,1.28,.045)
    for(const x of [-.01,.51])for(const z of [.79,1.25])box(scene,'#47594b',.045,.45,.045,x,.225,z)
    box(scene,'#536154',1.15,.008,.62,.44,.917,-.20,.015)
    looseBox=box(scene,'#e8e4d8',.27,.07,.48,-.6,.95,-.24,.009)
    loosePhone=phone(scene);loosePhone.rotation.x=-Math.PI/2;loosePhone.rotation.z=.15;loosePhone.position.set(-.59,1.0,-.22)
    deskPhone=phone(scene);deskPhone.rotation.x=-Math.PI/2;deskPhone.rotation.z=-.15;deskPhone.scale.setScalar(1.5);deskPhone.position.set(.47,.94,.02)
    roomBag=parcel(scene);roomBag.root.position.set(-1.00,1.43,-.65);roomBag.root.rotation.y=-.20
    cable=new T.Group();scene.add(cable)
    line(cable,'#e8e5d6',[[-.12,.94,-.36],[-.24,.94,-.51],[-.1,.94,-.62],[.03,.94,-.51],[-.12,.94,-.36],[-.28,.94,-.32]],.012)
    box(cable,'#efecdf',.06,.025,.05,-.29,.94,-.32,.004)
    // Lamp, notebook, mug, shelves and doorway.
    cylinder(scene,'#344e47',.13,.15,.03,1.02,.935,-.65);line(scene,'#344e47',[[1.02,.95,-.65],[1.02,1.48,-.65],[.88,1.61,-.65]],.019)
    const shade=cylinder(scene,'#ccad78',.08,.17,.16,.85,1.56,-.65);shade.rotation.z=-.3
    box(scene,'#d5c3a1',.32,.02,.39,-.1,.93,.06,.007);for(let i=0;i<4;i++)box(scene,'#b8aa8d',.22,.002,.006,-.1,.944,-.05+i*.05)
    cylinder(scene,'#eee6d5',.075,.06,.15,.93,1.0,-.08);cylinder(scene,'#59493a',.064,.064,.005,.93,1.078,-.08)
    const handle=mesh(new T.TorusGeometry(.053,.013,6,12),mat('#eee6d5'),scene,1.013,1.02,-.08);handle.rotation.y=Math.PI/2
    box(scene,'#a08a69',1.15,2.0,.38,2.58,1.0,-2.03)
    for(const y of [.45,1.05,1.65]){box(scene,'#d4c19e',1.08,.045,.42,2.58,y,-1.98);for(let i=0;i<5;i++){const book=box(scene,['#667f6b','#b9896a','#d8c9a7','#617785','#b1b493'][i],.09,.29+i%2*.07,.24,2.17+i*.16,y+.17,-1.94);book.rotation.z=(i%3-1)*.06}}
    plant(2.55,2.02,-2.03,.7);plant(-2.7,0,-.65,1.6)
    box(scene,'#8d775e',.99,2.43,.08,.7,1.22,-2.21);box(scene,'#c2ad8c',.84,2.28,.07,.7,1.21,-2.15)
    ball(scene,'#807457',1.01,1.15,-2.08,.035)
    const clock=cylinder(scene,'#677b6c',.24,.24,.04,1.65,2.85,-2.18);clock.rotation.x=Math.PI/2
    const face=cylinder(scene,'#eee6d3',.21,.21,.045,1.65,2.85,-2.145);face.rotation.x=Math.PI/2
    line(scene,'#53665b',[[1.65,2.98,-2.11],[1.65,2.85,-2.11],[1.77,2.8,-2.11]],.009)
    const empty=parcel(scene);emptyBag=empty.root;emptyBag.position.set(-1.0,1.43,-.65);emptyBag.rotation.y=-.2
    empty.handset.visible=false;empty.root.getObjectByName('phone-box')!.visible=false
    player=person(-.55,2.25,Math.PI,true)
    roomBag!.root.parent!.remove(roomBag!.root);player.leftHand.add(roomBag!.root);roomBag!.root.position.set(0,0,0)

  }

  function attachBag(to:'seller'|'friend'){
    if(!bag || !seller || !friend)return
    ;(to==='friend'?friend.rightHand:seller.leftHand).add(bag.root)
    bag.root.position.set(0,0,0);bag.root.rotation.set(0,0,0);holder=to
  }
  function pose(dt:number){
    if(mode==='room'){
      if(deskPhone)deskPhone.visible=!state.phoneOpen
      if(emptyBag)emptyBag.visible=!state.packed
      if(roomBag){roomBag.root.visible=state.packed}
      if(loosePhone)loosePhone.visible=!state.packed
      if(looseBox)looseBox.visible=!state.packed
      if(cable)cable.visible=!state.packed
      walkPose()
      return
    }
    if(!seller || !friend || !bag || !heldPhone)return
    const lerp=(a:number,b:number)=>T.MathUtils.damp(a,b,9,Math.min(dt,.1))
    const transferring=handover>=0
    if(!state.exploring){
      seller.root.position.x=-1.02
      friend.root.position.x=lerp(friend.root.position.x,transferring?.65:state.received?.85:1.02)
    }
    friend.root.rotation.y=Math.atan2(seller.root.position.x-friend.root.position.x,seller.root.position.z-friend.root.position.z)
    for(const [p,isSeller] of [[seller,true],[friend,false]] as const){
      const talking=state.speaker===(isSeller?'self':'light')
      p.root.position.y=reduced.matches?0:Math.sin(elapsed*1.6+(isSeller?0:1))*.007
      p.head.rotation.x=reduced.matches?0:talking?Math.sin(elapsed*3)*.026:0
      p.head.rotation.y=lerp(p.head.rotation.y,isSeller?.12:-.12)
    }
    seller.right.rotation.x=lerp(seller.right.rotation.x,state.showHandset&&!state.received?-1.0:state.speaker==='self'?-.2:0)
    seller.right.rotation.z=lerp(seller.right.rotation.z,state.showHandset&&!state.received?.35:0)
    seller.left.rotation.z=lerp(seller.left.rotation.z,transferring?.8:0)
    friend.right.rotation.z=lerp(friend.right.rotation.z,transferring?-.6:0)
    friend.right.rotation.x=lerp(friend.right.rotation.x,transferring?-.25:0)
    heldPhone.visible=state.showHandset&&!state.received
    bag.handset.visible=!heldPhone.visible
    if(transferring){
      handover+=dt/config.handoverSeconds
      const t=Math.min(handover,1),e=t*t*(3-2*t)
      scene.updateMatrixWorld(true)
      const from=seller.leftHand.getWorldPosition(new T.Vector3()),to=friend.rightHand.getWorldPosition(new T.Vector3())
      bag.root.position.copy(from.lerp(to,e));bag.root.position.y+=Math.sin(t*Math.PI)*.23
      bag.root.rotation.y=T.MathUtils.lerp(.36,-.4,e)
      if(t>=1){handover=-1;attachBag('friend')}
    }
    walkPose()
  }
  function walkPose(){
    if(!player)return
    const stride=moving?Math.sin(elapsed*9)*.48:0
    player.legs.forEach((leg,i)=>leg.rotation.x=(i%2?1:-1)*stride)
    if(state.exploring){
      player.right.rotation.x=-stride*.7;player.left.rotation.x=stride*.7
      player.root.position.y=moving?Math.abs(Math.sin(elapsed*9))*.018:0
      if(heldPhone)heldPhone.visible=false
      if(bag)bag.handset.visible=true
    }
  }
  const obstacles=mode==='room'
    ? [[-1.48,1.48,-1.05,.61],[-.22,.73,.55,1.62],[1.85,3.25,-2.4,-1.55],[-3.1,-2.25,-1.1,-.25],[2.12,3.35,.72,2.82],[-3.05,-1.85,3.1,3.7]]
    : [[.62,1.42,-.38,.42],[-3.55,-2.0,-1.1,-.15],[2.05,2.85,-1.2,-.4]]
  function canStand(x:number,z:number){
    const [left,right,back,front]=settings.walkBounds
    if(x<left||x>right||z<back||z>front)return false
    return !obstacles.some(([a,b,c,d])=>x>a&&x<b&&z>c&&z<d)
  }
  function move(dt:number){
    if(!player || !state.exploring || state.phoneOpen || state.paused){moving=false;return}
    let x=Number(keys.has('d')||keys.has('arrowright'))-Number(keys.has('a')||keys.has('arrowleft'))
    let z=Number(keys.has('s')||keys.has('arrowdown'))-Number(keys.has('w')||keys.has('arrowup'))
    moving=Boolean(x||z)
    if(moving){
      const len=Math.hypot(x,z);x/=len;z/=len
      const dx=(x*Math.cos(yaw)+z*Math.sin(yaw))*config.walkSpeed*dt,dz=(-x*Math.sin(yaw)+z*Math.cos(yaw))*config.walkSpeed*dt
      const pos=player.root.position
      if(canStand(pos.x+dx,pos.z))pos.x+=dx
      if(canStand(pos.x,pos.z+dz))pos.z+=dz
      player.root.rotation.y=yaw+Math.PI
    }
  }
  function view(){
    if(!player)return
    // The lens sits at the player's eye position; never orbit behind the avatar.
    player.head.visible=false
    player.root.rotation.y=yaw+Math.PI
    camera.position.set(player.root.position.x,config.firstPerson.eyeHeight,player.root.position.z)
    camera.rotation.set(pitch,yaw,0,'YXZ')
    camera.updateProjectionMatrix()
  }
  function centerLook(){
    if(mode==='courtyard'&&player&&friend){
      const delta=friend.root.position.clone().sub(player.root.position)
      yaw=Math.atan2(-delta.x,-delta.z);pitch=config.firstPerson.courtyardPitch
    }else{yaw=0;pitch=config.firstPerson.roomPitch}
    view()
  }
  function releaseLook(){
    keys.clear();dragging=false
    if(document.pointerLockElement===canvas)document.exitPointerLock()
  }
  function interact(action:()=>void){releaseLook();action()}
  function setDirection(key:string,pressed:boolean){if(pressed)keys.add(key);else keys.delete(key)}
  function keyDown(event:KeyboardEvent){
    if(state.phoneOpen||state.paused||document.activeElement?.matches('input,textarea,select'))return
    const key=event.key.toLowerCase()
    if(key.startsWith('arrow')&&document.activeElement?.tagName==='BUTTON')return
    if(state.exploring&&['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'].includes(key)){event.preventDefault();keys.add(key)}
    if(key==='r'){centerLook();return}
    if(key==='escape'){releaseLook();return}
    if(key==='e'&&player){
      if(mode==='room'&&state.canLeave&&Math.hypot(player.root.position.x-.7,player.root.position.z+1.8)<1.0)interact(leaveRoom)
      else if(mode==='room'&&Math.hypot(player.root.position.x-.47,player.root.position.z-.8)<1.9)interact(pickPhone)
      else if(mode==='courtyard'&&friend&&player.root.position.distanceTo(friend.root.position)<2&&state.exploring)interact(talk)
    }
  }
  function keyUp(event:KeyboardEvent){keys.delete(event.key.toLowerCase())}
  function clearKeys(){keys.clear();dragging=false}
  function projectFriend(){
    if(!friend)return {x:50,visible:false}
    const point=friend.root.getWorldPosition(new T.Vector3()).add(new T.Vector3(0,1.1,0)).project(camera)
    return {x:(point.x+1)*50,visible:point.z>-1&&point.z<1&&Math.abs(point.x)<1&&Math.abs(point.y)<1}
  }
  function draw(){
    scene.updateMatrixWorld(true)
    renderer.render(scene,camera);frame++
    const friendScreen=projectFriend()
    report({holder,handset:Boolean(heldPhone?.visible),frames:frame,sellerX:31.5,friendX:friendScreen.x,friendVisible:friendScreen.visible,yaw,pitch,cameraX:camera.position.x,cameraY:camera.position.y,cameraZ:camera.position.z,lookLocked:document.pointerLockElement===canvas,dragOnly,playerX:player?.root.position.x??0,playerZ:player?.root.position.z??0,moving,nearDesk:!!player&&Math.hypot(player.root.position.x-.47,player.root.position.z-.8)<1.9,nearDoor:!!player&&Math.hypot(player.root.position.x-.7,player.root.position.z+1.8)<1.0,nearFriend:!!player&&!!friend&&player.root.position.distanceTo(friend.root.position)<2.0})
  }
  function resize(){
    if(disposed)return
    const {width,height}=canvas.getBoundingClientRect();if(!width||!height)return
    camera.aspect=width/height;camera.fov=config.firstPerson.fieldOfView
    camera.updateProjectionMatrix();renderer.setSize(width,height,false)
    pose(0);view();draw()
  }
  function tick(now:number){
    if(disposed)return
    raf=requestAnimationFrame(tick)
    if(document.hidden||state.paused){last=now;return}
    const dt=(now-last)/1000;if(dt<1/config.framesPerSecond)return
    last=now;elapsed+=Math.min(dt,.1)
    try {move(Math.min(dt,.1));pose(Math.min(dt,.1));view();draw()}catch {failed();dispose()}
  }
  function update(next:StageState){
    if(disposed)return
    if(next.received&&!state.received&&bag){
      if(reduced.matches)attachBag('friend')
      else{scene.attach(bag.root);holder='moving';handover=0}
    }else if(!next.received&&state.received){handover=-1;attachBag('seller')}
    const changed=state.exploring!==next.exploring
    state={...next}
    if(changed&&!state.exploring&&mode==='courtyard'&&seller){
      seller.root.position.set(-1.02,0,.24);centerLook()
      seller.legs.forEach(l=>l.rotation.x=0);seller.left.rotation.x=0;seller.right.rotation.x=0;moving=false
    }
    if(state.phoneOpen||state.paused||changed)releaseLook()
    pose(reduced.matches?1:0);resize()
  }
  const resizeObserver=new ResizeObserver(resize);resizeObserver.observe(canvas)
  function lost(event:Event){event.preventDefault();failed();dispose()}
  function canLook(){return !disposed&&!state.phoneOpen&&!state.paused}
  function look(dx:number,dy:number,sensitivity:number){
    yaw-=dx*sensitivity
    pitch=T.MathUtils.clamp(pitch-dy*sensitivity,-config.firstPerson.maxPitch,config.firstPerson.maxPitch)
    view();draw()
  }
  function lockChanged(){
    if(disposed)return
    if(document.pointerLockElement===canvas&&(state.phoneOpen||state.paused||document.hidden)){releaseLook();return}
    clearKeys();draw()
  }
  function lockError(){if(disposed)return;dragOnly=true;draw()}
  function mouseLook(e:MouseEvent){
    if(document.pointerLockElement===canvas&&canLook())look(e.movementX,e.movementY,config.firstPerson.mouseSensitivity)
  }
  function pointerDown(e:PointerEvent){
    if(!canLook()||e.button!==0)return
    canvas.focus({preventScroll:true})
    downX=e.clientX;downY=e.clientY;startYaw=yaw;startPitch=pitch;dragging=true
    // Mouse input is unbounded after a user click; touch/unsupported browsers drag.
    if(e.pointerType==='mouse'&&canvas.requestPointerLock&&!dragOnly){
      if(document.pointerLockElement===canvas)return
      try {const pending=canvas.requestPointerLock();pending?.catch(lockError)}catch{lockError()}
    }else if(e.pointerType==='mouse')dragOnly=true
    if(document.pointerLockElement!==canvas)canvas.setPointerCapture(e.pointerId)
  }
  function pointerMove(e:PointerEvent){
    if(!dragging||!canLook()||document.pointerLockElement===canvas)return
    yaw=startYaw+(downX-e.clientX)*config.firstPerson.dragSensitivity
    pitch=T.MathUtils.clamp(startPitch+(downY-e.clientY)*config.firstPerson.dragSensitivity,-config.firstPerson.maxPitch,config.firstPerson.maxPitch)
    view();draw()
  }
  function pointerUp(e:PointerEvent){
    if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId)
    const wasDragging=dragging;dragging=false
    if(!wasDragging||document.pointerLockElement===canvas||!canLook())return
    if(mode==='room'&&Math.hypot(e.clientX-downX,e.clientY-downY)<8&&deskPhone){
      const rect=canvas.getBoundingClientRect(),ray=new T.Raycaster()
      ray.setFromCamera(new T.Vector2((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1),camera)
      if(ray.intersectObject(deskPhone,true).length)interact(pickPhone)
    }
  }
  function visibilityChanged(){if(document.hidden)releaseLook()}
  function dispose(){
    if(disposed)return;releaseLook();disposed=true;cancelAnimationFrame(raf);resizeObserver.disconnect()
    canvas.removeEventListener('webglcontextlost',lost);canvas.removeEventListener('pointerdown',pointerDown);canvas.removeEventListener('pointermove',pointerMove);canvas.removeEventListener('pointerup',pointerUp);canvas.removeEventListener('pointercancel',pointerUp)
    for(const resource of resources)resource.dispose()
    window.removeEventListener('keydown',keyDown);window.removeEventListener('keyup',keyUp);window.removeEventListener('blur',releaseLook)
    document.removeEventListener('mousemove',mouseLook);document.removeEventListener('pointerlockchange',lockChanged);document.removeEventListener('pointerlockerror',lockError);document.removeEventListener('visibilitychange',visibilityChanged)
    renderer.dispose();renderer.forceContextLoss();scene.clear()
  }
  canvas.addEventListener('webglcontextlost',lost);canvas.addEventListener('pointerdown',pointerDown);canvas.addEventListener('pointermove',pointerMove);canvas.addEventListener('pointerup',pointerUp);canvas.addEventListener('pointercancel',pointerUp)
  window.addEventListener('keydown',keyDown);window.addEventListener('keyup',keyUp);window.addEventListener('blur',releaseLook)
  document.addEventListener('mousemove',mouseLook);document.addEventListener('pointerlockchange',lockChanged);document.addEventListener('pointerlockerror',lockError);document.addEventListener('visibilitychange',visibilityChanged)
  centerLook();pose(1);resize();raf=requestAnimationFrame(tick)
  return {update,dispose,setDirection,centerLook}
}
