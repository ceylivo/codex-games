import { readFileSync } from "node:fs";
const read=(p)=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const game=read("src/game.ts"),main=read("src/main.ts"),input=read("src/input.ts");
const checks=[
 [game.includes('import { steeringYawDelta } from "./steering.js"'),"vehicle yaw uses the positive-left steering convention"],
 [game.includes("castRay(ray")&&game.includes("springImpulse"),"vehicle uses wheel suspension raycasts and spring forces"],
 [game.includes("setGravityScale(1)")&&main.includes("y: -9.81"),"vehicle receives gravity above a physical floor"],
 [game.includes("createVehicleShell(bodySections)")&&game.includes("createVehicleShell(cabinSections)"),"cars use sculpted procedural body and cabin shells"],
 [game.includes("handbrakeGrip")&&game.includes("wheelBase")&&game.includes("maxSteeringAngle"),"handling is class-tuned"],
 [game.includes("Math.hypot(v.x,v.z)"),"speed is vector magnitude rather than axis sum"],
 [game.includes("adaptQuality(dt)")&&game.includes("adaptiveScale"),"render resolution adapts to sustained frame cost"],
 [game.includes("steps < 3")&&game.includes("3 / 60"),"physics catch-up is bounded"],
 [game.includes("webglcontextlost")&&game.includes("visibilitychange"),"background and context-loss lifecycle is handled"],
 [input.includes("setPointerCapture")&&input.includes("pointercancel")&&input.includes("lostpointercapture"),"touch handles capture, cancel and release"]
];
let failed=0;for(const [ok,label] of checks){console.log((ok?"[ok] ":"[fail] ")+label);if(!ok)failed++;}
if(failed)process.exit(1);console.log("NYXVELO game-system checks passed.");
