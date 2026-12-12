// Map tiles can cross the camera near plane. Clip them instead of dropping
// an entire tile, which leaves sky-coloured holes immediately beneath the model.
export function clipBackdropTriangle(vertices, uv, view) {
    const input = vertices.map((point,i)=>({point,uv:uv[i],depth:view.distance+view.project(point)[2]})), polygon=[];
    for (let i=0;i<input.length;i++) {
        const a=input[i],b=input[(i+1)%input.length],inside=a.depth>=10,nextInside=b.depth>=10;
        if(inside)polygon.push(a);
        if(inside!==nextInside){const t=(10-a.depth)/(b.depth-a.depth);polygon.push({
            point:a.point.map((n,axis)=>n+(b.point[axis]-n)*t),uv:a.uv.map((n,axis)=>n+(b.uv[axis]-n)*t)
        });}
    }
    return polygon.slice(1,-1).map((_,i)=>{const triangle=[polygon[0],polygon[i+1],polygon[i+2]];return {vertices:triangle.map(v=>v.point),uv:triangle.map(v=>v.uv)};});
}
