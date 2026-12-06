import * as THREE from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'
import agentModel from '../assets/rental/stock-people/business-male-01.glb?url'
import clerkModel from '../assets/rental/stock-people/business-male-04.glb?url'
import idleModel from '../assets/rental/stock-people/m_idle_neutral_01.glb?url'
import talkModel from '../assets/rental/stock-people/m_gestic_talk_neutral_01.glb?url'
import walkModel from '../assets/rental/stock-people/m_walk_neutral_01.glb?url'

export interface Person {
  group:THREE.Group
  ready:Promise<void>
  animate(time:number,talking:boolean,lookAt:THREE.Vector3,walking?:boolean,ground?:(x:number,z:number)=>number):void
  dispose():void
}
const loader=()=>new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
let motionLibrary:Promise<THREE.AnimationClip[]>|null=null
function motions(){
  return motionLibrary??=Promise.all([idleModel,talkModel,walkModel].map(url=>loader().loadAsync(url))).then(files=>files.map((file,i)=>{
    const clip=file.animations[0]!.clone();clip.name=['idle','talk','walk'][i]!
    return clip
  })).catch(error=>{motionLibrary=null;throw error})
}
const canonical=(name:string)=>name.replace(/[^a-zA-Z0-9]/g,'').toLowerCase()
const facial=(name:string)=>/eye|mouth|lip|jaw|tongue|masseter|cheek|eyebrow/i.test(name)

