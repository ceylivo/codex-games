import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import type { DriverInput } from "./input";
import type { Quality, VehicleId } from "./storage";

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
}

export interface VehicleStats {
  id: VehicleId;
  name: string;
  className: string;
  topSpeed: number;
  acceleration: number;
  handling: number;
  grip: number;
  mass: number;
  color: number;
}

export const VEHICLES: VehicleStats[] = [
  { id: "spectre", name: "SPECTRE R", className: "SPORT", topSpeed: 66, acceleration: 24, handling: 1.9, grip: 0.91, mass: 1380, color: 0x9db7bd },
  { id: "vandal", name: "VANDAL GT", className: "MUSCLE", topSpeed: 61, acceleration: 28, handling: 1.45, grip: 0.83, mass: 1650, color: 0xd14b36 },
  { id: "aether", name: "AETHER X", className: "HYPER", topSpeed: 76, acceleration: 27, handling: 1.72, grip: 0.89, mass: 1290, color: 0x9ebd58 }
];

const ROAD_WIDTH = 24;
const TAU = Math.PI * 2;
const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));
const wrap = (value: number): number => ((value % 1) + 1) % 1;

function makeMaterial(color: number, roughness = 0.55, metalness = 0.12): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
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
    const asphalt = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0x202a32, roughness: 0.94, metalness: 0.04 }));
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

    const roadLights = new THREE.Group();
    const poleGeometry = new THREE.CylinderGeometry(0.12, 0.18, 10, 8);
    const poleMaterial = makeMaterial(0x25323a, 0.8, 0.6);
    const lightGeometry = new THREE.BoxGeometry(1.8, 0.16, 0.42);
    const lightMaterial = new THREE.MeshStandardMaterial({ color: 0xb6c9d2, emissive: 0x8ab8d0, emissiveIntensity: 1.6 });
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
        const lamp = new THREE.Mesh(lightGeometry, lightMaterial);
        lamp.position.set(-side * 0.65, 4, 0);
        const glow = new THREE.PointLight(0x81b8dc, 30, 35, 2);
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
    const buildingGeo = new THREE.BoxGeometry(1, 1, 1);
    const buildingMat = new THREE.MeshStandardMaterial({ color: 0x111f2c, roughness: 0.76, metalness: 0.25 });
    const buildings = new THREE.InstancedMesh(buildingGeo, buildingMat, 160);
    buildings.castShadow = true;
    const windowGeo = new THREE.BoxGeometry(0.42, 0.32, 0.035);
    const windowMat = new THREE.MeshStandardMaterial({ color: 0x9cc5d5, emissive: 0x416f87, emissiveIntensity: 1.2, roughness: 0.4 });
    const windows = new THREE.InstancedMesh(windowGeo, windowMat, 480);
    const dummy = new THREE.Object3D();
    let wi = 0;
    for (let i = 0; i < 160; i++) {
      const t = wrap(i * 0.00625 + 0.001);
      const point = this.point(t);
      const tangent = this.tangent(t);
      const normal = new THREE.Vector3(-tangent.z, 0, tangent.x);
      const side = i % 2 ? 1 : -1;
      const height = 10 + ((i * 37) % 22);
      const width = 8 + ((i * 19) % 12);
      const depth = 8 + ((i * 13) % 14);
      const center = point.clone().addScaledVector(normal, side * (28 + (i % 5) * 7)).addScaledVector(tangent, ((i * 11) % 19) - 9);
      dummy.position.set(center.x, height / 2 - 0.1, center.z);
      dummy.rotation.set(0, Math.atan2(-tangent.x, -tangent.z) + ((i % 3) - 1) * 0.12, 0);
      dummy.scale.set(width, height, depth);
      dummy.updateMatrix();
      buildings.setMatrixAt(i, dummy.matrix);
      const rows = Math.min(5, Math.floor(height / 4));
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < 3; col++) {
          if (wi >= windows.count) break;
          const localX = (col - 1) * width * 0.27;
          const localY = 2 + row * 2.7;
          dummy.position.set(center.x, localY, center.z);
          dummy.rotation.set(0, Math.atan2(-tangent.x, -tangent.z), 0);
          const offset = new THREE.Vector3(localX, 0, side * (depth / 2 + 0.06)).applyAxisAngle(new THREE.Vector3(0, 1, 0), dummy.rotation.y);
          dummy.position.add(offset);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          windows.setMatrixAt(wi++, dummy.matrix);
        }
      }
    }
    buildings.instanceMatrix.needsUpdate = true;
    windows.count = wi;
    windows.instanceMatrix.needsUpdate = true;
    this.scene.add(buildings, windows);
    const skyline = new THREE.Group();
    const towerGeo = new THREE.BoxGeometry(1, 1, 1);
    const towerMat = makeMaterial(0x0c1621, 0.9, 0.2);
    for (let i = 0; i < 35; i++) {
      const mesh = new THREE.Mesh(towerGeo, towerMat);
      const angle = i * TAU / 35;
      const radius = 320 + (i % 4) * 36;
      const h = 35 + (i * 17) % 95;
      mesh.position.set(Math.cos(angle) * radius, h / 2 - 0.1, Math.sin(angle) * radius);
      mesh.scale.set(22 + (i % 3) * 12, h, 20 + (i % 4) * 8);
      skyline.add(mesh);
    }
    this.scene.add(skyline);
  }
}

