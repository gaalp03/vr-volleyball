// Bake a seamless 2.9 m square of fine beach sand. No runtime noise sampling.
// Run from the repository root with Node and FFmpeg.
import { execFileSync } from 'node:child_process';

const n = 1024;
const color = Buffer.alloc(n*n*3), normal = Buffer.alloc(n*n*3);
const height = new Float32Array(n*n);
let seed = 375;
function random() {
  seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}

function noise(dim) {
  const values = Float32Array.from({length:dim*dim},()=>random()-.5);
  const at = (x,y)=>values[(x%dim)+dim*(y%dim)];
  return (u,v)=>{
    const x=u*dim,y=v*dim,a=Math.floor(x),b=Math.floor(y);
    let s=x-a,t=y-b;
    s=s*s*(3-2*s);
    t=t*t*(3-2*t);
    return (at(a,b)*(1-s)+at(a+1,b)*s)*(1-t)+(at(a,b+1)*(1-s)+at(a+1,b+1)*s)*t;
  };
}

const drift=noise(4), wind=noise(9), patches=noise(32), grit=noise(128), fine=noise(384);
const tau=2*Math.PI;
for (let y=0,k=0; y<n; y++) {
  for (let x=0; x<n; x++,k++) {
    const u=x/n, v=y/n;
    const a=drift(u,v), b=wind(u,v), c=patches(u,v), d=grit(u,v), f=fine(u,v);
    // Low wind ridges fade in and out across the tile. The same grains
    // influence colour and surface slope, with a scattering of quartz.
    const wave=Math.sin(tau*(u*3+v*19+a*2.7+b*.84+c*.12));
    const ripple=(wave+.28*wave*wave)*(.46+b);
    const grain=random()+random()+random()-1.5;
    const quartz=random()<.012 ? random()-.64 : 0;
    height[k]=.9*ripple + 3*a + 1.15*b + .72*c + .53*d + .22*f + .23*grain + .49*quartz;
    const shade=6*a+5*b+6*c+6*d+8*f+3*ripple+18*grain+65*quartz;
    color[3*k] = Math.min(255,209+shade);
    color[3*k+1] = Math.min(255,183+shade+2*b);
    color[3*k+2] = Math.min(255,147+shade+5*b);
  }
}
function sample(x,y) { return height[(x+n)%n+n*((y+n)%n)]; }
for (let y=0,k=0; y<n; y++) {
  for (let x=0; x<n; x++,k++) {
    const dx=sample(x-1,y)-sample(x+1,y), dy=sample(x,y+1)-sample(x,y-1);
    const scale=127/Math.hypot(dx,dy,1);
    normal[k*3]=128+scale*dx;
    normal[k*3+1]=128+scale*dy;
    normal[k*3+2]=128+scale;
  }
}
for (const [file,input] of [['sand',color],['relief',normal]]) {
  execFileSync('ffmpeg',['-loglevel','error','-f','rawvideo','-pix_fmt','rgb24','-s',n+'x'+n,
    '-i','pipe:0','-frames:v','1','-q:v','3','-y','assets/coast/'+file+'.jpg'],{input});
}
