import { chromium } from "playwright";
import { readFile,writeFile } from "node:fs/promises";
import path from "node:path";
const root=path.resolve("dist/public"),images=path.join(root,"images");
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage();
 await page.route("**/*",route=>route.abort());
 async function resize(original,mime,maxEdge,quality,square=false){
  const source="data:"+mime+";base64,"+original.toString("base64");
  const result=await page.evaluate(async ({source,mime,maxEdge,quality,square})=>{
   const image=new Image();image.src=source;await image.decode();
   const scale=Math.min(1,maxEdge/Math.max(image.naturalWidth,image.naturalHeight));
   const width=Math.max(1,Math.round(image.naturalWidth*scale)),height=Math.max(1,Math.round(image.naturalHeight*scale));
   const canvas=document.createElement("canvas");canvas.width=square?maxEdge:width;canvas.height=square?maxEdge:height;
   const ctx=canvas.getContext("2d");if(!ctx)throw Error("Canvas unavailable");
   ctx.imageSmoothingQuality="high";ctx.drawImage(image,(canvas.width-width)/2,(canvas.height-height)/2,width,height);
   return {data:canvas.toDataURL(mime,quality),width:canvas.width,height:canvas.height};
  },{source,mime,maxEdge,quality,square});
  if(!result.data.startsWith("data:"+mime+";base64,"))throw Error("Unexpected image encoding");
  return {buffer:Buffer.from(result.data.split(",")[1],"base64"),width:result.width,height:result.height};
 }
 for(const name of ["hero-handyman.jpg","hero-handyman.webp","homeowner-posting-job.jpg","homeowner-posting-job.webp","saskatchewan.jpg"]){
  const file=path.join(images,name),original=await readFile(file),mime=name.endsWith(".webp")?"image/webp":"image/jpeg";
  const result=await resize(original,mime,1440,.8);
  if(result.buffer.length<original.length){await writeFile(file,result.buffer);console.log("Optimized "+name+": "+original.length+" -> "+result.buffer.length+" bytes ("+result.width+"x"+result.height+")");}
  else console.log("Kept "+name+": optimized encoding was not smaller");
 }
 const icon=path.join(images,"favicon.png"),original=await readFile(icon);
 const small=await resize(original,"image/png",192,1,true),large=await resize(original,"image/png",512,1,true);
 await writeFile(icon,small.buffer);await writeFile(path.join(images,"favicon-512.png"),large.buffer);
 const manifestPath=path.join(root,"manifest.webmanifest"),manifest=JSON.parse(await readFile(manifestPath,"utf8"));
 manifest.icons=[{src:"/images/favicon.png",sizes:"192x192",type:"image/png",purpose:"any"},{src:"/images/favicon-512.png",sizes:"512x512",type:"image/png",purpose:"any"}];
 await writeFile(manifestPath,JSON.stringify(manifest,null,2));
 console.log("Optimized icon: "+original.length+" -> "+small.buffer.length+" bytes; separate 512px install icon generated");
}finally{await browser.close();}
