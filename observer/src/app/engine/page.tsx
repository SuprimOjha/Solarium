"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Activity, Orbit, Pause, Play, RotateCcw, SkipForward } from "lucide-react";
import { NumericalEngine, createSolarSystemPreset, AU, type IntegratorName } from "@/lib/engine/numerical-engine";

const STEP_SECONDS=1800;
const integrators:IntegratorName[]=["Velocity Verlet","RK4","Dormand-Prince RK45"];
const fmt=(n:number)=>new Intl.NumberFormat("en-US",{maximumFractionDigits:3}).format(n);
const dateLabel=(seconds:number)=> {
  const days=seconds/86400;
  return days<1 ? `${fmt(seconds/3600)} simulation hours` : `${fmt(days)} simulation days`;
};

export default function EnginePage() {
  const canvasRef=useRef<HTMLCanvasElement>(null);
  const engineRef=useRef<NumericalEngine|null>(null);
  const playingRef=useRef(false);
  const [playing,setPlaying]=useState(false);
  const [integrator,setIntegrator]=useState<IntegratorName>("Velocity Verlet");
  const [speed,setSpeed]=useState(1);
  const [revision,setRevision]=useState(0);
  const [error,setError]=useState<string|null>(null);

  const reset=useCallback(()=>{
    engineRef.current=new NumericalEngine(createSolarSystemPreset());
    setPlaying(false);playingRef.current=false;setError(null);setRevision(x=>x+1);
  },[]);
  useEffect(()=>{reset();},[reset]);
  const pause=()=>{playingRef.current=false;setPlaying(false);};
  const play=()=>{playingRef.current=true;setPlaying(true);};
  const singleStep=()=>{
    const current=engineRef.current;if(!current)return;
    try {
      const result=current.step(STEP_SECONDS,integrator);
      if(!result.accepted && integrator==="Dormand-Prince RK45") setError("Adaptive solver rejected this step and reduced its next timestep.");
      else setError(null);
      setRevision(x=>x+1);
    } catch(e) {setError(e instanceof Error?e.message:"Simulation step failed");pause();}
  };

  useEffect(()=>{
    let raf=0,last=0,uiLast=0,simulationAccumulator=0;
    const draw=()=>{
      const canvas=canvasRef.current,sim=engineRef.current;
      if(!canvas||!sim){raf=requestAnimationFrame(draw);return;}
      const rect=canvas.getBoundingClientRect(),dpr=Math.min(window.devicePixelRatio||1,2);
      if(canvas.width!==Math.round(rect.width*dpr)||canvas.height!==Math.round(rect.height*dpr)){
        canvas.width=Math.round(rect.width*dpr);canvas.height=Math.round(rect.height*dpr);
      }
      const ctx=canvas.getContext("2d");
      if(ctx){
        ctx.setTransform(dpr,0,0,dpr,0,0);
        const width=rect.width,height=rect.height,centerX=width/2,centerY=height/2;
        ctx.clearRect(0,0,width,height);
        const maxRadius=Math.min(width,height)*0.43;
        const radiusFor=(r:number)=>Math.log1p(r/AU*2.1)/Math.log1p(5.3*2.1)*maxRadius;
        for(const body of sim.bodies){
          if(body.id==="Sun")continue;
          const orbitRadius=radiusFor(Math.hypot(body.position[0],body.position[2]));
          ctx.beginPath();ctx.strokeStyle="rgba(120,145,165,.23)";ctx.lineWidth=1;ctx.arc(centerX,centerY,orbitRadius,0,Math.PI*2);ctx.stroke();
        }
        for(const body of sim.bodies){
          const x=body.position[0],z=body.position[2],r=radiusFor(Math.hypot(x,z));
          const angle=Math.atan2(z,x),px=centerX+Math.cos(angle)*r,py=centerY+Math.sin(angle)*r;
          const dotRadius=body.id==="Sun"?7:Math.max(3,Math.min(6,Math.log10(body.radius)*1.0));
          ctx.beginPath();ctx.fillStyle=body.color;ctx.shadowColor=body.color;ctx.shadowBlur=body.id==="Sun"?20:9;
          ctx.arc(px,py,dotRadius,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;
          ctx.font="10px ui-monospace, monospace";ctx.fillStyle="#aab8c5";
          ctx.fillText(body.id,px+dotRadius+5,py+3);
        }
        ctx.fillStyle="rgba(135,157,176,.65)";ctx.font="9px ui-monospace, monospace";
        ctx.fillText("TOP-DOWN ORBITAL PROJECTION · RADIAL SCALE COMPRESSED",12,height-13);
      }
      const now=performance.now(),delta=last?Math.min((now-last)/1000,0.05):0;last=now;
      if(playingRef.current&&delta>0){
        simulationAccumulator+=delta*speed*6;
        try{
          let steps=0;
          while(simulationAccumulator>=1 && steps<20){
            const result=sim.step(STEP_SECONDS,integrator);
            simulationAccumulator-=1;
            steps++;
            if(!result.accepted&&integrator==="Dormand-Prince RK45")break;
          }
          if(now-uiLast>120){setRevision(x=>x+1);uiLast=now;}
        }catch(e){setError(e instanceof Error?e.message:"Simulation failed");playingRef.current=false;setPlaying(false);}
      }
      raf=requestAnimationFrame(draw);
    };
    raf=requestAnimationFrame(draw);
    return()=>cancelAnimationFrame(raf);
  },[integrator,speed]);

  void revision;
  const current=engineRef.current;
  const diag=current?.state;
  return <main className="engine-shell">
    <header className="engine-topbar">
      <a href="/" className="engine-brand"><span><Orbit size={19}/></span>SOLARIUM <i>WEB ENGINE</i></a>
      <a href="https://github.com/SuprimOjha/Solarium" target="_blank" rel="noreferrer">C++ ENGINE SOURCE ↗</a>
    </header>
    <section className="engine-intro">
      <div><div className="engine-eyebrow">INTERACTIVE NUMERICAL LABORATORY / 002</div>
      <h1>Run the <em>universe.</em></h1>
      <p>Live browser-side N-body gravity simulation. Change integrators, advance physical time and inspect conservation diagnostics.</p></div>
      <div className="engine-state"><span className={playing?"engine-pulse":""}/>{playing?"SIMULATION RUNNING":"SIMULATION PAUSED"}</div>
    </section>
    <section className="engine-stats">
      <div><label>SIMULATION EPOCH</label><strong>{dateLabel(current?.elapsedSeconds??0)}</strong></div>
      <div><label>ACTIVE BODIES</label><strong>{current?.bodies.length??0} bodies</strong></div>
      <div><label>ACCEPTED STEPS</label><strong>{current?.acceptedSteps??0}</strong></div>
      <div><label>REJECTED STEPS</label><strong>{current?.rejectedSteps??0}</strong></div>
    </section>
    <section className="engine-layout">
      <div className="engine-view panel">
        <div className="engine-panel-head"><div><div className="engine-eyebrow">01 / LIVE STATE VECTOR</div><h2>Orbital simulation</h2></div><span>LIVE · SI UNITS</span></div>
        <canvas ref={canvasRef} className="engine-canvas" aria-label="Live top-down projection of simulated planetary positions"/>
        <div className="engine-controls">
          <button className="engine-primary" onClick={playing?pause:play}>{playing?<Pause size={15}/>:<Play size={15}/>} {playing?"Pause":"Run simulation"}</button>
          <button onClick={singleStep} disabled={playing}><SkipForward size={15}/> Step 30 min</button>
          <button onClick={reset}><RotateCcw size={15}/> Reset</button>
        </div>
        <div className="engine-control-row">
          <label>INTEGRATOR</label>
          <select value={integrator} onChange={e=>{pause();setIntegrator(e.target.value as IntegratorName);}}>{integrators.map(x=><option key={x}>{x}</option>)}</select>
          <label>TIME RATE</label>
          <select value={speed} onChange={e=>setSpeed(Number(e.target.value))}><option value={1}>1×</option><option value={2}>2×</option><option value={5}>5×</option><option value={10}>10×</option></select>
        </div>
        {error&&<p className="engine-warning" role="status">{error}</p>}
      </div>
      <aside className="engine-side">
        <div className="panel engine-diagnostics">
          <div className="engine-eyebrow">02 / CONSERVATION</div><h2>Physics diagnostics</h2>
          <div className="engine-diagnostic"><span>TOTAL ENERGY</span><strong>{diag?.totalEnergy.toExponential(5)??"—"} J</strong></div>
          <div className="engine-diagnostic"><span>KINETIC ENERGY</span><strong>{diag?.kineticEnergy.toExponential(5)??"—"} J</strong></div>
          <div className="engine-diagnostic"><span>POTENTIAL ENERGY</span><strong>{diag?.potentialEnergy.toExponential(5)??"—"} J</strong></div>
          <div className="engine-diagnostic"><span>RELATIVE ENERGY DRIFT</span><strong>{diag?(diag.relativeEnergyDrift*1e6).toFixed(4)+" ppm":"—"}</strong></div>
          <div className="engine-diagnostic"><span>ANGULAR MOMENTUM |L|</span><strong>{diag?Math.hypot(...diag.angularMomentum).toExponential(5):"—"}</strong></div>
        </div>
        <div className="panel engine-bodies">
          <div className="engine-eyebrow">03 / CELESTIAL OBJECTS</div><h2>Body inspector</h2>
          {current?.bodies.map(body=><div className="engine-body-row" key={body.id}><i style={{background:body.color}}/><strong>{body.id}</strong><span>{(Math.hypot(body.position[0],body.position[1],body.position[2])/AU).toFixed(3)} AU</span></div>)}
        </div>
      </aside>
    </section>
    <section className="engine-note"><Activity size={16}/><p><strong>Scientific status:</strong> This browser engine is a new TypeScript implementation of the Newtonian N-body core using the repository's documented SI conventions and integrator families. Its preset uses idealized near-circular initial orbits, not live JPL Horizons/SPICE states. It is not yet numerically certified against the C++ engine. The C++ implementation remains the reference.</p></section>
    <footer className="engine-footer">SOLARIUM · TYPESCRIPT BROWSER ENGINE · EXPERIMENTAL PARITY BUILD</footer>
  </main>;
}
