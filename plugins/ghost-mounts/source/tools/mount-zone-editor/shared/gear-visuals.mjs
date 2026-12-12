const mod=(n,d)=>((n%d)+d)%d;
const mix=(a,b,t)=>a+(b-a)*t;
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
export function gradient(colours,t){const at=Math.max(0,Math.min(.999999,t))*(colours.length-1),i=Math.floor(at);return rgb(colours[i]).map((n,k)=>mix(n,rgb(colours[i+1])[k],at-i));}
function random(seed,index){let n=(seed^Math.imul(index+1,0x45d9f3b))|0;n=Math.imul(n^(n>>>16),0x45d9f3b);n=Math.imul(n^(n>>>16),0x45d9f3b);return ((n^(n>>>16))>>>0)/4294967296;}
export function renderTexture(row,size,time,source){
    const pixels=new Uint8Array(size*size*4),angle=(row.rotation+row.spin*time)*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle),tint=rgb(row.tint);
    const palette=source?null:Array.from({length:256},(_,i)=>gradient(row.colours,i/255));
    const wrap=n=>row.wrap==='clamp'?Math.max(0,Math.min(.99999,n)):row.wrap==='mirror'?1-Math.abs(mod(n,2)-1):mod(n,1);
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
        let u=(x/size-.5)/row.scale[0],v=(y/size-.5)/row.scale[1];[u,v]=[wrap(u*c-v*s+.5+row.offset[0]+time*row.scroll[0]),wrap(u*s+v*c+.5+row.offset[1]+time*row.scroll[1])];
        let value=0,colour,alpha=255;
        if(source){const at=(Math.floor(v*source.size)*source.size+Math.floor(u*source.size))*4;colour=[source.pixels[at],source.pixels[at+1],source.pixels[at+2]];alpha=source.pixels[at+3];}
        else{
            const noise=(Math.sin(u*29+Math.sin(v*17+time)*3+row.seed)*Math.cos(v*31-u*7)*.25+.5);
            if(row.pattern==='flame')value=Math.max(0,Math.min(1,(1-v)*.7+noise*.6+Math.sin(u*20+v*7+time*3)*.15));
            else if(row.pattern==='water')value=.5+Math.sin(u*17+v*11+time*2)*.2+Math.sin(v*27-u*9-time*3)*.2;
            else if(row.pattern==='stripes')value=mod(u*8,1)>.5?1:0;
            else if(row.pattern==='checker')value=(Math.floor(u*8)+Math.floor(v*8))%2;
            else if(row.pattern==='runes')value=(Math.abs(Math.sin(u*50)*Math.cos(v*50))>.85?1:.1)*(.7+.3*Math.sin(time*2+u*6));
            else if(row.pattern==='gradient')value=v;
            else if(row.pattern==='stars')value=random(row.seed,Math.floor(u*32)+Math.floor(v*32)*32)>.965?.6+.4*Math.sin(time*3+u*9):.03;
            else value=noise;
            colour=palette[Math.max(0,Math.min(255,Math.round(value*255)))];
        }
        const high=Math.max(...colour),low=Math.min(...colour),chroma=high-low;
        if(chroma>0&&row.hue){let h=(high===colour[0]?(colour[1]-colour[2])/chroma:high===colour[1]?(colour[2]-colour[0])/chroma+2:(colour[0]-colour[1])/chroma+4);h=mod(h+row.hue/60,6);const z=chroma*(1-Math.abs(h%2-1));colour=(h<1?[chroma,z,0]:h<2?[z,chroma,0]:h<3?[0,chroma,z]:h<4?[0,z,chroma]:h<5?[z,0,chroma]:[chroma,0,z]).map(n=>n+low);}
        const grey=colour[0]*.299+colour[1]*.587+colour[2]*.114,at=(y*size+x)*4;
        for(let i=0;i<3;i++)pixels[at+i]=Math.max(0,Math.min(255,((mix(grey,colour[i],row.saturation)-128)*row.contrast+128)*row.brightness*tint[i]/255));pixels[at+3]=alpha*row.opacity;
    }
    return pixels;
}