function buildVehicleModel(stats: VehicleStats): { group: THREE.Group; wheels: THREE.Mesh[]; headlights: THREE.Light[] } {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshPhysicalMaterial({ color: stats.color, metalness: 0.78, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.12 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x09111a, metalness: 0.55, roughness: 0.24 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x152a37, metalness: 0.4, roughness: 0.1, transmission: 0.05, clearcoat: 1 });
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xe3f5ff, emissive: 0x9ccfff, emissiveIntensity: 3 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xff394b, emissive: 0xb90024, emissiveIntensity: 3 });
  const addBox = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, groupRef = group): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    groupRef.add(mesh);
    return mesh;
  };
  addBox(2.05, 0.48, 4.65, bodyMat, 0, 0.68, 0);
  addBox(1.82, 0.28, 1.24, bodyMat, 0, 0.86, -1.5);
  addBox(1.72, 0.22, 1.04, bodyMat, 0, 0.85, 1.48);
  addBox(1.55, 0.72, 2.04, glassMat, 0, 1.17, 0.03);
  addBox(1.7, 0.12, 1.1, darkMat, 0, 1.48, 0.07);
  addBox(1.86, 0.12, 0.16, darkMat, 0, 0.4, -2.28);
  addBox(1.86, 0.12, 0.16, darkMat, 0, 0.4, 2.28);
  addBox(0.28, 0.13, 0.08, lightMat, -0.68, 0.78, -2.36);
  addBox(0.28, 0.13, 0.08, lightMat, 0.68, 0.78, -2.36);
  addBox(0.48, 0.11, 0.07, redMat, -0.63, 0.79, 2.36);
  addBox(0.48, 0.11, 0.07, redMat, 0.63, 0.79, 2.36);
  addBox(0.16, 0.13, 0.65, darkMat, -0.98, 0.85, 0.1);
  addBox(0.16, 0.13, 0.65, darkMat, 0.98, 0.85, 0.1);
  if (stats.id !== "vandal") {
    addBox(1.7, 0.12, 0.42, darkMat, 0, 1.28, 2.12);
    addBox(0.16, 0.34, 0.14, darkMat, -0.64, 1.48, 2.12);
    addBox(0.16, 0.34, 0.14, darkMat, 0.64, 1.48, 2.12);
  }
  const wheelGeo = new THREE.CylinderGeometry(0.43, 0.43, 0.34, 24);
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x080b0f, roughness: 0.92 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x82929d, metalness: 0.94, roughness: 0.2 });
  const wheels: THREE.Mesh[] = [];
  for (const z of [-1.52, 1.52]) {
    for (const x of [-1.02, 1.02]) {
      const wheel = new THREE.Mesh(wheelGeo, tireMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x, 0.43, z);
      wheel.castShadow = true;
      group.add(wheel);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.35, 16), rimMat);
      rim.rotation.z = Math.PI / 2;
      rim.position.copy(wheel.position);
      group.add(rim);
      wheels.push(wheel);
    }
  }
  const headlights: THREE.Light[] = [];
  for (const x of [-0.68, 0.68]) {
    const beam = new THREE.SpotLight(0xd6edff, 46, 78, Math.PI / 7, 0.38, 1.5);
    beam.position.set(x, 0.92, -2.22);
    beam.target.position.set(x, 0.2, -18);
    group.add(beam, beam.target);
    headlights.push(beam);
  }
  const underglow = new THREE.PointLight(stats.color, 2.4, 6, 2);
  underglow.position.y = 0.08;
  group.add(underglow);
  return { group, wheels, headlights };
}

