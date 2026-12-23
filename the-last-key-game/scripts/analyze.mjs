import fs from 'fs';
import * as THREE from 'three';
const file=process.argv[2]||'public/models/map.glb';
const b=fs.readFileSync(file); const len=b.readUInt32LE(12); const j=JSON.parse(b.subarray(20,20+len).toString('utf8'));
const world=j.nodes.map(()=>new THREE.Matrix4());
const local=(n)=>{const m=new THREE.Matrix4(); if(n.matrix){m.fromArray(n.matrix);}else{const t=new THREE.Vector3().fromArray(n.translation||[0,0,0]); const r=new THREE.Quaternion().fromArray(n.rotation||[0,0,0,1]); const s=new THREE.Vector3().fromArray(n.scale||[1,1,1]); m.compose(t,r,s);} return m;};
const root=new THREE.Matrix4();
const childrenOf=new Map();
j.nodes.forEach((n,i)=>(n.children||[]).forEach(c=>{ if(!childrenOf.has(i))childrenOf.set(i,[]); childrenOf.get(i).push(c); }));
const scen=j.scenes[j.scene||0].nodes;
const bounds=new Map(); // node -> Box3
function dfs(i,pm){const n=j.nodes[i]; const w=pm.clone().multiply(local(n)); world[i]=w; let box=null; if(n.mesh!==undefined){box=new THREE.Box3(); for(const p of j.meshes[n.mesh].primitives){const a=j.accessors[p.attributes.POSITION]; const bb=new THREE.Box3(new THREE.Vector3().fromArray(a.min),new THREE.Vector3().fromArray(a.max)); bb.applyMatrix4(w); box.union(bb);} } for(const c of (n.children||[])){const cb=dfs(c,w); if(cb){ if(!box)box=cb.clone(); else box.union(cb);} } if(box)bounds.set(i,box); return box;}
let sceneBox=null; for(const r of scen){const cb=dfs(r,root); if(!sceneBox)sceneBox=cb.clone(); else sceneBox.union(cb);}
console.log('scene box',sceneBox.min.toArray().map(v=>+v.toFixed(2)),sceneBox.max.toArray().map(v=>+v.toFixed(2)));
function show(i,d,maxd){const n=j.nodes[i]; const b=bounds.get(i); if(d<=maxd && (d<2 || b)) console.log(' '.repeat(d*2)+`${i} ${n.name} mesh=${n.mesh??'-'} anim=${n.mesh!==undefined?'':''} box=${b?b.min.toArray().map(v=>+v.toFixed(1))+' .. '+b.max.toArray().map(v=>+v.toFixed(1)):'-'}`); if(d<maxd) for(const c of (n.children||[])) show(c,d+1,maxd);}
for(const r of scen)show(r,0,+(process.argv[3]||2));
if(process.argv[4]){ const re=new RegExp(process.argv[4],'i'); j.nodes.forEach((n,i)=>{if(re.test(n.name||'')){const b=bounds.get(i); console.log('MATCH',i,n.name,b?b.min.toArray().map(v=>+v.toFixed(1))+' .. '+b.max.toArray().map(v=>+v.toFixed(1)):'no mesh');}}); }
