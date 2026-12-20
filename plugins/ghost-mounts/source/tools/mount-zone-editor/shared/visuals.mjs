/** Relative hue rotation. Preserves neutral colours, chroma, brightness and input ownership. */
export function shiftHueRgb(rgb,degrees=0){
    if(!degrees)return [...rgb];
    const high=Math.max(...rgb),low=Math.min(...rgb),chroma=high-low;if(chroma<1e-8)return [...rgb];
    let hue=high===rgb[0]?(rgb[1]-rgb[2])/chroma:high===rgb[1]?(rgb[2]-rgb[0])/chroma+2:(rgb[0]-rgb[1])/chroma+4;
    hue=((hue+degrees/60)%6+6)%6;const x=chroma*(1-Math.abs(hue%2-1));
    const out=hue<1?[chroma,x,0]:hue<2?[x,chroma,0]:hue<3?[0,chroma,x]:hue<4?[0,x,chroma]:hue<5?[x,0,chroma]:[chroma,0,x];
    return out.map(value=>value+low);
}