class PlayerCar {
  readonly body: RAPIER.RigidBody;
  readonly model: THREE.Group;
  private readonly wheels: THREE.Mesh[];
  private readonly stats: VehicleStats;
  private yaw: number;
  nitro = 1;
  speed = 0;
  steering = 0;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly physics: RAPIER.World,
    stats: VehicleStats,
    position: THREE.Vector3,
    yaw: number
  ) {
    this.stats = stats;
    this.yaw = yaw;
    const rotation = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
    this.body = physics.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(position.x, 0.55, position.z)
      .setRotation(rotation).setGravityScale(0).setLinearDamping(0.04).setAngularDamping(0.8)
      .enabledRotations(false, true, false));
    physics.createCollider(RAPIER.ColliderDesc.cuboid(1.05, 0.48, 2.3)
      .setFriction(0.7).setRestitution(0.08).setMass(stats.mass), this.body);
    const visual = buildVehicleModel(stats);
    this.model = visual.group;
    this.wheels = visual.wheels;
    scene.add(this.model);
    this.sync();
  }

  step(dt: number, input: DriverInput, offTrack: boolean): void {
    const rotation = this.body.rotation();
    this.yaw = 2 * Math.atan2(rotation.y, rotation.w);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    const velocity = this.body.linvel();
    const current = new THREE.Vector3(velocity.x, 0, velocity.z);
    let longitudinal = current.dot(forward);

    const boost = input.nitro && this.nitro > 0.015 && longitudinal > 2;
    const maxSpeed = this.stats.topSpeed + (boost ? 15 : 0);
    if (input.throttle > 0) longitudinal += this.stats.acceleration * input.throttle * (boost ? 1.5 : 1) * dt;
    if (input.brake > 0) {
      if (longitudinal > 1) longitudinal -= 47 * input.brake * dt;
      else longitudinal -= 15 * input.brake * dt;
    }
    if (!input.throttle && !input.brake) longitudinal *= Math.pow(0.985, dt * 60);
    longitudinal = clamp(longitudinal, -13, maxSpeed);
    if (offTrack) longitudinal *= Math.pow(0.962, dt * 60);
    if (boost) this.nitro = Math.max(0, this.nitro - dt * 0.28);
    else this.nitro = Math.min(1, this.nitro + dt * 0.075);

    const speedFactor = clamp(Math.abs(longitudinal) / 34, 0.12, 1);
    const steeringTarget = input.steer;
    this.steering += (steeringTarget - this.steering) * Math.min(1, dt * 8);
    const handbrakeGrip = input.handbrake ? 0.84 : this.stats.grip;
    this.yaw += this.steering * this.stats.handling * speedFactor * (longitudinal >= 0 ? 1 : -1) * dt;
    const newForward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const lateral = current.clone().addScaledVector(forward, -current.dot(forward));
    const lateralRetention = Math.pow(input.handbrake ? 0.965 : handbrakeGrip, dt * 60);
    const nextVelocity = newForward.multiplyScalar(longitudinal).addScaledVector(lateral, lateralRetention);
    this.body.setRotation({ x: 0, y: Math.sin(this.yaw / 2), z: 0, w: Math.cos(this.yaw / 2) }, true);
    this.body.setLinvel({ x: nextVelocity.x, y: 0, z: nextVelocity.z }, true);
    this.physics.timestep = dt;
    this.physics.step();
    this.speed = Math.abs(this.body.linvel().z) + Math.abs(this.body.linvel().x);
    this.sync(dt);
  }

  private sync(dt = 0): void {
    const position = this.body.translation();
    const rotation = this.body.rotation();
    this.model.position.set(position.x, 0, position.z);
    this.model.rotation.y = 2 * Math.atan2(rotation.y, rotation.w);
    const wheelSpeed = this.body.linvel();
    const speed = Math.hypot(wheelSpeed.x, wheelSpeed.z);
    for (let i = 0; i < this.wheels.length; i++) {
      const wheel = this.wheels[i]!;
      wheel.rotation.x -= speed * dt / 0.43;
      if (i < 2) wheel.rotation.y = -this.steering * 0.32;
    }
  }

  get position(): THREE.Vector3 {
    const p = this.body.translation();
    return new THREE.Vector3(p.x, p.y, p.z);
  }

  get speedMs(): number {
    const v = this.body.linvel();
    return Math.hypot(v.x, v.z);
  }

  get heading(): number { return this.yaw; }

  dispose(): void {
    this.scene.remove(this.model);
    this.physics.removeRigidBody(this.body);
  }
}

interface Opponent {
  mesh: THREE.Group;
  progress: number;
  pace: number;
  lane: number;
  lap: number;
  wheels: THREE.Mesh[];
}

