/**
 * Solarium browser numerical engine.
 *
 * TypeScript port of the deterministic N-body core. SI units throughout.
 * This module intentionally has no DOM or Three.js dependencies so it can
 * be tested independently and later moved to a Web Worker.
 */
export type Vec3 = readonly [number, number, number];
export type IntegratorName = "Velocity Verlet" | "RK4" | "Dormand-Prince RK45";

export interface J2Parameters {
  mu: number;
  equatorialRadius: number;
  j2: number;
  spinAxis: Vec3;
}
export interface Body {
  id: string;
  mass: number;
  radius: number;
  position: Vec3;
  velocity: Vec3;
  acceleration: Vec3;
  previousAcceleration: Vec3;
  color: string;
  j2?: J2Parameters;
}
export interface Diagnostics {
  kineticEnergy: number;
  potentialEnergy: number;
  totalEnergy: number;
  angularMomentum: Vec3;
  relativeEnergyDrift: number;
}
export interface StepResult {
  accepted: boolean;
  nextStep: number;
  normalizedError: number;
}
export const G = 6.67430e-11;
export const AU = 149_597_870_700;

const add = (a: Vec3, b: Vec3): Vec3 => [a[0]+b[0], a[1]+b[1], a[2]+b[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
const mul = (a: Vec3, s: number): Vec3 => [a[0]*s, a[1]*s, a[2]*s];
const dot = (a: Vec3, b: Vec3): number => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm2 = (a: Vec3): number => dot(a,a);
const norm = (a: Vec3): number => Math.sqrt(norm2(a));
const zero = (): Vec3 => [0,0,0];
const finiteVec = (v: Vec3): boolean => v.every(Number.isFinite);

export function j2Acceleration(r: Vec3, p: J2Parameters): Vec3 {
  const axisLength = norm(p.spinAxis);
  const r2 = norm2(r);
  if (!(p.mu > 0 && p.equatorialRadius > 0 && axisLength > 0 && r2 > 0) ||
      ![p.mu,p.equatorialRadius,p.j2,...r,...p.spinAxis].every(Number.isFinite) ||
      Math.abs(axisLength-1)>1e-10) throw new Error("Invalid J2 model or state");
  const projection = dot(r,p.spinAxis);
  const scale = 1.5*p.j2*p.mu*p.equatorialRadius**2/(r2*r2*Math.sqrt(r2));
  const shape = 5*projection*projection/r2-1;
  const result = mul(sub(mul(r,shape),mul(p.spinAxis,2*projection)),scale);
  if (!finiteVec(result)) throw new Error("J2 acceleration is non-finite");
  return result;
}

export class NBodySolver {
  constructor(private readonly minimumDistanceM = 1e6) {}
  accelerations(bodies: readonly Body[]): Vec3[] {
    const result = bodies.map(() => zero());
    for (let target=0; target<bodies.length; target++) {
      for (let source=0; source<bodies.length; source++) {
        if (target===source) continue;
        const s=bodies[source], t=bodies[target];
        const d=sub(s.position,t.position), d2=norm2(d);
        if (d2>=this.minimumDistanceM**2) {
          result[target]=add(result[target],mul(d,G*s.mass/(d2*Math.sqrt(d2))));
        }
        if (s.j2 && d2>=1e12 && s.mass>0) {
          const perturbation=j2Acceleration(sub(t.position,s.position),s.j2);
          result[target]=add(result[target],perturbation);
          result[source]=sub(result[source],mul(perturbation,t.mass/s.mass));
        }
      }
    }
    return result;
  }
  refresh(bodies: Body[]): void {
    const a=this.accelerations(bodies);
    bodies.forEach((b,i)=>{b.acceleration=a[i];});
  }
}

export function diagnostics(bodies: readonly Body[], initialEnergy?: number): Diagnostics {
  let kineticEnergy=0, potentialEnergy=0;
  let angularMomentum: Vec3=zero();
  for (const b of bodies) {
    kineticEnergy += 0.5*b.mass*norm2(b.velocity);
    angularMomentum=add(angularMomentum,mul(cross(b.position,b.velocity),b.mass));
  }
  for(let i=0;i<bodies.length;i++) for(let j=i+1;j<bodies.length;j++) {
    const distance=norm(sub(bodies[j].position,bodies[i].position));
    if(distance>0) potentialEnergy-=G*bodies[i].mass*bodies[j].mass/distance;
  }
  const totalEnergy=kineticEnergy+potentialEnergy;
  return {kineticEnergy,potentialEnergy,totalEnergy,angularMomentum,
    relativeEnergyDrift: initialEnergy && initialEnergy!==0 ? Math.abs((totalEnergy-initialEnergy)/initialEnergy):0};
}

type Derivative={p:Vec3;v:Vec3};
const snapshot=(b:readonly Body[])=>({p:b.map(x=>x.position),v:b.map(x=>x.velocity)});
function evaluate(solver:NBodySolver,bodies:Body[]):Derivative[] {
  solver.refresh(bodies);
  return bodies.map(b=>({p:b.velocity,v:b.acceleration}));
}
function stage(b:Body[],base:{p:Vec3[];v:Vec3[]},ks:Derivative[][],coeff:number[],h:number) {
  b.forEach((body,i)=>{
    let dp=zero(),dv=zero();
    ks.forEach((k,j)=>{dp=add(dp,mul(k[i].p,coeff[j]));dv=add(dv,mul(k[i].v,coeff[j]));});
    body.position=add(base.p[i],mul(dp,h)); body.velocity=add(base.v[i],mul(dv,h));
  });
}
function weighted(base:{p:Vec3[];v:Vec3[]},ks:Derivative[][],coeff:number[],h:number) {
  return base.p.map((p,i)=>{
    let dp=zero(),dv=zero();
    ks.forEach((k,j)=>{dp=add(dp,mul(k[i].p,coeff[j]));dv=add(dv,mul(k[i].v,coeff[j]));});
    return {p:add(p,mul(dp,h)),v:add(base.v[i],mul(dv,h))};
  });
}
function restore(b:Body[],state:{p:Vec3[];v:Vec3[]}) {
  b.forEach((x,i)=>{x.position=state.p[i];x.velocity=state.v[i];});
}

export class NumericalEngine {
  readonly solver=new NBodySolver();
  readonly bodies: Body[];
  elapsedSeconds=0;
  acceptedSteps=0;
  rejectedSteps=0;
  lastError=0;
  private initialEnergy=0;
  private adaptiveStep=1800;
  constructor(bodies:Body[]) {
    this.bodies=bodies.map(b=>({...b,position:[...b.position] as Vec3,velocity:[...b.velocity] as Vec3,acceleration:zero(),previousAcceleration:zero()}));
    this.solver.refresh(this.bodies);
    this.initialEnergy=diagnostics(this.bodies).totalEnergy;
  }
  get state():Diagnostics { return diagnostics(this.bodies,this.initialEnergy); }
  resetClock():void {this.elapsedSeconds=0;this.acceptedSteps=0;this.rejectedSteps=0;}
  step(dt:number,integrator:IntegratorName):StepResult {
    if(!(dt>0) || !Number.isFinite(dt)) throw new Error("Timestep must be finite and positive");
    if(integrator==="Velocity Verlet") this.verlet(dt);
    else if(integrator==="RK4") this.rk4(dt);
    else return this.rk45Adaptive(dt);
    this.elapsedSeconds+=dt; this.acceptedSteps++;
    return {accepted:true,nextStep:dt,normalizedError:0};
  }
  private verlet(h:number) {
    for(const b of this.bodies) {
      b.previousAcceleration=b.acceleration;
      b.position=add(add(b.position,mul(b.velocity,h)),mul(b.acceleration,0.5*h*h));
    }
    this.solver.refresh(this.bodies);
    for(const b of this.bodies) b.velocity=add(b.velocity,mul(add(b.previousAcceleration,b.acceleration),0.5*h));
  }
  private rk4(h:number) {
    const base=snapshot(this.bodies);
    const k1=evaluate(this.solver,this.bodies);
    stage(this.bodies,base,[k1],[0.5],h);
    const k2=evaluate(this.solver,this.bodies);
    stage(this.bodies,base,[k2],[0.5],h);
    const k3=evaluate(this.solver,this.bodies);
    stage(this.bodies,base,[k3],[1],h);
    const k4=evaluate(this.solver,this.bodies);
    const out=weighted(base,[k1,k2,k3,k4],[1/6,1/3,1/3,1/6],h);
    this.bodies.forEach((b,i)=>{b.position=out[i].p;b.velocity=out[i].v;});
    this.solver.refresh(this.bodies);
  }
  private rk45Adaptive(requested:number):StepResult {
    const h=Math.min(requested,this.adaptiveStep), base=snapshot(this.bodies);
    const k1=evaluate(this.solver,this.bodies);
    stage(this.bodies,base,[k1],[1/5],h); const k2=evaluate(this.solver,this.bodies);
    stage(this.bodies,base,[k1,k2],[3/40,9/40],h); const k3=evaluate(this.solver,this.bodies);
    stage(this.bodies,base,[k1,k2,k3],[44/45,-56/15,32/9],h); const k4=evaluate(this.solver,this.bodies);
    stage(this.bodies,base,[k1,k2,k3,k4],[19372/6561,-25360/2187,64448/6561,-212/729],h); const k5=evaluate(this.solver,this.bodies);
    stage(this.bodies,base,[k1,k2,k3,k4,k5],[9017/3168,-355/33,46732/5247,49/176,-5103/18656],h); const k6=evaluate(this.solver,this.bodies);
    const fifth=weighted(base,[k1,k3,k4,k5,k6],[35/384,500/1113,125/192,-2187/6784,11/84],h);
    restore(this.bodies,{p:fifth.map(x=>x.p),v:fifth.map(x=>x.v)});
    const k7=evaluate(this.solver,this.bodies);
    const fourth=weighted(base,[k1,k3,k4,k5,k6,k7],[5179/57600,7571/16695,393/640,-92097/339200,187/2100,1/40],h);
    let error=0;
    for(let i=0;i<this.bodies.length;i++) {
      const pScale=Math.max(norm(base.p[i]),norm(fifth[i].p),1);
      const vScale=Math.max(norm(base.v[i]),norm(fifth[i].v),1);
      error=Math.max(error,norm(sub(fifth[i].p,fourth[i].p))/(1e-3+1e-10*pScale),
        norm(sub(fifth[i].v,fourth[i].v))/(1e-6+1e-10*vScale));
    }
    const accepted=Number.isFinite(error)&&error<=1;
    const factor=error===0?2:Math.min(2,Math.max(0.2,0.9*Math.pow(1/error,0.2)));
    this.adaptiveStep=Math.max(0.01,Math.min(86400,h*factor));
    if(!accepted) {restore(this.bodies,base);this.solver.refresh(this.bodies);this.rejectedSteps++;}
    else {this.solver.refresh(this.bodies);this.acceptedSteps++;this.elapsedSeconds+=h;}
    this.lastError=error;
    return {accepted,nextStep:this.adaptiveStep,normalizedError:error};
  }
}

export function createSolarSystemPreset():Body[] {
  const sunMass=1.98847e30;
  const circular=(r:number)=>Math.sqrt(G*sunMass/r);
  const orbit=(id:string,mass:number,radius:number,a:number,angle:number,color:string):Body=>{
    const x=a*Math.cos(angle),z=a*Math.sin(angle),v=circular(a);
    return {id,mass,radius,position:[x,0,z],velocity:[-v*Math.sin(angle),0,v*Math.cos(angle)],acceleration:zero(),previousAcceleration:zero(),color};
  };
  const earth=orbit("Earth",5.97237e24,6_371_000,AU,4.0,"#5da8ed");
  earth.j2={mu:G*earth.mass,equatorialRadius:6_378_137,j2:1.08263e-3,spinAxis:[0,1,0]};
  return [
    {id:"Sun",mass:sunMass,radius:695_700_000,position:zero(),velocity:zero(),acceleration:zero(),previousAcceleration:zero(),color:"#f5bd63"},
    orbit("Mercury",3.3011e23,2_439_700,0.387098*AU,0.8,"#a6a19a"),
    orbit("Venus",4.8675e24,6_051_800,0.723332*AU,2.1,"#d8b17b"),
    earth,
    orbit("Mars",6.4171e23,3_389_500,1.523679*AU,5.2,"#dc795e"),
    orbit("Jupiter",1.8982e27,69_911_000,5.2044*AU,1.6,"#c7a17c"),
  ];
}
