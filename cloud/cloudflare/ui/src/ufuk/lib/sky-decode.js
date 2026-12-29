/*
  WebKit decodes a photograph on the thread that asks for it. In the drawing worker that
  stops the mountain for 40-60 ms right after a tap, so a second worker opens the files
  and hands the finished bitmap over a direct channel.
*/
export function decodeFor(port){
  const running=new Map();
  port.onmessage=async({data:{id,url,priority,cancel}})=>{
    if(cancel){running.get(id)?.abort();return;}
    const job=new AbortController();running.set(id,job);
    try{
      const res=await fetch(url,{signal:job.signal,priority});
      if(!res.ok||!res.headers.get("content-type")?.startsWith("image/"))throw Error("image");
      const bitmap=await createImageBitmap(await res.blob());
      if(job.signal.aborted)bitmap.close();
      else port.postMessage({id,bitmap},[bitmap]);
    }catch{port.postMessage({id});}
    finally{running.delete(id);}
  };
}
export function decodeWith(port){
  const waiting=new Map();let next=0;
  port.onmessage=({data:{id,bitmap}})=>{
    const done=waiting.get(id);waiting.delete(id);
    if(done)done(bitmap);else bitmap?.close();
  };
  // Resolves with a bitmap, or null when the file cannot be read (the caller tries the next one).
  return (url,signal,priority)=>new Promise((ok,fail)=>{
    const id=++next;
    if(signal.aborted)return fail(signal.reason);
    const stop=()=>{clearTimeout(late);waiting.delete(id);port.postMessage({id,cancel:true});fail(signal.reason);};
    signal.addEventListener("abort",stop,{once:true});
    const late=setTimeout(()=>{waiting.delete(id);signal.removeEventListener("abort",stop);ok(null);},15000);
    waiting.set(id,bitmap=>{clearTimeout(late);signal.removeEventListener("abort",stop);ok(bitmap||null);});
    port.postMessage({id,url,priority});
  });
}