export class NightlineGame {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(62, 1, 0.1, 1800);
  private readonly track: Track;
  private readonly clock = new THREE.Clock();
  private preview: THREE.Group;
  private previewWheels: THREE.Mesh[];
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

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly physics: RAPIER.World,
    quality: Quality,
    previewVehicle: VehicleId = "spectre"
  ) {
    this.quality = quality;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== "low", powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === "high" ? 1.8 : 1.2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = quality === "high";
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.background = new THREE.Color(0x050a12);
    this.scene.fog = new THREE.FogExp2(0x07111e, 0.00145);
    this.ambient = new THREE.HemisphereLight(0x8caabd, 0x111824, 1.55);
    this.scene.add(this.ambient);
    const moon = new THREE.DirectionalLight(0x8cb9d5, 2.3);
    moon.position.set(-120, 190, 60);
    moon.castShadow = quality === "high";
    moon.shadow.mapSize.set(1024, 1024);
    this.scene.add(moon);
    const fill = new THREE.PointLight(0x194b75, 140, 310, 2);
    fill.position.set(20, 45, -10);
    this.scene.add(fill);
    this.track = new Track(this.scene, physics);
    const starPositions = new Float32Array(1800 * 3);
    for (let i = 0; i < 1800; i++) {
      starPositions[i * 3] = (Math.random() - 0.5) * 1200;
      starPositions[i * 3 + 1] = 90 + Math.random() * 300;
      starPositions[i * 3 + 2] = (Math.random() - 0.5) * 1200;
    }
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
    this.stars = new THREE.Points(starGeometry, new THREE.PointsMaterial({ color: 0x89a9bc, size: 0.8, transparent: true, opacity: 0.65 }));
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
    this.raf = requestAnimationFrame(this.render);
  }

  callbacks(options: {
    onSnapshot?: (snapshot: GameSnapshot) => void;
    onFinish?: (result: { position: number; time: number; reward: number; bestLap: number }) => void;
    onReady?: () => void;
    onCamera?: (mode: number) => void;
  }): void {
    this.onSnapshot = options.onSnapshot;
    this.onFinish = options.onFinish;
    this.onReady = options.onReady;
    this.onCamera = options.onCamera;
  }

  setQuality(quality: Quality, shadows: boolean): void {
    this.quality = quality;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === "high" ? 1.8 : quality === "medium" ? 1.35 : 1));
    this.renderer.shadowMap.enabled = shadows && quality === "high";
    this.renderer.setSize(window.innerWidth, window.innerHeight);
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
    const colors = [0x397c95, 0xb14c48, 0xd1a64a, 0x7870a5];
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
    for (const opponent of this.opponents) this.scene.remove(opponent.mesh);
    this.opponents = [];
  }

  setPreviewVehicle(vehicleId: VehicleId): void {
    if (this.player) return;
    this.scene.remove(this.preview);
    this.preview.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => material.dispose());
      }
    });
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

  private resize = (): void => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private render = (time: number): void => {
    this.raf = requestAnimationFrame(this.render);
    const dt = Math.min((time - (this.last || time)) / 1000, 0.05);
    this.last = time;
    if (!this.isPaused) {
      this.accumulator += dt;
      const fixed = 1 / 60;
      while (this.accumulator >= fixed) {
        this.update(fixed);
        this.accumulator -= fixed;
      }
    }
    if (!this.player) {
      const t = time * 0.00013;
      this.preview.rotation.y = Math.sin(t) * 0.13;
      this.preview.position.y = 0.3 + Math.sin(time * 0.001) * 0.035;
      for (const wheel of this.previewWheels) wheel.rotation.x -= dt * 0.4;
      const p = new THREE.Vector3(-19 + Math.sin(t) * 3, 8, 16 + Math.cos(t) * 2);
      this.camera.position.lerp(p, 0.025);
      this.camera.lookAt(0, 0.2, 0);
    }
    this.renderer.render(this.scene, this.camera);
  };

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
      for (const wheel of opponent.wheels) wheel.rotation.x -= (opponent.pace * dt) / 0.43;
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
    const gear = speed < 1 ? 1 : clamp(Math.floor(speed / 42) + 1, 1, 7);
    this.onSnapshot?.({
      speed: Math.round(speed),
      rpm: Math.round(900 + Math.min(speed / 255, 1) * 6900),
      gear,
      lap: this.lap,
      totalLaps: this.totalLaps,
      position: this.getPosition(progress),
      timer: this.elapsed - this.lapStart,
      bestLap: this.bestLap,
      progress: progress * 100,
      countdown: this.countdown,
      nitro: this.player.nitro,
      mode: this.mode
    });
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.resize);
    this.stopRace();
    this.renderer.dispose();
  }
}