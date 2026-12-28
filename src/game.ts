import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import type { DriverInput } from "./input";
import type { Quality, VehicleId } from "./storage";
import { steeringYawDelta } from "./steering.js";

export interface GameSnapshot {
  speed: number;
  rpm: number;
  gear: number;
  lap: number;
  totalLaps: number;
  position: number;
  timer: number;
  bestLap: number;
  progress: number;
  countdown: number;
  nitro: number;
  mode: "quick" | "time" | "free";
  drifting: boolean;
}

export interface VehicleStats {
  id: VehicleId;
  name: string;
  className: string;
  topSpeed: number;
  acceleration: number;
  handling: number;
  grip: number;
  handbrakeGrip: number;
  wheelBase: number;
  maxSteeringAngle: number;
  drag: number;
  mass: number;
  color: number;
}

export const VEHICLES: VehicleStats[] = [
  { id: "spectre", name: "SPECTRE R", className: "SPORT", topSpeed: 66, acceleration: 24, handling: 1.9, grip: 0.92, handbrakeGrip: 0.965, wheelBase: 2.68, maxSteeringAngle: 0.49, drag: 0.24, mass: 1380, color: 0xbbc6d2 },
  { id: "vandal", name: "VANDAL GT", className: "MUSCLE", topSpeed: 61, acceleration: 28, handling: 1.45, grip: 0.85, handbrakeGrip: 0.973, wheelBase: 2.84, maxSteeringAngle: 0.44, drag: 0.31, mass: 1650, color: 0xff7048 },
  { id: "aether", name: "AETHER X", className: "HYPER", topSpeed: 76, acceleration: 27, handling: 1.72, grip: 0.94, handbrakeGrip: 0.958, wheelBase: 2.74, maxSteeringAngle: 0.46, drag: 0.2, mass: 1290, color: 0x55d9e8 }
];

const ROAD_WIDTH = 24;
const TAU = Math.PI * 2;
const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));
const wrap = (value: number): number => ((value % 1) + 1) % 1;

function makeMaterial(color: number, roughness = 0.55, metalness = 0.12): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function createVehicleShell(sections: Array<{z:number;width:number;shoulder:number;roof:number;bottom?:number}>): THREE.BufferGeometry {
  const positions:number[]=[]; const indices:number[]=[]; const ringSize=6;
  for(const s of sections){const b=s.bottom??0.34,w=s.width;for(const [x,y] of [[-w*.88,b],[-w,s.shoulder],[-w*.76,s.roof],[w*.76,s.roof],[w,s.shoulder],[w*.88,b]] as Array<[number,number]>)positions.push(x,y,s.z);}
  for(let i=0;i<sections.length-1;i++)for(let p=0;p<ringSize;p++){const a=i*ringSize+p,b=i*ringSize+(p+1)%ringSize,c=(i+1)*ringSize+p,d=(i+1)*ringSize+(p+1)%ringSize;indices.push(a,c,b,b,c,d);}
  const geometry=new THREE.BufferGeometry();geometry.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));geometry.setIndex(indices);geometry.computeVertexNormals();return geometry;
}
function createRoadTexture(): THREE.CanvasTexture | undefined {
  const canvas=document.createElement("canvas");canvas.width=256;canvas.height=512;const ctx=canvas.getContext("2d");if(!ctx)return undefined;
  const pixels=ctx.createImageData(canvas.width,canvas.height);let seed=0x51a7;
  for(let i=0;i<pixels.data.length;i+=4){seed=(seed*1664525+1013904223)>>>0;const value=Math.max(15,Math.min(58,30+((seed>>>24)-128)*.12));pixels.data[i]=value;pixels.data[i+1]=value+2;pixels.data[i+2]=value+5;pixels.data[i+3]=255;}
  ctx.putImageData(pixels,0,0);ctx.globalAlpha=.14;ctx.strokeStyle="#a7b5bd";
  for(let i=0;i<48;i++){const x=(i*61)%canvas.width,y=(i*113)%canvas.height;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+i%5-2,y+4+i%12);ctx.stroke();}
  const texture=new THREE.CanvasTexture(canvas);texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.repeat.set(1,90);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=2;return texture;
}
interface WheelRig { pivot: THREE.Group; spin: THREE.Group; }
function disposeSceneObject(object: THREE.Object3D): void {
  const geometries=new Set<THREE.BufferGeometry>();const materials=new Set<THREE.Material>();
  object.traverse(child=>{const mesh=child as THREE.Mesh;if(mesh.geometry)geometries.add(mesh.geometry);if(mesh.material)(Array.isArray(mesh.material)?mesh.material:[mesh.material]).forEach(mat=>materials.add(mat));});
  geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());
}

class Track {
  readonly curve: THREE.CatmullRomCurve3;
  readonly length: number;
  private readonly samplePoints: THREE.Vector3[] = [];
  private readonly sampleTangents: THREE.Vector3[] = [];

  constructor(private readonly scene: THREE.Scene, private readonly physics: RAPIER.World) {
    const control = [
      [-165, -65], [-135, -125], [-50, -155], [55, -147], [145, -100],
      [174, -22], [151, 68], [92, 139], [-8, 158], [-108, 125], [-174, 54], [-188, -12]
    ].map(([x, z]) => new THREE.Vector3(x, 0, z));
    this.curve = new THREE.CatmullRomCurve3(control, true, "catmullrom", 0.18);
    this.length = this.curve.getLength();
    this.buildRoad();
    this.buildBarriers();
    this.buildCity();
    for (let i = 0; i < 500; i++) {
      this.samplePoints.push(this.curve.getPointAt(i / 500));
      this.sampleTangents.push(this.curve.getTangentAt(i / 500).normalize());
    }
  }

  point(t: number): THREE.Vector3 { return this.curve.getPointAt(wrap(t)); }
  tangent(t: number): THREE.Vector3 { return this.curve.getTangentAt(wrap(t)).normalize(); }

  nearest(position: THREE.Vector3): { progress: number; distance: number; lateral: number } {
    let best = Number.POSITIVE_INFINITY;
    let progress = 0;
    let signed = 0;
    for (let i = 0; i < this.samplePoints.length; i++) {
      const point = this.samplePoints[i]!;
      const dx = position.x - point.x;
      const dz = position.z - point.z;
      const sq = dx * dx + dz * dz;
      if (sq < best) {
        best = sq;
        progress = i / this.samplePoints.length;
        const tangent = this.sampleTangents[i]!;
        signed = tangent.x * dz - tangent.z * dx;
      }
    }
    return { progress, distance: Math.sqrt(best), lateral: signed };
  }

