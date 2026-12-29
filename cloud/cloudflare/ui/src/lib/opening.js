// A hint for the public landscape only. Never use it for access or UI state.
const key="kadran-acilis";
export function openingHint(){
  try{return localStorage.getItem(key)==="panel"?"panel":"giris";}
  catch{return "giris";}
}
export function rememberOpening(type){
  if(type!=="panel"&&type!=="giris")return;
  try{if(localStorage.getItem(key)!==type)localStorage.setItem(key,type);}catch{}
}
export function discardPoster(){
  const poster=window.__skyPoster;
  if(!poster)return;
  delete window.__skyPoster;
  poster.cancel();
  poster.frame.remove();
}
