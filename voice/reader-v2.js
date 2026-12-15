const assets={"heart.bin":[522240,"d583ccff3cdca2f7fae535cb998ac07e9fcb90f09737b9a41fa2734ec44a8f0b",39],"model-00.bin":[4194304,"5c4db420de796437dc338c2b5c18b5090e10c0212b8a28545b86c794cbd8f669",522321],"model-01.bin":[4194304,"c1092dc1b06b90df6c223dbd5a70e8af599f9f57389b135a764ed081c9717017",4716667],"model-02.bin":[4194304,"ee09df49aa9abf9aac2c2659819312051d76418fda708889bcd531f277e13d0b",8911013],"model-03.bin":[4194304,"47efb3b5ba2a9c41ca1fd89079693be24e277f88eb7b5f117eefb38aeaa18f26",13105359],"model-04.bin":[4194304,"8f8635aceb91ae4b099894b25152ecaef430cf017bb3cb4131234d553c3c762c",17299705],"model-05.bin":[4194304,"648ce2ad4aeac41b4cdfcd18d33e88bc4698662d8b5e1a7c7bbf7db8c1335750",21494051],"model-06.bin":[4194304,"8b83a3a0166c9e034628acd7eca538331cf50888f317b6e2ca2888866cfe1e46",25688397],"model-07.bin":[4194304,"bb0301f73f796cb27f7b9106a7c1d1214f13d8405eba82be258c82e3d3811f69",29882743],"model-08.bin":[4194304,"007cb1fd6ec8d550f5846100562d0f7cbc975d0d17fb1f16a244bf7ea3095105",34077089],"model-09.bin":[4194304,"82b96f7c5e089041bc88c40d21586dc4233ad0ee8fac5876fdd723d5e34e8937",38271435],"model-10.bin":[4194304,"573531b98cfa91a69c5c66c2696f2ea3473a12780aa2b91cdb91ff48c78d5ae3",42465781],"model-11.bin":[4194304,"05b91d4ee652e27fd1811f7339a39ca7ec63a96d98f331da97b651e74e8e83d8",46660127],"model-12.bin":[4194304,"a8a0716474e6ba829cbc87f2fa950e01881dd95f67d262e39032405ae783062b",50854473],"model-13.bin":[4194304,"89360d312685d3cfb70fe8c7cc870018db71233498f951ce04ea51d14c4880ef",55048819],"model-14.bin":[4194304,"de9f6f992bf390efc3276de430fee6411cc310b386a71e013ff6e8cd6aa99c05",59243165],"model-15.bin":[154184,"1361298405a7a7a195bc96326fd96f714cbf225c01d7681c697f7fa957009bb0",63437511],"wasm-00.bin":[4194304,"e57a2dc68da91d1e3159014e74969a0fdd1e929c5db739f3e07f947b2761ac2f",63591736],"wasm-01.bin":[4194304,"f14364af5b3a7a2f3bc1a8aa46fd4e59e63f0164bcda29e51a096b7947ca280e",67786081],"wasm-02.bin":[2821646,"0da3716fee58186e7f92aa633772839ffafddd090c989566e40ccee16905791d",71980426]};
const base=new URL('./',import.meta.url);
let session,ort,voice,vocab,phonemize,store;
const report=(stage,extra={})=>postMessage({stage,...extra});
const limit=(promise,ms=2000)=>Promise.race([promise,new Promise(r=>setTimeout(r,ms))]);
async function checked(name,res){
 if(!res?.ok)throw Error('HTTP '+(res?.status||0));
 const bytes=new Uint8Array(await res.arrayBuffer());
 if(bytes.length!==assets[name][0])throw Error('文件不完整');
 const digest=await crypto.subtle.digest('SHA-256',bytes);
 if(Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')!==assets[name][1])throw Error('校验不一致');
 return bytes;
}
let localPack=null;
async function get(name,progress){
 const url=new URL(name,base).href;
 const size=assets[name][0];
 if(localPack){
   const start=assets[name][2];
   return checked(name,new Response(localPack.slice(start,start+size)));
 }
 if(store)try{
   const cached=await limit(store.match(url));
   if(cached)return await checked(name,cached);
 }catch{}
 const buf=new Uint8Array(size);
 let offset=0;
 for(let attempt=0;attempt<5;attempt++){
   const ac=new AbortController();
   let timer;
   function pulse(){clearTimeout(timer);timer=setTimeout(()=>ac.abort(),45000)}
   pulse();
   try{
     if(offset===size)offset=0;
     const headers=offset?{Range:'bytes='+offset+'-'}:{};
     const res=await fetch(url,{headers,cache:attempt?'reload':'default',signal:ac.signal});
     if(res.status===206){
       if(!res.headers.get('content-range')?.startsWith('bytes '+offset+'-')){
         offset=0;throw Error('续传位置不符')
       }
     }else if(res.status===200)offset=0;
     else{offset=0;throw Error('HTTP '+res.status)}
     if(res.headers.get('content-type')?.includes('text/html'))throw Error('收到网页，未收到模型');
     const reader=res.body.getReader();
     while(true){
       const {done,value}=await reader.read();
       if(done)break;
       if(offset+value.length>size){offset=0;throw Error('数据长度异常')}
       buf.set(value,offset);offset+=value.length;pulse();progress(offset);
     }
     if(offset!==size)throw Error('传输中断');
     const bytes=await checked(name,new Response(buf));
     if(store)try{await limit(store.put(url,new Response(bytes)))}catch{}
     return bytes;
   }catch(e){
     const reason=ac.signal.aborted?'45 秒无数据':/fetch|network|terminated/i.test(e.message)?'网络中断':e.message;
     if(attempt===4)throw Error(name+' · '+reason+'，可导入语音包');
     if(offset>=size)offset=0;
     report(name+' · '+reason+' · 重试 '+(attempt+1)+'/4');
     await new Promise(r=>setTimeout(r,800*(attempt+1)));
   }finally{clearTimeout(timer)}
 }
}
async function load(){
 report('加载本站语音组件');
 try{store=await limit(caches.open('lilt-heart-static-v1'))}catch{}
 ort=await import('./ort.wasm.min.mjs');
 phonemize=(await import('./phonemizer.js')).phonemize;
 vocab=await (await fetch(new URL('vocab.json',base))).json();
 const names=Object.keys(assets),total=names.reduce((a,n)=>a+assets[n][0],0);
 let loaded=0,index=0,done=0;
 const files={},partial={};let last=0;
 function progress(name,n){
   partial[name]=n;
   if(Date.now()-last<300)return;
   last=Date.now();
   report('下载本站语音包 '+done+'/'+names.length,{loaded:loaded+Object.values(partial).reduce((x,y)=>x+y,0),total});
 }
 async function download(){
   while(index<names.length){
     const name=names[index++];
     const data=await get(name,n=>progress(name,n));delete partial[name];
     files[name]=data;
     loaded+=data.length;done++;
     report((localPack?'读取本地语音包 ':'本站语音包 ')+done+'/'+names.length,{loaded:loaded+Object.values(partial).reduce((x,y)=>x+y,0),total});
   }
 }
 report('读取本站语音包',{loaded,total});
 await Promise.all([download(),download()]);
 voice=new Float32Array(files['heart.bin'].buffer);
 function join(prefix){
   return new Blob(names.filter(n=>n.startsWith(prefix)).sort().map(n=>files[n]));
 }
 report('初始化 Kokoro');
 ort.env.wasm.numThreads=1;
 ort.env.wasm.wasmPaths={mjs:new URL('ort-wasm-simd-threaded.mjs',base).href};
 ort.env.wasm.wasmBinary=new Uint8Array(await join('wasm-').arrayBuffer());
 const stream=join('model-').stream().pipeThrough(new DecompressionStream('gzip'));
 for(const n of names)delete files[n];
 const data=new Uint8Array(await new Response(stream).arrayBuffer());
 session=await ort.InferenceSession.create(data,{executionProviders:['wasm'],graphOptimizationLevel:'basic',enableCpuMemArena:false});
}
async function render(text,rate){
 const parts=[]
 for(let s of text.replace(/[’]/g,"'").split(/([,;:.!?]+)/)){
 if(!s.trim())continue
 parts.push(/^[,;:.!?]+$/.test(s)?s:(await phonemize(s.trim(),'en-us')).join(' '))
 }
 const ipa=parts.join(' ').replace(/ ([,;:.!?])/g,'$1').replaceAll('r','ɹ').replaceAll('ʲ','j').replaceAll('x','k').replaceAll('ɬ','l')
 const ids=Array.from(ipa,t=>vocab[t]).filter(Boolean)
 if(!ids.length||ids.length>350)throw Error('请检查英文或缩短句子')
 const tokens=new ort.Tensor('int64',BigInt64Array.from([0,...ids,0],BigInt),[1,ids.length+2])
 const style=new ort.Tensor('float32',voice.slice((ids.length-1)*256,ids.length*256),[1,256])
 const speed=new ort.Tensor('float32',Float32Array.of(rate),[1]);
 let result;
 try{
   result=await session.run({tokens,style,speed});
   const x=result[session.outputNames[0]].data;
   let peak=0;for(const v of x)peak=Math.max(peak,Math.abs(v));
   if(!(peak>.001)||!Number.isFinite(peak))throw Error('Empty audio');
   const wave=new Float32Array(x.length);
   for(let i=0;i<x.length;i++)wave[i]=.83*x[i]/peak;
   return wave;
 }finally{
   for(const t of [tokens,style,speed,...Object.values(result||{})])t.dispose?.();
 }
}
self.onmessage=async({data:{line,rate,pack}})=>{
 try{
   if(!session){localPack=pack;await load();localPack=null}
   const parts=line.match(/.{1,155}(?:\s+|$)|.{1,155}/gs)||[];
   const waves=[];
   for(const part of parts){
     if(!/[a-z]/i.test(part))continue;
     report('合成语音',{part:waves.length+1,count:parts.length});
     waves.push(await render(part.trim(),rate));
   }
   if(!waves.length)throw Error('Empty audio');
   postMessage({waves},waves.map(w=>w.buffer));
 }catch(e){postMessage({error:String(e.message||e).slice(0,200)})}
};