  private buildRoad(): void {
    const positions: number[] = [];
    const uv: number[] = [];
    const indices: number[] = [];
    const segments = 700;
    const half = ROAD_WIDTH * 0.5;
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const point = this.point(t);
      const tangent = this.tangent(t);
      const normal = new THREE.Vector3(-tangent.z, 0, tangent.x);
      const left = point.clone().addScaledVector(normal, half);
      const right = point.clone().addScaledVector(normal, -half);
      positions.push(left.x, 0.02, left.z, right.x, 0.02, right.z);
      uv.push(0, t * 90, 1, t * 90);
      if (i < segments) {
        const a = i * 2;
        indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const asphalt = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0x59636a, roughness: 0.96, metalness: 0.02, map: createRoadTexture() }));
    asphalt.receiveShadow = true;
    this.scene.add(asphalt);

    const linePositions: number[] = [];
    for (let i = 0; i < 350; i++) {
      if (i % 2 === 1) continue;
      const p1 = this.point(i / 350);
      const p2 = this.point((i + 0.8) / 350);
      linePositions.push(p1.x, 0.07, p1.z, p2.x, 0.07, p2.z);
    }
    const lineGeometry = new THREE.BufferGeometry();
    lineGeometry.setAttribute("position", new THREE.Float32BufferAttribute(linePositions, 3));
    this.scene.add(new THREE.LineSegments(lineGeometry, new THREE.LineBasicMaterial({ color: 0xc5ccd0, transparent: true, opacity: 0.42 })));

    const curbMaterial = new THREE.MeshStandardMaterial({ color: 0xd4d7d6, roughness: 0.8 });
    const curbRed = new THREE.MeshStandardMaterial({ color: 0x983b42, roughness: 0.75 });
    const curbGeometry = new THREE.BoxGeometry(2.6, 0.16, 0.9);
    const whiteCurbs = new THREE.InstancedMesh(curbGeometry, curbMaterial, 560);
    const redCurbs = new THREE.InstancedMesh(curbGeometry, curbRed, 560);
    const curbDummy = new THREE.Object3D();
    let whiteIndex = 0;
    let redIndex = 0;
    for (let i = 0; i < 280; i++) {
      const t = i / 280;
      const point = this.point(t);
      const tangent = this.tangent(t);
      const angle = Math.atan2(-tangent.x, -tangent.z);
      const normal = new THREE.Vector3(-tangent.z, 0, tangent.x);
      for (const side of [-1, 1]) {
        curbDummy.position.copy(point).addScaledVector(normal, side * (half - 0.42));
        curbDummy.position.y = 0.11;
        curbDummy.rotation.set(0, angle, 0);
        curbDummy.updateMatrix();
        if (i % 4 < 2) redCurbs.setMatrixAt(redIndex++, curbDummy.matrix);
        else whiteCurbs.setMatrixAt(whiteIndex++, curbDummy.matrix);
      }
    }
    whiteCurbs.count = whiteIndex;
    redCurbs.count = redIndex;
    whiteCurbs.instanceMatrix.needsUpdate = true;
    redCurbs.instanceMatrix.needsUpdate = true;
    this.scene.add(whiteCurbs, redCurbs);

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), new THREE.MeshStandardMaterial({ color: 0x080f16, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.12;
    ground.receiveShadow = true;
    this.scene.add(ground);
    const groundBody = this.physics.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.12, 0));
    this.physics.createCollider(RAPIER.ColliderDesc.cuboid(800, 0.12, 800).setFriction(1).setRestitution(0.02), groundBody);

    const roadLights = new THREE.Group();
    const poleGeometry = new THREE.CylinderGeometry(0.12, 0.18, 10, 8);
    const poleMaterial = makeMaterial(0x25323a, 0.8, 0.6);
    const lightGeometry = new THREE.BoxGeometry(1.8, 0.16, 0.42);
    const lightMaterial = new THREE.MeshStandardMaterial({ color: 0xb6c9d2, emissive: 0x55d9e8, emissiveIntensity: 1.35 });
    const warmLightMaterial = new THREE.MeshStandardMaterial({ color: 0xe8cda7, emissive: 0xd69b56, emissiveIntensity: 1.15 });
    for (let i = 0; i < 40; i++) {
      const t = i / 40;
      const point = this.point(t);
      const tangent = this.tangent(t);
      const normal = new THREE.Vector3(-tangent.z, 0, tangent.x);
      for (const side of [-1, 1]) {
        if ((i + (side === 1 ? 1 : 0)) % 2) continue;
        const group = new THREE.Group();
        group.position.copy(point).addScaledVector(normal, side * 17);
        group.position.y = 5;
        group.rotation.y = Math.atan2(-tangent.x, -tangent.z);
        const pole = new THREE.Mesh(poleGeometry, poleMaterial);
        pole.position.y = -1;
        const lamp = new THREE.Mesh(lightGeometry, i % 3 === 1 ? warmLightMaterial : lightMaterial);
        lamp.position.set(-side * 0.65, 4, 0);
        const glow = new THREE.PointLight(i % 3 === 1 ? 0xffb86b : 0x55d9e8, 26, 32, 2);
        glow.position.copy(lamp.position);
        group.add(pole, lamp);
        if (i % 4 === 0) group.add(glow);
        roadLights.add(group);
      }
    }
    this.scene.add(roadLights);
  }

  private buildBarriers(): void {
    const samples = 180;
    for (let i = 0; i < samples; i++) {
      const t = (i + 0.5) / samples;
      const point = this.point(t);
      const tangent = this.tangent(t);
      const yaw = Math.atan2(-tangent.x, -tangent.z);
      const normal = new THREE.Vector3(-tangent.z, 0, tangent.x);
      for (const side of [-1, 1]) {
        const center = point.clone().addScaledVector(normal, side * (ROAD_WIDTH / 2 + 1.1));
        const rotation = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
        const body = this.physics.createRigidBody(RAPIER.RigidBodyDesc.fixed()
          .setTranslation(center.x, 0.95, center.z).setRotation(rotation));
        this.physics.createCollider(RAPIER.ColliderDesc.cuboid(0.55, 0.95, this.length / samples * 0.58)
          .setFriction(0.75).setRestitution(0.12), body);
      }
    }
    const barrierGeo = new THREE.BoxGeometry(1.05, 1.9, this.length / samples * 1.16);
    const barrierMat = makeMaterial(0x59666c, 0.48, 0.65);
    const reflectMat = new THREE.MeshStandardMaterial({ color: 0xe3e8e6, emissive: 0x222b31, metalness: 0.7, roughness: 0.4 });
    const dummy = new THREE.Object3D();
    const count = samples * 2;
    const barriers = new THREE.InstancedMesh(barrierGeo, barrierMat, count);
    const reflectors = new THREE.InstancedMesh(new THREE.BoxGeometry(0.05, 0.2, 0.45), reflectMat, count);
    let index = 0;
    for (let i = 0; i < samples; i++) {
      const t = (i + 0.5) / samples;
      const point = this.point(t);
      const tangent = this.tangent(t);
      const yaw = Math.atan2(-tangent.x, -tangent.z);
      const normal = new THREE.Vector3(-tangent.z, 0, tangent.x);
      for (const side of [-1, 1]) {
        dummy.position.copy(point).addScaledVector(normal, side * (ROAD_WIDTH / 2 + 1.1));
        dummy.position.y = 0.95;
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        barriers.setMatrixAt(index, dummy.matrix);
        dummy.position.y = 1.6;
        dummy.position.addScaledVector(normal, side * 0.5);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        reflectors.setMatrixAt(index, dummy.matrix);
        index++;
      }
    }
    barriers.castShadow = true;
    this.scene.add(barriers, reflectors);
  }

  private buildCity(): void {
    const geos=[new THREE.BoxGeometry(1,1,1),new THREE.CylinderGeometry(.46,.56,1,8),new THREE.CylinderGeometry(.58,.58,1,6),new THREE.BoxGeometry(1,1,1)];
    const mats=[makeMaterial(0x111f2c,.74,.32),makeMaterial(0x162631,.38,.56),makeMaterial(0x1b2832,.78,.24),makeMaterial(0x101a24,.54,.42)];
    const batches=mats.map((mat,i)=>new THREE.InstancedMesh(geos[i]!,mat,40));
    const windows=[0,1].map(i=>new THREE.InstancedMesh(new THREE.BoxGeometry(.42,.34,.035),new THREE.MeshStandardMaterial({color:i?0xd4a77a:0x9cc5d5,emissive:i?0x8b5227:0x416f87,emissiveIntensity:i?.65:1.1,roughness:.4}),720));
    const counts=[0,0],dummy=new THREE.Object3D(),up=new THREE.Vector3(0,1,0);
    for(let i=0;i<160;i++){
      const t=wrap(i*.00625+.001),point=this.point(t),tangent=this.tangent(t),normal=new THREE.Vector3(-tangent.z,0,tangent.x),side=i%2?1:-1;
      const h=12+(i*37)%31,w=9+(i*19)%13,d=8+(i*13)%14,center=point.clone().addScaledVector(normal,side*(29+(i%5)*8)).addScaledVector(tangent,(i*11)%19-9),yaw=Math.atan2(-tangent.x,-tangent.z)+((i%3)-1)*.1;
      dummy.position.set(center.x,h/2-.1,center.z);dummy.rotation.set(0,yaw,0);dummy.scale.set(w,h,d);dummy.updateMatrix();batches[i%4]!.setMatrixAt(Math.floor(i/4),dummy.matrix);
      for(let row=0;row<Math.min(6,Math.floor(h/3.5));row++)for(let col=0;col<3;col++){
        const mi=i%2,n=counts[mi]!;if(n>=windows[mi]!.count)continue;
        dummy.position.set(center.x,2.2+row*3,center.z);dummy.rotation.set(0,yaw,0);
        dummy.position.add(new THREE.Vector3((col-1)*w*.27,0,side*(d/2+.05)).applyAxisAngle(up,yaw));dummy.scale.set(1,1,1);dummy.updateMatrix();windows[mi]!.setMatrixAt(n,dummy.matrix);counts[mi]=n+1;
      }
    }
    batches.forEach(b=>{b.castShadow=true;b.receiveShadow=true;b.instanceMatrix.needsUpdate=true;this.scene.add(b);});
    windows.forEach((b,i)=>{b.count=counts[i]!;b.instanceMatrix.needsUpdate=true;this.scene.add(b);});
    const roof=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),makeMaterial(0x28343b,.82,.42),120);
    for(let i=0;i<120;i++){const t=wrap(i*.0083),p=this.point(t),tan=this.tangent(t),n=new THREE.Vector3(-tan.z,0,tan.x),side=i%2?1:-1,h=12+(i*37)%31,c=p.clone().addScaledVector(n,side*(29+(i%5)*8));dummy.position.set(c.x,h+.35,c.z);dummy.rotation.set(0,Math.atan2(-tan.x,-tan.z),0);dummy.scale.set(2.2+i%3,.7,1.8+i%2);dummy.updateMatrix();roof.setMatrixAt(i,dummy.matrix);}
    roof.instanceMatrix.needsUpdate=true;this.scene.add(roof);
    const skyline=new THREE.Group(),towerGeo=new THREE.CylinderGeometry(.44,.58,1,7),towerMat=makeMaterial(0x0c1621,.9,.28);
    for(let i=0;i<35;i++){const mesh=new THREE.Mesh(towerGeo,towerMat),angle=i*TAU/35,radius=320+i%4*36,h=38+(i*17)%100;mesh.position.set(Math.cos(angle)*radius,h/2-.1,Math.sin(angle)*radius);mesh.scale.set(22+i%3*12,h,20+i%4*8);mesh.rotation.y=angle*.2;skyline.add(mesh);}
    this.scene.add(skyline);
  }}