/** Original Microsoft Rocketbox artwork and motions, MIT; no generated head mesh. */
export function createPerson(kind:'agent'|'clerk'):Person {
  const group=new THREE.Group(),mature=kind==='clerk'
  group.name=mature?'陈师傅 · 物业办公室':'许明 · 租房对接人'
  group.userData.characterModel=mature?'rocketbox-m015':'rocketbox-m005'
  const bones=new Map<string,THREE.Object3D>(),rest=new Map<THREE.Object3D,{p:THREE.Vector3;q:THREE.Quaternion}>()
  let disposed=false,model:THREE.Object3D|undefined,mixer:THREE.AnimationMixer|undefined,active:THREE.AnimationAction|undefined
  let previousTime=0,expression=0,headYaw=0,headPitch=0
  let actions:THREE.AnimationAction[]=[]
  const legs:{thigh:THREE.Object3D;calf:THREE.Object3D;foot:THREE.Object3D;toe:THREE.Object3D;soleFoot:number;soleToe:number}[]=[]
  const groupRotation=new THREE.Quaternion(),faceFrame=new THREE.Quaternion(),bindHeadInverse=new THREE.Quaternion()
  const point=new THREE.Vector3(),parentRotation=new THREE.Quaternion(),deltaRotation=new THREE.Quaternion(),rotation=new THREE.Quaternion()
  function bone(suffix:string){return bones.get(canonical('Bip01 '+suffix))}
  function release(object:THREE.Object3D){
    const textures=new Set<THREE.Texture>(),materials=new Set<THREE.Material>(),geometries=new Set<THREE.BufferGeometry>(),skeletons=new Set<THREE.Skeleton>()
    object.traverse(node=>{if(node instanceof THREE.Mesh){geometries.add(node.geometry);if(node instanceof THREE.SkinnedMesh)skeletons.add(node.skeleton);for(const mat of Array.isArray(node.material)?node.material:[node.material])materials.add(mat)}})
    for(const mat of materials)for(const value of Object.values(mat))if(value instanceof THREE.Texture)textures.add(value)
    geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());skeletons.forEach(s=>s.dispose())
  }
  const ready=Promise.allSettled([loader().loadAsync(mature?clerkModel:agentModel),motions()] as const).then(([avatar,motion])=>{
    if(avatar.status==='rejected'||motion.status==='rejected'){
      if(avatar.status==='fulfilled')release(avatar.value.scene)
      throw avatar.status==='rejected'?avatar.reason:motion.status==='rejected'?motion.reason:new Error('Missing motion')
    }
    const gltf=avatar.value,clips=motion.value
    if(disposed){release(gltf.scene);return}
    model=gltf.scene;group.add(model);model.updateWorldMatrix(true,true)
    const bounds=new THREE.Box3().setFromObject(model),height=bounds.max.y-bounds.min.y,scale=(mature?1.72:1.77)/height
    model.traverse(node=>{
      if(canonical(node.name).startsWith('bip01')){bones.set(canonical(node.name),node);rest.set(node,{p:node.position.clone(),q:node.quaternion.clone()})}
      if(node instanceof THREE.Mesh){
        node.castShadow=true;node.receiveShadow=true
        for(const material of Array.isArray(node.material)?node.material:[node.material])if(material instanceof THREE.MeshStandardMaterial){
          material.envMapIntensity=.55
          for(const texture of [material.map,material.normalMap])if(texture)texture.anisotropy=4
        }
      }
    })
    // Compute centring in model space, independently of the world spawn/yaw.
    group.updateWorldMatrix(true,true)
    const origin=group.worldToLocal(bone('')?.getWorldPosition(new THREE.Vector3())||new THREE.Vector3())
    const localBounds=new THREE.Box3().setFromObject(model)
    const floor=group.worldToLocal(new THREE.Vector3(0,localBounds.min.y,0)).y
    model.scale.multiplyScalar(scale);model.position.set(-origin.x*scale,-floor*scale,-origin.z*scale)
    mixer=new THREE.AnimationMixer(model)
    const hips=bone('')!
    actions=clips.map(clip=>{
      const tracks=clip.tracks.flatMap(track=>{
        const target=track.name.slice(0,track.name.lastIndexOf('.')),property=track.name.slice(track.name.lastIndexOf('.')+1)
        if(facial(target))return []
        if(property==='quaternion')return [track.clone()]
        if(property==='position'&&canonical(target)==='bip01'){
          const adjusted=track.clone(),base=adjusted.values[1]!,p=rest.get(hips)!.p
          for(let i=0;i<adjusted.values.length;i+=3){adjusted.values[i]=p.x;adjusted.values[i+1]=p.y+adjusted.values[i+1]!-base;adjusted.values[i+2]=p.z}
          return [adjusted]
        }
        return []
      })
      return mixer!.clipAction(new THREE.AnimationClip(clip.name,clip.duration,tracks))
    })
    active=actions[0]!.play();mixer.update(0);model.updateWorldMatrix(true,true)
    const soleY=new THREE.Box3().setFromObject(model).min.y
    for(const side of ['L','R']){
      const thigh=bone(side+' Thigh'),calf=bone(side+' Calf'),foot=bone(side+' Foot'),toe=bone(side+' Toe0')
      if(thigh&&calf&&foot&&toe)legs.push({thigh,calf,foot,toe,
        soleFoot:foot.getWorldPosition(new THREE.Vector3()).y-soleY,
        soleToe:toe.getWorldPosition(new THREE.Vector3()).y-soleY})
    }
    const head=bone('Head')!
    const modelInverse=model.getWorldQuaternion(new THREE.Quaternion()).invert()
    bindHeadInverse.copy(modelInverse.multiply(head.getWorldQuaternion(new THREE.Quaternion()))).invert()
    if(mature){
      const canvas=document.createElement('canvas');canvas.width=384;canvas.height=224
      const ctx=canvas.getContext('2d')!;ctx.fillStyle='#f1f0e5';ctx.fillRect(0,0,384,224);ctx.fillStyle='#3d6459';ctx.fillRect(0,0,384,25)
      ctx.font='32px Microsoft YaHei,sans-serif';ctx.fillText('物业管理',26,91);ctx.font='25px Microsoft YaHei,sans-serif';ctx.fillText('陈师傅',26,150)
      const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace
      const badge=new THREE.Mesh(new THREE.PlaneGeometry(.079,.046),new THREE.MeshStandardMaterial({map,roughness:.8,side:THREE.DoubleSide}))
      const chest=bone('Spine2')!
      const target=group.localToWorld(new THREE.Vector3(.09,1.31,.18))
      badge.position.copy(chest.worldToLocal(target));badge.quaternion.copy(chest.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(group.getWorldQuaternion(new THREE.Quaternion())))
      chest.add(badge)
    }
    group.userData.modelLoaded=true
  })
  // Facial controls operate in the character's anatomical frame, respecting the
  // artist-authored facial pivots and skin weights rather than sculpting vertices.
  function offset(suffix:string,x:number,y:number,z:number){
    const target=bone(suffix);if(!target)return
    target.parent!.getWorldQuaternion(parentRotation).invert()
    const delta=new THREE.Vector3(x,y,z).applyQuaternion(faceFrame).applyQuaternion(parentRotation).divideScalar(model!.scale.x)
    target.position.copy(rest.get(target)!.p).add(delta)
  }
  function rotateWorld(target:THREE.Object3D,delta:THREE.Quaternion){
    target.getWorldQuaternion(rotation);rotation.premultiply(delta)
    target.parent!.getWorldQuaternion(parentRotation).invert();target.quaternion.copy(parentRotation.multiply(rotation))
    target.updateWorldMatrix(false,true)
  }
  return {
    group,ready,
    animate(time,talking,lookAt,walking=false,ground){
      if(!model||!mixer||disposed)return
      const dt=Math.min(.1,Math.max(.001,time-previousTime||1/60));previousTime=time
      expression=THREE.MathUtils.damp(expression,talking?1:0,7,dt)
      const next=actions[walking?2:talking?1:0]!
      if(next!==active){active?.fadeOut(.25);next.reset().setEffectiveTimeScale(walking?1.25:1).setEffectiveWeight(1).fadeIn(.25).play();active=next}
      for(const [joint,base] of rest)if(facial(joint.name)||joint===bone('Head')){joint.position.copy(base.p);joint.quaternion.copy(base.q)}
      mixer.update(dt);group.updateWorldMatrix(true,true)
      // Two-bone leg IK raises each shoe to the actual tread under heel/toe.
      // Preserve the animation's knee-bend plane and foot orientation.
      group.userData.footClearance=null
      if(ground&&legs.length===2){
        let clearance=Infinity
        for(const leg of legs){
          const hip=leg.thigh.getWorldPosition(new THREE.Vector3()),knee=leg.calf.getWorldPosition(new THREE.Vector3()),ankle=leg.foot.getWorldPosition(new THREE.Vector3()),toe=leg.toe.getWorldPosition(new THREE.Vector3())
          const lift=Math.max(0,ground(ankle.x,ankle.z)+.012-(ankle.y-leg.soleFoot),ground(toe.x,toe.z)+.012-(toe.y-leg.soleToe))
          if(lift>.001){
            const footRotation=leg.foot.getWorldQuaternion(new THREE.Quaternion())
            const target=ankle.clone().add(new THREE.Vector3(0,Math.min(lift,.48),0)),direction=target.clone().sub(hip)
            const upper=hip.distanceTo(knee),lower=knee.distanceTo(ankle),length=THREE.MathUtils.clamp(direction.length(),Math.abs(upper-lower)+.001,upper+lower-.001)
            direction.normalize();target.copy(hip).addScaledVector(direction,length)
            const bend=knee.clone().sub(hip);bend.addScaledVector(direction,-bend.dot(direction))
            if(bend.lengthSq()<.00001)bend.set(0,0,1).applyQuaternion(group.quaternion)
            bend.normalize()
            const cosine=THREE.MathUtils.clamp((upper*upper+length*length-lower*lower)/(2*upper*length),-1,1)
            const desiredKnee=hip.clone().addScaledVector(direction,upper*cosine).addScaledVector(bend,upper*Math.sqrt(1-cosine*cosine))
            rotateWorld(leg.thigh,new THREE.Quaternion().setFromUnitVectors(knee.clone().sub(hip).normalize(),desiredKnee.sub(hip).normalize()))
            const nextKnee=leg.calf.getWorldPosition(new THREE.Vector3()),nextAnkle=leg.foot.getWorldPosition(new THREE.Vector3())
            rotateWorld(leg.calf,new THREE.Quaternion().setFromUnitVectors(nextAnkle.sub(nextKnee).normalize(),target.sub(nextKnee).normalize()))
            leg.foot.parent!.getWorldQuaternion(parentRotation).invert();leg.foot.quaternion.copy(parentRotation.multiply(footRotation));leg.foot.updateWorldMatrix(false,true)
          }
          const supportedFoot=leg.foot.getWorldPosition(new THREE.Vector3()),supportedToe=leg.toe.getWorldPosition(new THREE.Vector3())
          clearance=Math.min(clearance,supportedFoot.y-leg.soleFoot-ground(supportedFoot.x,supportedFoot.z),supportedToe.y-leg.soleToe-ground(supportedToe.x,supportedToe.z))
        }
        group.userData.footClearance=clearance
      }
      const head=bone('Head')!
      head.getWorldPosition(point);const gaze=group.worldToLocal(lookAt.clone()).sub(group.worldToLocal(point.clone()))
      headYaw=THREE.MathUtils.damp(headYaw,THREE.MathUtils.clamp(Math.atan2(gaze.x,gaze.z),-.27,.27),5,dt)
      headPitch=THREE.MathUtils.damp(headPitch,THREE.MathUtils.clamp(-Math.atan2(gaze.y-.14,Math.hypot(gaze.x,gaze.z)),-.10,.10),5,dt)
      group.getWorldQuaternion(groupRotation)
      deltaRotation.setFromEuler(new THREE.Euler(headPitch,headYaw,0,'YXZ'))
      deltaRotation.premultiply(groupRotation).multiply(groupRotation.clone().invert());rotateWorld(head,deltaRotation)
      faceFrame.copy(head.getWorldQuaternion(new THREE.Quaternion())).multiply(bindHeadInverse)
      const pulse=(time+(mature?1.3:0))%5.4,blink=Math.max(0,1-Math.abs(pulse-4.7)/.11)
      const syllable=expression*(Math.sin(time*.81)>.9?0:Math.abs(Math.sin(time*7.3)*Math.sin(time*11.7)))
      const jaw=bone('MJaw')
      if(jaw){deltaRotation.setFromAxisAngle(new THREE.Vector3(1,0,0).applyQuaternion(faceFrame),syllable*.055);rotateWorld(jaw,deltaRotation)}
      const smile=(mature?.10:.22)+expression*.18,brow=expression*(.25+Math.max(0,Math.sin(time*1.7))*.4)
      for(const side of ['L','R']){
        offset(side+'EyeBlinkTop',0,-.0054*blink,0);offset(side+'EyeBlinkBottom',0,.0018*blink,0)
        offset(side+'MouthCorner',(side==='L'?1:-1)*.0005*smile,.0014*smile,0)
        offset(side+'InnerEyebrow',0,.0009*brow,0);offset(side+'OuterEyebrow',0,.0012*brow,0)
        const eye=bone(side+'Eye')
        if(eye){
          const target=lookAt.clone().sub(eye.getWorldPosition(new THREE.Vector3())).applyQuaternion(faceFrame.clone().invert())
          const yaw=THREE.MathUtils.clamp(Math.atan2(target.x,target.z),-.15,.15)+Math.sin(time*1.3)*.009
          const pitch=THREE.MathUtils.clamp(-Math.atan2(target.y,Math.hypot(target.x,target.z)),-.10,.10)
          deltaRotation.setFromEuler(new THREE.Euler(pitch,yaw,0,'YXZ'));deltaRotation.premultiply(faceFrame).multiply(faceFrame.clone().invert());rotateWorld(eye,deltaRotation)
        }
      }
    },
    dispose(){disposed=true;mixer?.stopAllAction();if(model)mixer?.uncacheRoot(model)},
  }
}
