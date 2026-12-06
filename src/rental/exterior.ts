import * as THREE from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {UPPER_FLOOR,STAIRS,stairTreads} from './navigation'
import {outdoorMaterials,courtyardSky} from './outdoorMaterials'

/** Authored neighbourhood detail; stairs, rails and exit share navigation dimensions. */
export function createExterior(scene:THREE.Scene,blockers:THREE.Object3D[],picks:THREE.Object3D[],anisotropy=4){
  const group=new THREE.Group();group.name='一楼院区、楼梯与周边建筑';scene.add(group)
  const surfaces=outdoorMaterials(anisotropy),sky=courtyardSky();scene.background=sky
  scene.fog=new THREE.Fog('#cad9dc',42,100)
  let seed=7381
  const random=()=>{seed=seed*16807%2147483647;return seed/2147483647}
  const mat=(color:string,roughness=.8,metalness=0)=>new THREE.MeshStandardMaterial({color,roughness,metalness})
  const concrete=surfaces.concrete,brick=surfaces.brick,paving=surfaces.paving
  const stone=mat('#959d93'),cream=mat('#d5d7c9'),metal=mat('#3b514b',.38,.6),wood=mat('#8a7557'),dark=mat('#283633'),soil=mat('#605c46')
  const render=mat('#d4d2c3'),roof=mat('#63716d',.55,.35),glass=mat('#5f7e80',.18,.35)
  function box(w:number,h:number,d:number,x:number,y:number,z:number,m:THREE.Material,solid=false,parent:THREE.Object3D=group){
    const geometry=new THREE.BoxGeometry(w,h,d),tile=m.userData.tile as number|undefined
    if(tile){
      const uv=geometry.getAttribute('uv'),position=geometry.getAttribute('position'),normal=geometry.getAttribute('normal')
      // Physical world UVs keep brick courses continuous across wall segments.
      for(let i=0;i<uv.count;i++){
        const px=position.getX(i)+x,py=position.getY(i)+y,pz=position.getZ(i)+z
        uv.setXY(i,(Math.abs(normal.getX(i))>.5?pz:px)/tile,(Math.abs(normal.getY(i))>.5?pz:py)/tile)
      }
    }
    const mesh=new THREE.Mesh(geometry,m);mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh)
    if(solid){blockers.push(mesh);picks.push(mesh)}return mesh
  }
  function cylinder(r:number,h:number,x:number,y:number,z:number,m:THREE.Material,parent:THREE.Object3D=group,top=r){
    const mesh=new THREE.Mesh(new THREE.CylinderGeometry(top,r,h,14),m);mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh
  }
  function tube(a:THREE.Vector3,b:THREE.Vector3,r:number,m:THREE.Material,parent:THREE.Object3D=group){
    const delta=b.clone().sub(a),mesh=new THREE.Mesh(new THREE.CylinderGeometry(r,r,delta.length(),10),m)
    mesh.position.copy(a.clone().add(b).multiplyScalar(.5));mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize());mesh.castShadow=true;parent.add(mesh);return mesh
  }
  const rail=(x1:number,y1:number,z1:number,x2:number,y2:number,z2:number)=>tube(new THREE.Vector3(x1,y1,z1),new THREE.Vector3(x2,y2,z2),.026,metal)
  function canvasMap(draw:(ctx:CanvasRenderingContext2D)=>void,w=512,h=512){
    const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;draw(canvas.getContext('2d')!)
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;return texture
  }
  function panel(text:string,w:number,h:number,x:number,y:number,z:number,rotation=Math.PI){
    const map=canvasMap(ctx=>{
      ctx.fillStyle='#e4e5dc';ctx.fillRect(0,0,1024,Math.round(1024*h/w));ctx.fillStyle='#344f45';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font=`500 ${Math.round(1024*h/w)*.27}px Microsoft YaHei,sans-serif`
      text.split('\n').forEach((line,i,lines)=>ctx.fillText(line,512,Math.round(1024*h/w)/2+(i-(lines.length-1)/2)*Math.round(1024*h/w)*.35,970))
    },1024,Math.round(1024*h/w))
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshStandardMaterial({map,side:THREE.DoubleSide,roughness:.8}));mesh.position.set(x,y,z);mesh.rotation.y=rotation;group.add(mesh);return mesh
  }

  // Continuous paving, planted borders and an east-side pedestrian gate.
  box(56,.18,57,1,-.17,10,mat('#88927c'))
  box(14.4,.08,12.65,1.6,-.04,13.675,paving)
  box(6.65,.08,1.95,11.7,-.04,15.4,paving)
  box(2.35,.08,4.2,14,-.04,13.9,paving)
  for(const x of [-5.75,8.85]){
    box(.16,.14,12.7,x,.02,13.65,concrete)
    box(.8,.04,12.7,x+(x<0?-.5:.5),-.01,13.65,soil)
  }
  for(let z=7.5;z<20;z+=2.2){box(.7,.02,.012,-5.75,.101,z,dark);box(.7,.02,.012,8.85,.101,z,dark)}
  box(.3,2.45,6.95,10.3,1.225,10.825,brick,true)
  box(.3,2.45,3.5,10.3,1.225,18.25,brick,true)
  box(.43,.1,6.95,10.3,2.5,10.825,stone);box(.43,.1,3.5,10.3,2.5,18.25,stone)
  for(const z of [14.3,16.5])box(.45,2.7,.42,10.3,1.35,z,render)
  box(.55,.12,2.6,10.3,2.71,15.4,roof)
  // An open slatted gate leaf stays outside the clear pedestrian opening.
  for(let i=0;i<11;i++)box(.03,1.9,.045,10.55+i*.09,1.0,16.47,metal)
  for(const y of [.16,1.84])box(1,.05,.045,11.0,y,16.47,metal)
  box(.11,.36,.15,10.06,1.65,16.55,metal)
  panel('RESIDENTS',.25,.06,10.14,1.72,16.45,Math.PI/2)

  // Real recesses behind the lower-storey windows, with frames and curtains.
  box(9,UPPER_FLOOR,10.5,0,UPPER_FLOOR/2-.05,1.25,brick,true)
  box(9,1.04,.25,0,.52,6.94,brick)
  box(9,.71,.25,0,3.025,6.94,brick)
  const lowerWindows=[-3.12,-.92,1.28,3.48]
  for(const x of [-4.4,-2.02,.18,2.38,4.4])box(x===-4.4||x===4.4?.22:.68,1.65,.25,x,1.865,6.94,brick)
  const interior=mat('#333b38'),curtain=mat('#b9b6a2'),curtainShadow=mat('#8a8d7f')
  const pane=new THREE.MeshStandardMaterial({color:'#c5d5d1',metalness:.2,roughness:.12,transparent:true,opacity:.28})
  for(const [index,x] of lowerWindows.entries()){
    box(1.54,1.65,.11,x,1.865,6.91,metal)
    box(1.42,1.53,.06,x,1.865,6.95,interior)
    for(const dx of [-.43,-.32,-.21,.22,.33,.44])box(.085,1.45,.06,x+dx,1.86,7.015,index%2?curtain:curtainShadow)
    const window=box(1.42,1.53,.012,x,1.865,7.07,pane);window.castShadow=false
    box(.045,1.6,.055,x,1.865,7.095,metal);box(1.49,.04,.055,x,1.55,7.095,metal)
    box(1.66,.07,.3,x,1.015,7.09,cream);box(1.66,.07,.16,x,2.73,7.02,cream)
  }
  panel('QI HE RESIDENCES\n栖禾公寓',1.78,.48,.18,3.0,7.095,0)
  box(9.4,.2,.46,0,3.28,6.9,concrete)
  box(9.55,.18,11.5,0,6.65,1.5,roof)
  for(const x of [-4.75,4.75])box(.12,.2,11.5,x,6.76,1.5,roof)
  for(const z of [-4.2,7.2])box(9.6,.2,.12,0,6.76,z,roof)
  cylinder(.055,6.4,4.58,3.2,3.6,metal)
  tube(new THREE.Vector3(4.58,.25,3.6),new THREE.Vector3(4.82,.1,3.8),.055,metal)
  for(const y of [.7,2.2,3.8,5.4])box(.15,.035,.17,4.53,y,3.6,metal)
  // Shared tread data replaces the old invisible ramp. Every support surface agrees.
  for(const step of stairTreads()){
    const depth=step.front-step.back,center=(step.front+step.back)/2
    box(STAIRS.right-STAIRS.left,step.height,depth,(STAIRS.left+STAIRS.right)/2,step.height/2,center,concrete)
    box(STAIRS.right-STAIRS.left-.07,.008,.032,6.525,step.height+.004,step.front-.04,dark)
  }
  box(STAIRS.right-4.25,.18,1.85,(4.25+STAIRS.right)/2,UPPER_FLOOR-.09,5.575,concrete)
  for(const x of [5.62,7.42])box(.17,UPPER_FLOOR,.2,x,UPPER_FLOOR/2,5.5,concrete)
  for(const x of [STAIRS.left,STAIRS.right]){
    for(const h of [.5,1.02])rail(x,h,STAIRS.bottom,x,UPPER_FLOOR+h,STAIRS.top)
    for(let i=0;i<=10;i++){const z=STAIRS.bottom-(STAIRS.bottom-STAIRS.top)*i/10,y=UPPER_FLOOR*i/10;rail(x,y,z,x,y+1.02,z)}
  }
  for(const y of [UPPER_FLOOR+.5,UPPER_FLOOR+1.02]){
    rail(-4.48,y,6.98,STAIRS.left,y,6.98)
    rail(4.4,y,4.65,STAIRS.right,y,4.65)
    rail(STAIRS.right,y,4.65,STAIRS.right,y,STAIRS.top)
    rail(4.4,y,STAIRS.top,STAIRS.left,y,STAIRS.top)
  }
  for(let x=-4.48;x<STAIRS.left;x+=.52)rail(x,UPPER_FLOOR,6.98,x,UPPER_FLOOR+1.02,6.98)
  for(let x=4.4;x<STAIRS.right;x+=.5)rail(x,UPPER_FLOOR,4.65,x,UPPER_FLOOR+1.02,4.65)
  // Independent property office: weathered brick base, clear entrance and glazed front.
  box(9,.12,5.2,0,-.055,22.5,concrete)
  box(.18,3.05,5.2,-4.5,1.525,22.5,render,true);box(.18,3.05,5.2,4.5,1.525,22.5,render,true)
  box(9,3.05,.18,0,1.525,25,render,true)
  for(const x of [-2.65,2.65]){
    box(3.7,.8,.18,x,.4,20,brick,true);box(3.7,.55,.18,x,2.775,20,render,true)
    for(const frameX of [x-1.8,x,x+1.8])box(.055,1.7,.12,frameX,1.65,20,metal)
    const window=box(3.55,1.62,.018,x,1.65,20,pane);window.castShadow=false
    box(3.8,.06,.25,x,.8,19.97,concrete)
  }
  for(const x of [-.76,.76])box(.07,2.5,.15,x,1.25,20,metal)
  box(1.6,.08,.15,0,2.5,20,metal)
  box(.045,2.35,1.35,-.86,1.175,20.68,pane)
  box(.045,.55,.035,-.92,1.15,20.38,metal)
  box(9.5,.17,5.7,0,3.12,22.4,roof)
  box(9.6,.12,.15,0,3.25,19.58,roof)
  cylinder(.045,3.15,-4.58,1.575,24.7,metal)
  panel('物业办公室\nPROPERTY OFFICE',2.8,.61,0,2.86,19.87)
  panel('203',.27,.15,3.76,UPPER_FLOOR+1.7,4.12,0)
  box(1.25,.014,.65,0,.012,20.4,mat('#817c66'))
  const light=new THREE.PointLight('#fff0dc',27,9,2);light.position.set(0,2.7,22);scene.add(light)
  for(const x of [-4.15,4.15]){
    box(.13,.35,.11,x,2.15,19.85,metal)
    box(.1,.22,.12,x,2.15,19.78,new THREE.MeshStandardMaterial({color:'#ebdab8',emissive:'#d4b67f',emissiveIntensity:.6}))
  }
  // Trees use fine alpha-cut leaves instead of solid spheres.
  const leafMap=canvasMap(ctx=>{
    ctx.clearRect(0,0,512,512)
    const colors=['#647b49','#829659','#45663d']
    for(let i=0;i<7;i++){
      ctx.save();ctx.translate(256+(random()-.5)*220,256+(random()-.5)*220);ctx.rotate(random()*Math.PI)
      ctx.fillStyle=colors[i%3]!;ctx.beginPath();ctx.ellipse(0,0,44+random()*23,85+random()*36,0,0,Math.PI*2);ctx.fill()
      ctx.strokeStyle='#94a16f';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(0,-74);ctx.lineTo(0,74);ctx.stroke();ctx.restore()
    }
  })
  const leaves=new THREE.MeshStandardMaterial({map:leafMap,alphaTest:.45,side:THREE.DoubleSide,roughness:.95,color:'#bac99a'})
  const leafInstances=new THREE.InstancedMesh(new THREE.PlaneGeometry(.46,.46),leaves,3300);leafInstances.castShadow=true;leafInstances.receiveShadow=true;group.add(leafInstances)
  const transform=new THREE.Object3D();let leafIndex=0
  function canopy(x:number,y:number,z:number,radius:number,count:number){
    for(let i=0;i<count;i++){
      const a=random()*Math.PI*2,v=random()*2-1,r=radius*Math.cbrt(random()),radial=Math.sqrt(1-v*v)
      transform.position.set(x+Math.cos(a)*radial*r,y+v*r*.72,z+Math.sin(a)*radial*r)
      transform.rotation.set(random()*Math.PI,random()*Math.PI,random()*Math.PI);transform.scale.setScalar(.7+random()*.8);transform.updateMatrix();leafInstances.setMatrixAt(leafIndex++,transform.matrix)
    }
  }
  const bark=mat('#645d48')
  for(const [x,z] of [[-7.4,15.4],[9.4,9.3]]){
    cylinder(.22,4.8,x!,2.4,z!,bark,group,.12)
    for(let i=0;i<6;i++){
      const angle=i*2.4,end=new THREE.Vector3(x!+Math.cos(angle)*1.4,4.2+random()*1.3,z!+Math.sin(angle)*1.4)
      tube(new THREE.Vector3(x!,2.5+i*.25,z!),end,.06,bark)
    }
    canopy(x!,5.0,z!,2.5,1100)
  }
  for(const [x,z,w,d] of [[-4.55,14.5,1.3,2],[7.65,17.8,1.05,1.8]]){
    box(w!,.4,d!,x!,.2,z!,concrete);box(w!-.1,.02,d!-.1,x!,.41,z!,soil)
    for(let i=0;i<5;i++)canopy(x!+(i%2-.5)*.4,.7,z!+(Math.floor(i/2)-1)*.43,.38,110)
  }
  leafInstances.count=leafIndex;leafInstances.computeBoundingSphere()
  // A bench, bins, drainage and bicycles supply scale around the pedestrian route.
  for(let i=0;i<5;i++)box(.11,.055,1.8,-5.08+i*.14,.51,17.2,wood)
  for(const z of [16.5,17.9])box(.55,.5,.065,-4.8,.25,z,metal)
  box(.65,.018,.28,5.1,.008,14.4,metal)
  for(let i=0;i<9;i++)box(.012,.008,.28,4.82+i*.07,.021,14.4,stone)
  for(const x of [-5.15,-4.65]){
    box(.42,.78,.47,x,.41,8.1,metal);box(.47,.05,.51,x,.83,8.1,dark)
    for(const z of [7.91,8.29])cylinder(.07,.035,x,.08,z,dark).rotation.z=Math.PI/2
  }
  function bike(x:number,z:number,color:string){
    const frame=mat(color,.42,.5)
    for(const wheelX of [x-.56,x+.56]){
      const wheel=new THREE.Mesh(new THREE.TorusGeometry(.32,.025,7,28),dark);wheel.position.set(wheelX,.36,z);group.add(wheel)
      for(let i=0;i<12;i++){const a=i*Math.PI/6;tube(new THREE.Vector3(wheelX,.36,z),new THREE.Vector3(wheelX+Math.cos(a)*.30,.36+Math.sin(a)*.30,z),.003,cream)}
    }
    const back=new THREE.Vector3(x-.56,.36,z),front=new THREE.Vector3(x+.56,.36,z),seat=new THREE.Vector3(x-.2,.9,z),head=new THREE.Vector3(x+.36,.96,z),pedal=new THREE.Vector3(x-.04,.4,z)
    for(const [a,b] of [[back,seat],[seat,head],[head,pedal],[pedal,back],[seat,pedal],[front,head]])tube(a!,b!,.018,frame)
    box(.25,.04,.17,x-.2,.98,z,dark);tube(head,new THREE.Vector3(x+.29,1.12,z),.018,metal)
    tube(new THREE.Vector3(x+.29,1.12,z-.2),new THREE.Vector3(x+.29,1.12,z+.2),.016,metal)
  }
  bike(-6.5,10.3,'#5e7680');bike(-6.5,11.05,'#9c7057')
  // Neighbouring apartments have reveals, sill returns, floor bands and roof parapets.
  const windowMap=canvasMap(ctx=>{
    const gradient=ctx.createLinearGradient(0,0,512,512);gradient.addColorStop(0,'#7f9b9d');gradient.addColorStop(.45,'#a9b9b1');gradient.addColorStop(.47,'#728c87');gradient.addColorStop(1,'#344d4a');ctx.fillStyle=gradient;ctx.fillRect(0,0,512,512)
    ctx.fillStyle='#d2cbb9';ctx.fillRect(18,10,78,490);ctx.fillRect(425,10,72,490)
    for(let x=25;x<95;x+=10){ctx.fillStyle='#9b9e8e';ctx.fillRect(x,10,2,490)}
  })
  const windowMats=['#b7c4bd','#97a9aa','#cfcaab','#a5b8bc'].map(color=>new THREE.MeshStandardMaterial({map:windowMap,color,roughness:.28,metalness:.35}))
  function building(x:number,z:number,height:number,width:number,depth:number){
    box(width,height,depth,x,height/2-.1,z,render)
    box(width+.35,.3,depth+.35,x,height-.1,z,concrete)
    for(const sx of [-1,1])box(.16,.45,depth+.35,x+sx*(width/2+.06),height+.18,z,render)
    box(width+.35,.45,.16,x,height+.18,z+depth/2+.06,render)
    for(let row=0;row<Math.floor(height/2.7);row++){
      const y=1.55+row*2.7
      box(width+.06,.13,.12,x,y-1.1,z+depth/2+.06,concrete)
      for(let col=0;col<3;col++){
        const wx=x-width*.32+col*width*.32
        box(1.5,1.72,.12,wx,y,z+depth/2+.06,dark)
        box(1.32,1.53,.03,wx,y,z+depth/2+.13,windowMats[(row+col)%windowMats.length]!)
        box(.045,1.57,.06,wx,y,z+depth/2+.16,metal)
        box(1.7,.09,.32,wx,y-.9,z+depth/2+.12,cream)
      }
    }
    // The visible side has windows too, so the block reads as a complete building.
    for(let row=0;row<Math.floor(height/2.7);row++)for(let col=0;col<3;col++){
      const side=new THREE.Group();side.position.set(x+(x<0?width/2+.05:-width/2-.05),1.55+row*2.7,z-depth*.3+col*depth*.3);side.rotation.y=x<0?Math.PI/2:-Math.PI/2;group.add(side)
      box(1.42,1.7,.10,0,0,0,dark,false,side);box(1.28,1.54,.025,0,0,.065,windowMats[(row+col+1)%windowMats.length]!,false,side)
      box(1.6,.08,.3,0,-.9,.05,cream,false,side)
    }
    cylinder(.065,height,x-width/2-.09,height/2,z+depth/2+.03,metal)
  }
  building(-12.5,1.8,13.8,7.5,9);building(15.4,-.8,16.5,8.0,10)
  building(-12.8,29,10.8,7.5,7);building(16.5,28.5,13.6,8,8)

  // Keep solid interaction blockers and vegetation instances; batch the static detail.
  group.updateWorldMatrix(true,true)
  const batches=new Map<THREE.Material,THREE.BufferGeometry[]>(),remove:THREE.Mesh[]=[]
  group.traverse(object=>{
    if(!(object instanceof THREE.Mesh)||object instanceof THREE.InstancedMesh||Array.isArray(object.material)||blockers.includes(object))return
    const transformed=object.geometry.clone().applyMatrix4(object.matrixWorld),geometry=transformed.index?transformed.toNonIndexed():transformed
    if(geometry!==transformed)transformed.dispose()
    const list=batches.get(object.material)||[];list.push(geometry);batches.set(object.material,list);remove.push(object)
  })
  for(const object of remove){object.removeFromParent();object.geometry.dispose()}
  for(const [material,geometries] of batches){
    const geometry=mergeGeometries(geometries,false)
    if(geometry){const mesh=new THREE.Mesh(geometry,material);mesh.castShadow=material!==pane;mesh.receiveShadow=true;group.add(mesh)}
    geometries.forEach(g=>g.dispose())
  }
  return {ready:surfaces.ready,dispose(){sky.dispose()}}
}
