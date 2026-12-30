import fs from 'node:fs';
const path = process.argv[2];
const file = fs.readFileSync(path);
const header = file.subarray(0,512).toString('ascii').match(/-Y (\d+) \+X (\d+)\n/);
let i = header.index + header[0].length;
const width = +header[2], height = +header[1]/2;
const pixels = new Float32Array(width * height * 3);
const row = new Uint8Array(width * 4);
let peak = 0, xSun, ySun;
const distribution = [];
for(let y=0;y<height;y++) {
  if(file[i++]!==2 || file[i++]!==2 || file.readUInt16BE(i)!==width) throw Error('Unsupported HDR format');
  i+=2;
  for(let j=0;j<row.length;) {
    const n=file[i++];
    if(n>128) {row.fill(file[i++],j,j+n-128);j+=n-128;}
    else {row.set(file.subarray(i,i+n),j);i+=n;j+=n;}
  }
  for(let x=0;x<width;x++) {
    const scale=2**(row[x+width*3]-136);
    for(let c=0;c<3;c++) pixels[(x+y*width)*3+c]=scale*row[x+width*c];
    const v=scale*row[x+width];
    if(v>peak){peak=v; xSun=x/width; ySun=y/height;}
    if(x%8===0 && y%8===0) distribution.push(v);
  }
}
distribution.sort((a,b)=>a-b);
const median=distribution[distribution.length>>1];
console.error({path,width,height,xSun,ySun,peak,median,percentiles:[.01,.1,.25,.5,.75,.9,.98,.995].map(p=>distribution[Math.floor(distribution.length*p)]/median)});
const raw=Buffer.alloc(pixels.length);
for(let j=0;j<raw.length;j++)raw[j]=Math.min(255,Math.round(32*Math.log2(1+8*pixels[j]/median)));
process.stdout.write(raw);
