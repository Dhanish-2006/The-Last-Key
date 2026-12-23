// Convert legacy spec/gloss materials to metal/rough so modern Three.js shows the map textures.
import fs from 'fs';
const [src,dst]=process.argv.slice(2);
const b=fs.readFileSync(src); const magic=b.readUInt32LE(0); const ver=b.readUInt32LE(4); const total=b.readUInt32LE(8);
if(magic!==0x46546c67||ver!==2) throw new Error('Not GLB v2');
const jsonLen=b.readUInt32LE(12); const j=JSON.parse(b.subarray(20,20+jsonLen).toString('utf8'));
let count=0;
for(const m of j.materials||[]){ const sg=m.extensions?.KHR_materials_pbrSpecularGlossiness; if(!sg) continue; m.pbrMetallicRoughness={ baseColorFactor: sg.diffuseFactor||[1,1,1,1], ...(sg.diffuseTexture?{baseColorTexture:sg.diffuseTexture}:{}), metallicFactor:0, roughnessFactor:Math.max(0.1,Math.min(1,1-(sg.glossinessFactor??1))) }; delete m.extensions.KHR_materials_pbrSpecularGlossiness; if(!Object.keys(m.extensions).length) delete m.extensions; count++; }
j.extensionsUsed=(j.extensionsUsed||[]).filter(e=>e!=='KHR_materials_pbrSpecularGlossiness'); if(!j.extensionsUsed.length) delete j.extensionsUsed;
if(j.extensionsRequired) j.extensionsRequired=j.extensionsRequired.filter(e=>e!=='KHR_materials_pbrSpecularGlossiness');
const json=Buffer.from(JSON.stringify(j),'utf8'); const padded=Buffer.alloc(Math.ceil(json.length/4)*4,0x20); json.copy(padded);
const rest=b.subarray(20+jsonLen); const out=Buffer.alloc(20+padded.length+rest.length); b.copy(out,0,0,8); out.writeUInt32LE(out.length,8); out.writeUInt32LE(padded.length,12); out.writeUInt32LE(0x4E4F534A,16); padded.copy(out,20); rest.copy(out,20+padded.length);
fs.writeFileSync(dst,out); console.log('patched materials',count,'->',dst,out.length);