function buildVehicleModel(stats: VehicleStats): { group: THREE.Group; wheels: WheelRig[]; headlights: THREE.Light[]; brakeMaterial: THREE.MeshStandardMaterial } {
  const group=new THREE.Group(),bodyMat=new THREE.MeshPhysicalMaterial({color:stats.color,metalness:.78,roughness:.22,clearcoat:1,clearcoatRoughness:.11,side:THREE.DoubleSide});
  const glassMat=new THREE.MeshPhysicalMaterial({color:0x142a38,metalness:.32,roughness:.13,transmission:.04,transparent:true,opacity:.94,clearcoat:1,side:THREE.DoubleSide});
  const darkMat=new THREE.MeshStandardMaterial({color:0x080e15,metalness:.66,roughness:.3}),headMat=new THREE.MeshStandardMaterial({color:0xdff5ff,emissive:0x9ccfff,emissiveIntensity:3.1}),tailMat=new THREE.MeshStandardMaterial({color:0x9e1827,emissive:0xc6152e,emissiveIntensity:2.2}),trimMat=makeMaterial(0x74858e,.3,.86);
  const muscle=stats.id==="vandal",hyper=stats.id==="aether";
  const bodySections=[
    {z:-2.55,width:.64,shoulder:.55,roof:.62},{z:-2.18,width:.94,shoulder:.76,roof:.84},{z:-1.35,width:1.04,shoulder:.82,roof:.9},
    {z:-.55,width:muscle?1.03:.88,shoulder:.82,roof:.9},{z:.35,width:.84,shoulder:.98,roof:hyper?1.32:1.36},{z:1.2,width:.9,shoulder:.82,roof:hyper?.98:1.04},
    {z:2.08,width:.94,shoulder:.69,roof:.76},{z:2.5,width:.68,shoulder:.53,roof:.58}
  ];
  const shell=new THREE.Mesh(createVehicleShell(bodySections),bodyMat);shell.castShadow=true;shell.receiveShadow=true;group.add(shell);
  const cabinSections=[{z:-1.03,width:.71,bottom:.82,shoulder:1.12,roof:1.49},{z:-.52,width:.77,bottom:.85,shoulder:1.45,roof:1.62},{z:.34,width:.73,bottom:.85,shoulder:1.45,roof:1.61},{z:1.14,width:.68,bottom:.82,shoulder:1.08,roof:1.2}];
  const cabin=new THREE.Mesh(createVehicleShell(cabinSections),glassMat);cabin.castShadow=true;group.add(cabin);
  const add=(geo:THREE.BufferGeometry,mat:THREE.Material,x:number,y:number,z:number)=>{const mesh=new THREE.Mesh(geo,mat);mesh.position.set(x,y,z);mesh.castShadow=true;group.add(mesh);return mesh;};
  add(new THREE.BoxGeometry(1.8,.09,.16),darkMat,0,.42,-2.43);add(new THREE.BoxGeometry(1.9,.12,.2),darkMat,0,.43,2.42);add(new THREE.BoxGeometry(1.66,.14,.3),darkMat,0,.38,2.14);
  const head=new THREE.BoxGeometry(.45,.12,.08);add(head,headMat,-.66,.76,-2.48);add(head,headMat,.66,.76,-2.48);
  const tail=new THREE.BoxGeometry(.52,.12,.07);add(tail,tailMat,-.65,.76,2.47);add(tail,tailMat,.65,.76,2.47);
  const mirror=new THREE.SphereGeometry(.12,12,8);add(mirror,darkMat,-.94,1.02,-.5);add(mirror,darkMat,.94,1.02,-.5);
  add(new THREE.BoxGeometry(.12,.13,2.1),darkMat,-1.02,.43,.1);add(new THREE.BoxGeometry(.12,.13,2.1),darkMat,1.02,.43,.1);
  const tireGeo=new THREE.CylinderGeometry(.43,.43,.34,28),rimGeo=new THREE.CylinderGeometry(.245,.245,.35,24),ringGeo=new THREE.TorusGeometry(.19,.03,8,24);
  const tireMat=new THREE.MeshStandardMaterial({color:0x070a0e,roughness:.92}),rimMat=new THREE.MeshStandardMaterial({color:0x9aa9b3,metalness:.96,roughness:.19}),wheels:WheelRig[]=[];
  for(const z of [-1.52,1.52])for(const x of [-.98,.98]){
    const pivot=new THREE.Group();pivot.position.set(x,.43,z);const spin=new THREE.Group();pivot.add(spin);
    const tire=new THREE.Mesh(tireGeo,tireMat);tire.rotation.z=Math.PI/2;tire.castShadow=true;spin.add(tire);
    const rim=new THREE.Mesh(rimGeo,rimMat);rim.rotation.z=Math.PI/2;spin.add(rim);const ring=new THREE.Mesh(ringGeo,rimMat);ring.rotation.y=Math.PI/2;ring.position.x=.18;spin.add(ring);
    const hub=new THREE.Mesh(new THREE.CylinderGeometry(.07,.07,.37,12),trimMat);hub.rotation.z=Math.PI/2;spin.add(hub);
    for(let s=0;s<5;s++){const spoke=new THREE.Mesh(new THREE.BoxGeometry(.045,.3,.045),rimMat);spoke.position.x=.18;spoke.rotation.x=s*TAU/5;spin.add(spoke);}
    group.add(pivot);wheels.push({pivot,spin});
  }
  const headlights:THREE.Light[]=[];for(const x of [-.66,.66]){const beam=new THREE.SpotLight(0xd6edff,34,76,Math.PI/7,.42,1.4);beam.position.set(x,.88,-2.34);beam.target.position.set(x,.18,-18);group.add(beam,beam.target);headlights.push(beam);}
  const underglow=new THREE.PointLight(stats.color,1.6,5,2);underglow.position.y=.06;group.add(underglow);
  if(!muscle){add(new THREE.BoxGeometry(1.62,.08,.22),darkMat,0,1.14,2.06);add(new THREE.BoxGeometry(.12,.3,.12),darkMat,-.58,.98,2.03);add(new THREE.BoxGeometry(.12,.3,.12),darkMat,.58,.98,2.03);}
  else add(new THREE.BoxGeometry(1.78,.06,.12),trimMat,0,.74,2.12);
  return {group,wheels,headlights,brakeMaterial:tailMat};
}

