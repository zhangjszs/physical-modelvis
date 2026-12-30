const fs=require('fs'),zlib=require('zlib');
function decode(file){const buf=fs.readFileSync(file);const w=buf.readUInt32BE(16),h=buf.readUInt32BE(20),ct=buf[25];const bpp=ct===6?4:3;let o=8;const idat=[];
while(o<buf.length){const len=buf.readUInt32BE(o);const t=buf.subarray(o+4,o+8).toString('ascii');if(t==='IDAT')idat.push(buf.subarray(o+8,o+8+len));o+=12+len;}
const raw=zlib.inflateSync(Buffer.concat(idat));const stride=w*bpp;const out=Buffer.alloc(stride*h);let p=0;
for(let y=0;y<h;y++){const f=raw[p++];const rs=y*stride, ps=(y-1)*stride;
for(let x=0;x<stride;x++){const rb=raw[p++];const a=x>=bpp?out[rs+x-bpp]:0,b=y>0?out[ps+x]:0,c=x>=bpp&&y>0?out[ps+x-bpp]:0;let v;
switch(f){case 0:v=rb;break;case 1:v=rb+a;break;case 2:v=rb+b;break;case 3:v=rb+((a+b)>>1);break;case 4:{const pr=a+b-c,pa=Math.abs(pr-a),pb=Math.abs(pr-b),pc=Math.abs(pr-c);v=rb+(pa<=pb&&pa<=pc?a:pb<=pc?b:c);break;}}
out[rs+x]=v&0xff;}}return {w,h,bpp,data:out};}
function diff(f1,f2){const A=decode(f1),B=decode(f2);if(A.w!==B.w||A.h!==B.h)return {sizeMismatch:true,a:`${A.w}x${A.h}`,b:`${B.w}x${B.h}`};
let changed=0,maxd=0;const total=A.w*A.h;
for(let i=0;i<total;i++){const p=i*A.bpp;const d=Math.max(Math.abs(A.data[p]-B.data[p]),Math.abs(A.data[p+1]-B.data[p+1]),Math.abs(A.data[p+2]-B.data[p+2]));if(d>0){changed++;if(d>maxd)maxd=d;}}
return {ratio:Number((changed/total*100).toFixed(3)),maxDelta:maxd,w:A.w,h:A.h};}
const [d1,d2,names]=[process.argv[2],process.argv[3],process.argv.slice(4)];
let out=[];
for(const n of names){const r=diff(`${d1}/${n}`,`${d2}/${n}`);out.push({n,...r});console.log(n,JSON.stringify(r));}
