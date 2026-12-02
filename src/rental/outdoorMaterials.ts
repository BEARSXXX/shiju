import * as THREE from 'three'
import brickColor from '../assets/rental/outdoor/brick-color.jpg?url'
import brickNormal from '../assets/rental/outdoor/brick-normal.jpg?url'
import brickRough from '../assets/rental/outdoor/brick-rough.jpg?url'
import concreteColor from '../assets/rental/outdoor/concrete-color.jpg?url'
import concreteNormal from '../assets/rental/outdoor/concrete-normal.jpg?url'
import concreteRough from '../assets/rental/outdoor/concrete-rough.jpg?url'
import pavementColor from '../assets/rental/outdoor/pavement-color.jpg?url'
import pavementNormal from '../assets/rental/outdoor/pavement-normal.jpg?url'
import pavementRough from '../assets/rental/outdoor/pavement-rough.jpg?url'

export function outdoorMaterials(anisotropy:number){
  const pending:Promise<void>[]=[],loader=new THREE.TextureLoader()
  function texture(url:string,color=false){
    let resolve!:()=>void,reject!:(error:unknown)=>void
    pending.push(new Promise<void>((yes,no)=>{resolve=yes;reject=no}))
    const texture=loader.load(url,()=>resolve(),undefined,reject)
    texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.anisotropy=anisotropy
    texture.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace
    return texture
  }
  function surface(urls:string[],tile:number,tint:string,normal=.35){
    const material=new THREE.MeshStandardMaterial({map:texture(urls[0]!,true),normalMap:texture(urls[1]!),roughnessMap:texture(urls[2]!),color:tint,roughness:.94,normalScale:new THREE.Vector2(normal,normal)})
    material.userData.tile=tile;return material
  }
  return {
    brick:surface([brickColor,brickNormal,brickRough],2.8,'#dcc9bb',.65),
    concrete:surface([concreteColor,concreteNormal,concreteRough],2.6,'#e6e5df',.25),
    paving:surface([pavementColor,pavementNormal,pavementRough],3.1,'#d7d5cb',.42),
    ready:Promise.all(pending).then(()=>{}),
  }
}

export function courtyardSky(){
  const canvas=document.createElement('canvas');canvas.width=2048;canvas.height=1024
  const ctx=canvas.getContext('2d')!,sky=ctx.createLinearGradient(0,0,0,1024)
  sky.addColorStop(0,'#5b91ba');sky.addColorStop(.28,'#9dbfd3');sky.addColorStop(.5,'#dce4df');sky.addColorStop(.58,'#bbc6b9');sky.addColorStop(1,'#7f8d7b')
  ctx.fillStyle=sky;ctx.fillRect(0,0,2048,1024)
  for(let i=0;i<45;i++){
    const x=(i*379)%2048,y=120+(i*73)%260,r=60+(i*23)%120
    const cloud=ctx.createRadialGradient(x,y,0,x,y,r)
    cloud.addColorStop(0,'rgba(255,255,249,.27)');cloud.addColorStop(1,'rgba(255,255,255,0)')
    ctx.save();ctx.translate(x,y);ctx.scale(2.8,.65);ctx.translate(-x,-y);ctx.fillStyle=cloud;ctx.fillRect(x-r,y-r,r*2,r*2);ctx.restore()
  }
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;map.mapping=THREE.EquirectangularReflectionMapping
  return map
}