class PlayerCar {
  readonly body:RAPIER.RigidBody;readonly model:THREE.Group;private readonly wheels:WheelRig[];private readonly brakeMaterial:THREE.MeshStandardMaterial;private readonly stats:VehicleStats;private yaw:number;
  private suspension=[.43,.43,.43,.43];nitro=1;speed=0;steering=0;drifting=false;
  constructor(private readonly scene:THREE.Scene,private readonly physics:RAPIER.World,stats:VehicleStats,position:THREE.Vector3,yaw:number){
    this.stats=stats;this.yaw=yaw;const rotation={x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)};
    this.body=physics.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(position.x,.55,position.z).setRotation(rotation).setGravityScale(1).setLinearDamping(.025).setAngularDamping(.75).enabledRotations(false,true,false));
    physics.createCollider(RAPIER.ColliderDesc.cuboid(1.02,.42,2.34).setFriction(.88).setRestitution(.04).setMass(stats.mass),this.body);
    const visual=buildVehicleModel(stats);this.model=visual.group;this.wheels=visual.wheels;this.brakeMaterial=visual.brakeMaterial;scene.add(this.model);this.sync();
  }
  step(dt:number,input:DriverInput,offTrack:boolean):void{
    const rotation=this.body.rotation();this.yaw=2*Math.atan2(rotation.y,rotation.w);const velocity=this.body.linvel(),sin=Math.sin(this.yaw),cos=Math.cos(this.yaw);
    const forwardX=-sin,forwardZ=-cos,rightX=cos,rightZ=-sin;let longitudinal=velocity.x*forwardX+velocity.z*forwardZ,lateral=velocity.x*rightX+velocity.z*rightZ;
    const boosting=input.nitro&&this.nitro>.015&&longitudinal>2,maxSpeed=this.stats.topSpeed+(boosting?15:0);
    if(input.throttle>0)longitudinal+=this.stats.acceleration*input.throttle*(boosting?1.4:1)*dt;
    if(input.brake>0){if(longitudinal>.8)longitudinal-=44*input.brake*dt;else if(longitudinal<-.8)longitudinal+=38*input.brake*dt;else longitudinal-=8*input.brake*dt;}
    if(!input.throttle&&!input.brake)longitudinal*=Math.exp(-this.stats.drag*dt);longitudinal=clamp(longitudinal,-12,maxSpeed);if(offTrack)longitudinal*=Math.exp(-1.15*dt);
    if(boosting)this.nitro=Math.max(0,this.nitro-dt*.28);else this.nitro=Math.min(1,this.nitro+dt*.075);
    this.steering+=(input.steer-this.steering)*(1-Math.exp(-dt*10));const speedRatio=clamp(Math.abs(longitudinal)/32,0,1),maxAngle=this.stats.maxSteeringAngle*(1-speedRatio*.4);
    this.yaw+=steeringYawDelta(this.steering,longitudinal,this.stats.wheelBase,maxAngle,dt)*(.78+this.stats.handling*.12);
    const ns=Math.sin(this.yaw),nc=Math.cos(this.yaw),nextX=-ns*longitudinal+nc*lateral,nextZ=-nc*longitudinal-ns*lateral;
    this.drifting = input.handbrake && Math.abs(lateral) > 3.8 && Math.abs(longitudinal) > 8;
    lateral*=Math.pow(input.handbrake?this.stats.handbrakeGrip:this.stats.grip,dt*60);if(offTrack)lateral*=Math.pow(.86,dt*60);
    const correctedX=-ns*longitudinal+nc*lateral,correctedZ=-nc*longitudinal-ns*lateral;
    const p=this.body.translation(),offsets:[number,number][]=[[-.82,-1.48],[.82,-1.48],[-.82,1.48],[.82,1.48]];let springImpulse=0;
    for(let i=0;i<4;i++){const [lx,lz]=offsets[i]!;const origin={x:p.x+lx*cos+lz*sin,y:p.y+.46,z:p.z-lx*sin+lz*cos};const ray=new RAPIER.Ray(origin,{x:0,y:-1,z:0});
      const hit=this.physics.castRay(ray,1.25,true,undefined,undefined,undefined,this.body);
      if(hit){const compression=clamp(1.1-hit.timeOfImpact,0,.2);springImpulse+=clamp(compression*26000-velocity.y*3200,0,5200)*dt;this.suspension[i]=clamp(.43+compression*.5,.35,.53);}else this.suspension[i]=.43;
    }
    this.body.setRotation({x:0,y:Math.sin(this.yaw/2),z:0,w:Math.cos(this.yaw/2)},true);
    this.body.setLinvel({x:correctedX,y:velocity.y,z:correctedZ},true);if(springImpulse>0)this.body.applyImpulse({x:0,y:springImpulse,z:0},true);
    this.brakeMaterial.emissiveIntensity = input.brake > 0 ? 5.6 : 2.2;
    this.physics.timestep=dt;this.physics.step();const v=this.body.linvel();this.speed=Math.hypot(v.x,v.z);this.sync(dt);
  }
  private sync(dt=0):void{const p=this.body.translation(),q=this.body.rotation();this.model.position.set(p.x,p.y-.55,p.z);this.model.rotation.y=2*Math.atan2(q.y,q.w);
    const v=this.body.linvel(),wheelSpeed=Math.hypot(v.x,v.z);for(let i=0;i<this.wheels.length;i++){const wheel=this.wheels[i]!;wheel.spin.rotation.x-=wheelSpeed*dt/.43;wheel.pivot.position.y=this.suspension[i]!;if(i<2)wheel.pivot.rotation.y=this.steering*this.stats.maxSteeringAngle*.72;}
  }
  get position():THREE.Vector3{const p=this.body.translation();return new THREE.Vector3(p.x,p.y,p.z);}
  get speedMs():number{const v=this.body.linvel();return Math.hypot(v.x,v.z);}
  get heading():number{return this.yaw;}
  dispose():void{this.scene.remove(this.model);disposeSceneObject(this.model);this.physics.removeRigidBody(this.body);}
}
interface Opponent {
  mesh: THREE.Group;
  progress: number;
  pace: number;
  lane: number;
  lap: number;
  wheels: WheelRig[];
}

