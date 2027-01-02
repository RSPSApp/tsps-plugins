"use strict";

const DIRECTIONS=[[0,1],[1,0],[0,-1],[-1,0],[1,1],[1,-1],[-1,-1],[-1,1]];
const key=p=>p.x*16384+p.y;
const distance=(a,b)=>Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y));
const groundTile=p=>p&&Number.isInteger(p.x)&&Number.isInteger(p.y)&&p.x>=0&&p.x<16384&&p.y>=0&&p.y<16384&&p.z===0;
const valid=p=>groundTile(p)&&p.y<6400;

/** Bounded A*, with a reachable nearest-tile result for blocked destinations. */
function search(start,end,step,{accept=p=>distance(p,end)===0,candidate=()=>true,limit=12000,
  neighbors=p=>DIRECTIONS.map(([dx,dy])=>({x:p.x+dx,y:p.y+dy,z:0})),keyOf=key,validTile=valid,
  heuristic=p=>distance(p,end),maxDistance=Infinity}={}){
  if(!validTile(start)||!validTile(end))return null;
  const heap=[],nodes=new Map(),closed=new Set();let serial=0,best=null;
  // On an open map many paths share g+h. Prefer progress toward the goal rather
  // than flooding that entire cone before advancing another tile.
  const compare=(a,b)=>(a.g+a.h)-(b.g+b.h)||a.h-b.h||a.order-b.order;
  const push=n=>{let i=heap.length;heap.push(n);while(i){const parent=(i-1)>>1;if(compare(heap[parent],n)<=0)break;heap[i]=heap[parent];i=parent;}heap[i]=n;};
  const pop=()=>{const first=heap[0],last=heap.pop();if(heap.length){let i=0;while(i*2+1<heap.length){let child=i*2+1;if(child+1<heap.length&&compare(heap[child+1],heap[child])<0)child++;if(compare(heap[child],last)>=0)break;heap[i]=heap[child];i=child;}heap[i]=last;}return first;};
  const add=(p,g,parent)=>{const n={...p,point:p,g,parent,h:heuristic(p),order:serial++};nodes.set(keyOf(p),n);push(n);};
  add(start,0,null);
  let expanded=0;
  while(heap.length&&expanded++<limit){
    const current=pop(),k=keyOf(current);if(closed.has(k)||nodes.get(k)!==current)continue;closed.add(k);
    if(candidate(current)&&(!best||current.h<best.h||current.h===best.h&&current.g<best.g))best=current;
    if(accept(current)){best=current;break;}
    for(const next of neighbors(current)){
      const nk=keyOf(next),g=current.g+distance(current,next);
      if(g>maxDistance||!validTile(next)||closed.has(nk)||(nodes.get(nk)?.g??Infinity)<=g||!step(current,next))continue;
      add(next,g,current);
    }
  }
  if(!best)return null;
  const path=[];for(let n=best;n.parent;n=n.parent)path.push(n.point);return path.reverse();
}
module.exports={search,distance,valid,groundTile};
