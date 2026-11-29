import type { PerformancePlan, SoundSettings, StructuralConfig } from '../../../shared/types';
import { buildClickBuffer, eventPan } from '../lib/synthesize';
import { buildStructuralBuffer } from '../../structural/lib/audio';

export function scheduleSound(context:AudioContext,destination:AudioNode,plan:PerformancePlan,settings:SoundSettings,offset:number,start=context.currentTime,structural?:StructuralConfig):()=>void {
  const compressor=context.createDynamicsCompressor();
  compressor.threshold.value=-4; compressor.knee.value=6; compressor.ratio.value=10;
  compressor.attack.value=0.001; compressor.release.value=0.05; compressor.connect(destination);
  const buffers=new Map<number,AudioBuffer>(),active=new Set<AudioBufferSourceNode>();
  const nodes:AudioNode[]=[compressor];

  // ---- 结构声：整段离线渲染（含尾振），作为单个缓冲按偏移播放 ----
  let structuralSource:AudioBufferSourceNode|null=null;
  if (structural?.enabled && structural.structureGain>0) {
    const built=buildStructuralBuffer(context,structural,plan);
    structuralSource=context.createBufferSource();
    structuralSource.buffer=built.buffer;
    const sg=context.createGain(); sg.gain.value=structural.structureGain;
    structuralSource.connect(sg).connect(compressor);
    nodes.push(structuralSource,sg);
    // 从 offset 处起播（缓冲内部已含此前冲击的尾振，故定位与从头播放一致）
    structuralSource.start(Math.max(context.currentTime,start),Math.max(0,offset));
  }

  // ---- 圆片本声 ----
  let discGain:GainNode|null=null;
  if(settings.enabled && settings.volume!==0) {
    discGain=context.createGain();
    discGain.gain.value=structural ? structural.discGain : 1;
    discGain.connect(compressor); nodes.push(discGain);
  }
  const events=plan.events.filter(event=>event.end>=offset).sort((a,b)=>a.end-b.end);
  let cursor=0;
  function fill() {
    if(!discGain)return;
    const horizon=context.currentTime+0.15;
    while(cursor<events.length && start+events[cursor].end-offset<=horizon) {
      const event=events[cursor++],when=start+event.end-offset;
      if(when<context.currentTime-0.025)continue;
      let buffer=buffers.get(event.cell);
      if(!buffer) { buffer=buildClickBuffer(context,settings.tone,event.cell);buffers.set(event.cell,buffer); }
      const source=context.createBufferSource(),gain=context.createGain(),pan=context.createStereoPanner();
      source.buffer=buffer;gain.gain.value=settings.volume;pan.pan.value=eventPan(event,settings.spread);
      source.connect(gain).connect(pan).connect(discGain);active.add(source);
      source.onended=()=>{active.delete(source);source.disconnect();gain.disconnect();pan.disconnect();};
      source.start(Math.max(context.currentTime,when));
    }
  }
  fill(); const timer=window.setInterval(fill,30);
  return ()=>{window.clearInterval(timer);for(const source of active)source.stop();active.clear();if(structuralSource)try{structuralSource.stop();}catch{/* 已停止 */}for(const n of nodes)try{n.disconnect();}catch{/* noop */}};
}