export class NightlineGame {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(62, 1, 0.1, 1800);
  private readonly track: Track;
  private readonly clock = new THREE.Clock();
  private preview: THREE.Group;
  private previewWheels: WheelRig[];
  private readonly ambient: THREE.HemisphereLight;
  private player?: PlayerCar;
  private opponents: Opponent[] = [];
  private raf = 0;
  private last = 0;
  private accumulator = 0;
  private elapsed = 0;
  private lapStart = 0;
  private bestLap = 0;
  private lastLap = 0;
  private lap = 1;
  private totalLaps = 3;
  private previousProgress = 0.975;
  private nextCheckpoint = 1;
  private countdown = 3.2;
  private mode: "quick" | "time" | "free" = "quick";
  private isPaused = false;
  private cameraMode = 0;
  private quality: Quality;
  private onSnapshot?: (snapshot: GameSnapshot) => void;
  private onFinish?: (result: { position: number; time: number; reward: number; bestLap: number }) => void;
  private onReady?: () => void;
  private onCamera?: (mode: number) => void;
  private readonly stars: THREE.Points;
  private readonly skidMarks: THREE.InstancedMesh;
  private readonly skidDummy = new THREE.Object3D();
  private skidIndex = 0;
  private skidCount = 0;
  private skidTimer = 0;
  private debugPanel?: HTMLOutputElement;
  private debugLast = 0;
  private readonly mobileDevice: boolean;
  private adaptiveScale = 1;
  private frameDurationTotal = 0;
  private frameSamples = 0;
  private slowWindows = 0;
  private fastWindows = 0;
  private disposed = false;
  private contextLost = false;
  private shadowsEnabled = true;
  private onAutoPause?: () => void;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly physics: RAPIER.World,
    quality: Quality,
    previewVehicle: VehicleId = "spectre"
  ) {
    this.quality = quality;
    this.mobileDevice = window.matchMedia("(pointer: coarse)").matches || (navigator.maxTouchPoints ?? 0) > 1;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== "low" && !this.mobileDevice, powerPreference: "high-performance" });
    this.applyRenderQuality();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.background = new THREE.Color(0x090d14);
    this.scene.fog = new THREE.FogExp2(0x111823, 0.00145);
    this.ambient = new THREE.HemisphereLight(0x8caabd, 0x111824, 1.55);
    this.scene.add(this.ambient);
    const moon = new THREE.DirectionalLight(0x8cb9d5, 2.3);
    moon.position.set(-120, 190, 60);
    moon.castShadow = !this.mobileDevice && quality === "high";
    moon.shadow.mapSize.set(1024, 1024);
    this.scene.add(moon);
    const fill = new THREE.PointLight(0x143845, 140, 310, 2);
    fill.position.set(20, 45, -10);
    this.scene.add(fill);
    this.track = new Track(this.scene, physics);
    this.skidMarks = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.22, 0.014, 1.12),
      new THREE.MeshBasicMaterial({ color: 0x070b10, transparent: true, opacity: 0.42, depthWrite: false }),
      220
    );
    this.skidMarks.count = 0;
    this.skidMarks.renderOrder = 2;
    this.scene.add(this.skidMarks);
    if (new URLSearchParams(location.search).get("debug") === "1") {
      this.debugPanel = document.createElement("output");
      this.debugPanel.setAttribute("aria-label", "NYXVELO performance monitor");
      this.debugPanel.style.cssText = "position:fixed;left:10px;top:10px;z-index:200;pointer-events:none;padding:9px 11px;border:1px solid rgba(85,217,232,.45);border-radius:5px;background:rgba(7,12,18,.82);color:#e8f2f5;font:700 10px/1.6 ui-monospace,monospace;white-space:pre;backdrop-filter:blur(8px)";
      (this.canvas.parentElement ?? document.body).append(this.debugPanel);
    }
    const starCount = this.mobileDevice ? 850 : 1800;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      starPositions[i * 3] = (Math.random() - 0.5) * 1200;
      starPositions[i * 3 + 1] = 90 + Math.random() * 300;
      starPositions[i * 3 + 2] = (Math.random() - 0.5) * 1200;
    }
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
    this.stars = new THREE.Points(starGeometry, new THREE.PointsMaterial({ color: 0x89a9bc, size: this.mobileDevice ? 0.65 : 0.8, transparent: true, opacity: 0.65 }));
    this.scene.add(this.stars);
    const previewStats = VEHICLES.find((v) => v.id === previewVehicle) ?? VEHICLES[0]!;
    const preview = buildVehicleModel(previewStats);
    this.preview = preview.group;
    this.previewWheels = preview.wheels;
    this.preview.position.set(0, 0.3, 0);
    this.scene.add(this.preview);
    this.camera.position.set(-18, 9, 17);
    this.camera.lookAt(0, 0, 0);
    this.resize();
    window.addEventListener("resize", this.resize);
    window.addEventListener("orientationchange", this.resize);
    document.addEventListener("visibilitychange", this.onVisibilityChange);
    this.canvas.addEventListener("webglcontextlost", this.onContextLost);
    this.canvas.addEventListener("webglcontextrestored", this.onContextRestored);
    this.raf = requestAnimationFrame(this.render);
  }

  callbacks(options: {
    onSnapshot?: (snapshot: GameSnapshot) => void;
    onFinish?: (result: { position: number; time: number; reward: number; bestLap: number }) => void;
    onReady?: () => void;
    onCamera?: (mode: number) => void;
    onAutoPause?: () => void;
  }): void {
    this.onSnapshot = options.onSnapshot;
    this.onFinish = options.onFinish;
    this.onReady = options.onReady;
    this.onCamera = options.onCamera;
    this.onAutoPause = options.onAutoPause;
  }

  setQuality(quality: Quality, shadows: boolean): void {
    this.quality = quality;
    this.shadowsEnabled = shadows;
    this.applyRenderQuality();
  }

  start(mode: "quick" | "time" | "free", vehicleId: VehicleId): void {
    this.stopRace();
    this.mode = mode;
    this.totalLaps = mode === "quick" ? 3 : mode === "time" ? 1 : 0;
    this.lap = 1;
    this.elapsed = 0;
    this.lapStart = 0;
    this.lastLap = 0;
    this.bestLap = 0;
    this.previousProgress = 0.975;
    this.nextCheckpoint = 1;
    this.countdown = mode === "free" ? 0 : 3.2;
    this.isPaused = false;
    const spawnT = 0.975;
    const point = this.track.point(spawnT);
    const tangent = this.track.tangent(spawnT);
    const yaw = Math.atan2(-tangent.x, -tangent.z);
    const stats = VEHICLES.find((v) => v.id === vehicleId) ?? VEHICLES[0]!;
    this.player = new PlayerCar(this.scene, this.physics, stats, point, yaw);
    this.preview.visible = false;
    this.opponents = [];
    if (mode === "quick") this.spawnOpponents(spawnT);
    this.onReady?.();
  }

  private spawnOpponents(start: number): void {
    const colors = [0x55d9e8, 0xff7048, 0xbbc6d2, 0x8290a3];
    for (let i = 0; i < 4; i++) {
      const stats: VehicleStats = { ...VEHICLES[i % VEHICLES.length]!, color: colors[i]! };
      const model = buildVehicleModel(stats);
      const progress = wrap(start - 0.012 * (i + 1));
      const point = this.track.point(progress);
      const tangent = this.track.tangent(progress);
      model.group.position.set(point.x, 0, point.z);
      model.group.rotation.y = Math.atan2(-tangent.x, -tangent.z);
      this.scene.add(model.group);
      this.opponents.push({ mesh: model.group, progress, pace: 35 + i * 1.9, lane: (i % 2 ? 1 : -1) * (2.6 + Math.floor(i / 2) * 2.6), lap: 1, wheels: model.wheels });
    }
  }

  private stopRace(): void {
    this.player?.dispose();
    this.player = undefined;
    for (const opponent of this.opponents) { this.scene.remove(opponent.mesh); disposeSceneObject(opponent.mesh); }
    this.opponents = [];
  }

  setPreviewVehicle(vehicleId: VehicleId): void {
    if (this.player) return;
    this.scene.remove(this.preview);
    disposeSceneObject(this.preview);
    const next = buildVehicleModel(VEHICLES.find((v) => v.id === vehicleId) ?? VEHICLES[0]!);
    this.preview = next.group;
    this.previewWheels = next.wheels;
    this.preview.position.set(0, 0.3, 0);
    this.scene.add(this.preview);
  }

  stopToMenu(): void {
    this.stopRace();
    this.preview.visible = true;
    this.isPaused = false;
    this.countdown = 0;
    this.camera.position.set(-18, 9, 17);
    this.camera.lookAt(0, 0, 0);
  }

  pause(): void { this.isPaused = true; }
  resume(): void { this.isPaused = false; }
  toggleCamera(): void { this.cameraMode = (this.cameraMode + 1) % 3; this.onCamera?.(this.cameraMode); }
  get paused(): boolean { return this.isPaused; }

  private applyRenderQuality(): void {
    const cap = this.mobileDevice
      ? (this.quality === "high" ? 1.1 : this.quality === "medium" ? 0.9 : 0.72)
      : (this.quality === "high" ? 1.65 : this.quality === "medium" ? 1.3 : 1);
    this.renderer.setPixelRatio(Math.max(0.62, Math.min(window.devicePixelRatio || 1, cap * this.adaptiveScale)));
    this.renderer.shadowMap.enabled = this.shadowsEnabled && !this.mobileDevice && this.quality === "high";
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  private onVisibilityChange = (): void => {
    this.last = 0;
    this.accumulator = 0;
    if (document.hidden) {
      cancelAnimationFrame(this.raf);
      if (this.player && !this.isPaused) {
        this.isPaused = true;
        this.onAutoPause?.();
      }
    } else if (!this.disposed && !this.contextLost) {
      this.raf = requestAnimationFrame(this.render);
    }
  };

  private onContextLost = (event: Event): void => {
    event.preventDefault();
    this.contextLost = true;
    cancelAnimationFrame(this.raf);
    if (this.player && !this.isPaused) {
      this.isPaused = true;
      this.onAutoPause?.();
    }
  };

  private onContextRestored = (): void => {
    this.contextLost = false;
    this.last = 0;
    this.accumulator = 0;
    this.renderer.resetState();
    this.applyRenderQuality();
    if (!this.disposed && !document.hidden) this.raf = requestAnimationFrame(this.render);
  };

  private adaptQuality(dt: number): void {
    this.frameDurationTotal += dt;
    this.frameSamples++;
    if (this.frameDurationTotal < 1) return;
    const average = this.frameDurationTotal / Math.max(1, this.frameSamples);
    this.frameDurationTotal = 0;
    this.frameSamples = 0;
    if (average > 0.024) {
      this.slowWindows++;
      this.fastWindows = 0;
    } else if (average < 0.0165) {
      this.fastWindows++;
      this.slowWindows = 0;
    } else {
      this.slowWindows = 0;
      this.fastWindows = 0;
    }
    if (this.slowWindows >= 2 && this.adaptiveScale > 0.68) {
      this.adaptiveScale = Math.max(0.68, this.adaptiveScale - 0.1);
      this.slowWindows = 0;
      this.applyRenderQuality();
    } else if (this.fastWindows >= 4 && this.adaptiveScale < 1) {
      this.adaptiveScale = Math.min(1, this.adaptiveScale + 0.05);
      this.fastWindows = 0;
      this.applyRenderQuality();
    }
  }

  private resize = (): void => {
    const width = window.visualViewport?.width ?? window.innerWidth;
    const height = window.visualViewport?.height ?? window.innerHeight;
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  };

  private render = (time: number): void => {
    if (this.disposed || this.contextLost || document.hidden) return;
    this.raf = requestAnimationFrame(this.render);
    const dt = Math.min((time - (this.last || time)) / 1000, 0.05);
    this.last = time;
    this.adaptQuality(dt);
    if (!this.isPaused) {
      this.accumulator = Math.min(this.accumulator + dt, 3 / 60);
      const fixed = 1 / 60;
      let steps = 0;
      while (this.accumulator >= fixed && steps < 3) {
        this.update(fixed);
        this.accumulator -= fixed;
        steps++;
      }
    }
    if (!this.player) {
      const t = time * 0.00013;
      this.preview.rotation.y = Math.sin(t) * 0.13;
      this.preview.position.y = 0.3 + Math.sin(time * 0.001) * 0.035;
      for (const wheel of this.previewWheels) wheel.spin.rotation.x -= dt * 0.4;
      const p = new THREE.Vector3(-19 + Math.sin(t) * 3, 8, 16 + Math.cos(t) * 2);
      this.camera.position.lerp(p, 0.025);
      this.camera.lookAt(0, 0.2, 0);
    }
    this.renderer.render(this.scene, this.camera);
    this.updateDebugPanel(time, dt);
  };

  private addSkidMarks(): void {
    if (!this.player) return;
    const p = this.player.position;
    const yaw = this.player.heading;
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    for (const side of [-1, 1]) {
      this.skidDummy.position.set(p.x + side * 0.78 * cos + 1.46 * sin, 0.035, p.z - side * 0.78 * sin + 1.46 * cos);
      this.skidDummy.rotation.set(0, yaw, 0);
      this.skidDummy.scale.set(1, 1, 0.9);
      this.skidDummy.updateMatrix();
      this.skidMarks.setMatrixAt(this.skidIndex, this.skidDummy.matrix);
      this.skidIndex = (this.skidIndex + 1) % this.skidMarks.instanceMatrix.count;
      this.skidCount = Math.min(this.skidMarks.instanceMatrix.count, this.skidCount + 1);
    }
    this.skidMarks.count = this.skidCount;
    this.skidMarks.instanceMatrix.needsUpdate = true;
  }

  private updateDebugPanel(time: number, dt: number): void {
    if (!this.debugPanel || time - this.debugLast < 250) return;
    this.debugLast = time;
    const render = this.renderer.info.render;
    this.debugPanel.textContent = [
      `FPS   ${Math.round(1 / Math.max(dt, 0.001))}`,
      `FRAME ${(dt * 1000).toFixed(1)} ms`,
      `DRAW  ${render.calls}`,
      `TRIS  ${render.triangles.toLocaleString()}`,
      `TIER  ${this.quality.toUpperCase()} / ${Math.round(this.adaptiveScale * 100)}%`
    ].join("\n");
  }

  private update(dt: number): void {
    if (!this.player) return;
    if (this.countdown > 0) {
      this.countdown = Math.max(0, this.countdown - dt);
      if (this.countdown === 0) this.lapStart = 0;
    } else {
      this.elapsed += dt;
    }
    this.updateOpponents(dt);
    const position = this.player.position;
    const nearest = this.track.nearest(position);
    const offTrack = nearest.distance > ROAD_WIDTH / 2 - 1.15;
    const input = this.countdown > 0 ? { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false } : this.readControls();
    this.player.step(dt, input, offTrack);
    if (this.player.drifting) {
      this.skidTimer += dt;
      if (this.skidTimer >= 0.08) { this.addSkidMarks(); this.skidTimer = 0; }
    } else this.skidTimer = 0;
    if (this.countdown <= 0 && this.mode !== "free") this.updateLap(nearest.progress);
    this.updateCamera(dt);
    this.emitSnapshot(nearest.progress);
  }

  private readControls(): DriverInput {
    return this.controls?.() ?? { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };
  }
  private controls?: () => DriverInput;
  setControls(read: () => DriverInput): void { this.controls = read; }

  private updateOpponents(dt: number): void {
    for (const opponent of this.opponents) {
      const previous = opponent.progress;
      opponent.progress = wrap(opponent.progress + (opponent.pace / this.track.length) * dt);
      if (previous > 0.9 && opponent.progress < 0.1) opponent.lap++;
      const point = this.track.point(opponent.progress);
      const tangent = this.track.tangent(opponent.progress);
      const normal = new THREE.Vector3(-tangent.z, 0, tangent.x);
      opponent.mesh.position.copy(point).addScaledVector(normal, opponent.lane);
      opponent.mesh.rotation.y = Math.atan2(-tangent.x, -tangent.z);
      for (const wheel of opponent.wheels) wheel.spin.rotation.x -= (opponent.pace * dt) / 0.43;
    }
  }

  private updateLap(progress: number): void {
    const checkpoint = [0.25, 0.5, 0.75][this.nextCheckpoint - 1];
    if (checkpoint !== undefined && this.previousProgress < checkpoint && progress >= checkpoint) this.nextCheckpoint++;
    if (this.previousProgress > 0.9 && progress < 0.1 && this.nextCheckpoint >= 4) {
      const lapTime = this.elapsed - this.lapStart;
      this.lastLap = lapTime;
      if (!this.bestLap || lapTime < this.bestLap) this.bestLap = lapTime;
      this.lapStart = this.elapsed;
      this.lap++;
      this.nextCheckpoint = 1;
      if (this.lap > this.totalLaps) {
        const standings = this.getPosition(progress);
        this.onFinish?.({ position: standings, time: this.elapsed, reward: Math.max(150, 650 - (standings - 1) * 100), bestLap: this.bestLap });
        this.pause();
      }
    }
    this.previousProgress = progress;
  }

  private getPosition(playerProgress: number): number {
    if (this.mode !== "quick") return 1;
    const playerScore = (this.lap - 1) + playerProgress;
    return 1 + this.opponents.filter((opponent) => (opponent.lap - 1 + opponent.progress) > playerScore).length;
  }

  private updateCamera(dt: number): void {
    if (!this.player) return;
    const position = this.player.position;
    const forward = new THREE.Vector3(-Math.sin(this.player.heading), 0, -Math.cos(this.player.heading));
    const speed = this.player.speedMs;
    let target: THREE.Vector3;
    if (this.cameraMode === 1) {
      target = position.clone().add(new THREE.Vector3(0, 2.5, 0)).addScaledVector(forward, -5);
      this.camera.fov = 74;
    } else if (this.cameraMode === 2) {
      target = position.clone().add(new THREE.Vector3(0, 10, 0)).addScaledVector(forward, -2);
      this.camera.fov = 64;
    } else {
      target = position.clone().add(new THREE.Vector3(0, 5.2 + speed * 0.018, 0)).addScaledVector(forward, -10.5 - speed * 0.07);
      this.camera.fov = 60 + clamp(speed / 76, 0, 1) * 12;
    }
    this.camera.updateProjectionMatrix();
    this.camera.position.lerp(target, 1 - Math.exp(-dt * 4.8));
    const look = position.clone().addScaledVector(forward, 5 + speed * 0.08).add(new THREE.Vector3(0, 1.15, 0));
    this.camera.lookAt(look);
  }

  private emitSnapshot(progress: number): void {
    if (!this.player) return;
    const speed = this.player.speedMs * 3.6;
    const gear = speed < 1 ? 1 : clamp(1 + (speed > 36 ? Math.floor((speed - 36) / 34) : 0), 1, 7);
    this.onSnapshot?.({
      speed: Math.round(speed),
      rpm: Math.round(900 + clamp((speed - (gear - 1) * 34) / 34, 0, 1) * 6900),
      gear,
      lap: this.lap,
      totalLaps: this.totalLaps,
      position: this.getPosition(progress),
      timer: this.elapsed - this.lapStart,
      bestLap: this.bestLap,
      progress: progress * 100,
      countdown: this.countdown,
      nitro: this.player.nitro,
      mode: this.mode,
      drifting: this.player.drifting
    });
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.resize);
    window.removeEventListener("orientationchange", this.resize);
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
    this.canvas.removeEventListener("webglcontextlost", this.onContextLost);
    this.canvas.removeEventListener("webglcontextrestored", this.onContextRestored);
    this.stopRace();
    disposeSceneObject(this.scene);
    this.debugPanel?.remove();
    this.renderer.dispose();
  }
}