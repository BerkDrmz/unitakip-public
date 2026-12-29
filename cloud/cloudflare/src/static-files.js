// Client routes live after #. A missing file must never become a cacheable HTML application.
export async function staticFiles(request,assets){
  const response=await assets.fetch(request);
  const url=new URL(request.url);
  const media=/^\/(assets|manzara)\//.test(url.pathname);
  if(media && (response.status===404 || response.headers.get("content-type")?.startsWith("text/html")))
    return new Response(null,{status:404,headers:{"Cache-Control":"no-store"}});
  if(response.status===404&&!media&&request.method==="GET"&&request.headers.get("sec-fetch-mode")==="navigate"&&
    !/^\/(?:api|auth)(?:\/|$)/.test(url.pathname)&&!url.pathname.includes(".")){
    return assets.fetch(new URL("/",url));
  }
  return response;
}
