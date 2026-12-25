// Rebuild with: node plugins/ghost-housing/server/ghosthousing/data/signs.mjs /path/to/tsps
// Native model faces carry the artwork. No sprites or screen-space overlays are used.
import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const checkout=process.argv[2];
if(!checkout)throw new Error("Pass the path to a TSPS source checkout to rebuild the signs.");
const codec=resolve(checkout,"tools/content-builders/shared/model-codec.mjs");
const {encodeModel}=await import(pathToFileURL(codec).href);
const hsl=(h,s,l)=>(h<<10)|(s<<7)|l;
const wood=hsl(5,4,42),edge=hsl(5,4,24),ink=hsl(9,3,94),grain=hsl(5,4,32);
// Shape 5 uses the wall's native decoration displacement to mount the plaque outside its face.
function model(owned) {
  const mesh={vertices:[],faces:[]};
  function polygon(points,colour) {
    const start=mesh.vertices.length;mesh.vertices.push(...points);
    for(let i=1;i<points.length-1;i++) {mesh.faces.push([start,start+i,start+i+1,colour]);mesh.faces.push([start+i+1,start+i,start,colour]);}
  }
  const rect=(x,y1,y2,z1,z2,colour)=>polygon([[x,y1,z1],[x,y2,z1],[x,y2,z2],[x,y1,z2]],colour);
  rect(-56,-164,-98,-40,40,edge);
  rect(-55,-160,-102,-36,36,wood);
  for(const y of [-142,-123])rect(-54,y,y+1,-35,35,grain);
  for(const y of [-157,-108])for(const z of [-32,30])rect(-53,y,y+2,z,z+2,edge);
  if(owned) {
    polygon([[-52,-148,-24],[-52,-161,0],[-52,-148,24]],ink);
    rect(-52,-147,-110,-18,18,ink);
    rect(-51,-127,-110,-5,5,edge);
    rect(-51,-142,-132,-13,-5,edge);
  } else {
    const glyph=['00100','01111','11000','11000','01110','00011','00011','11110','00100'];
    for(let y=0;y<glyph.length;y++)for(let z=0;z<5;z++)if(glyph[y][z]==='1')rect(-52,-157+y*5,-152+y*5,-15+z*6,-9+z*6,ink);
  }
  return Buffer.from(encodeModel(mesh)).toString('base64');
}
writeFileSync(new URL('sign-models.json',import.meta.url),JSON.stringify([model(false),model(true)])+'\n');
