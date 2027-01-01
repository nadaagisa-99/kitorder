// KitOrder v5.1: same-origin merchant API; keep login token in HttpOnly cookie.
// Never return a session token in the response body or cache user data.
const API='https://script.google.com/macros/s/AKfycbxd85KT62-LLLNslipiOKZ0qyZS9SlnIkc3duXMHqeC9QNmyt_PRsM1u9OUJUjkD2U/exec';
const COOKIE='__Host-kitorder_session';
const PUBLIC=new Set(['authPublicConfig','authOwnerSalt','authOwnerLogin','authOwnerRequest','authOwnerSet','trackOrder']);
const PRIVATE=new Set(['authMe','authLogout','authWorkspaceList','authWorkspaceCreate','authWorkspaceArchive','authWorkspaceRestore','authWorkspacePurge','authReminderList','authPushStatus','authPushSave','authPushRemove','authPushTest','list','listTrash','archiveRecord','restoreRecord','shareTracking','getQrisImage','saveSettings','saveOrder','editOrder','updateOrder','addPayment','saveCustomer','saveProduct']);
const LOGIN=new Set(['authOwnerLogin','authOwnerSet']);
function reply(body,status=200,cookie){
 const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff'};
 if(cookie)headers['Set-Cookie']=cookie;
 return new Response(JSON.stringify(body),{status,headers});
}
function clearCookie(){return COOKIE+'=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0';}
function readCookie(request){
 const val=(request.headers.get('Cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(COOKIE+'='));
 const token=val?val.slice(COOKIE.length+1):'';
 return /^ks_[a-f0-9]{64}$/.test(token)?token:'';
}
export async function onRequest({request}){
 if(request.method!=='POST')return reply({ok:false,error:'Metode tidak tersedia.'},405);
 const origin=new URL(request.url).origin;
 if(request.headers.get('Origin')!==origin||!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json'))return reply({ok:false,error:'Permintaan lintas situs ditolak.'},403);
 if(!['same-origin',null].includes(request.headers.get('Sec-Fetch-Site')))return reply({ok:false,error:'Permintaan lintas situs ditolak.'},403);
 let input;try{const raw=await request.text();if(raw.length>1100000)throw Error();input=JSON.parse(raw);if(input?.action!=='saveSettings'&&raw.length>160000)throw Error();}catch{return reply({ok:false,error:'Permintaan tidak valid.'},400);}
 const action=input?.action, data=input?.data&&typeof input.data==='object'&&!Array.isArray(input.data)?input.data:{},tenant=typeof input?.tenant==='string'?input.tenant:'';
 if(!PUBLIC.has(action)&&!PRIVATE.has(action))return reply({ok:false,error:'Aksi tidak tersedia.'},400);
 const token=readCookie(request);
 if(action==='authLogout'&&!token)return reply({ok:true,data:{loggedOut:true}},200,clearCookie());
 if(PRIVATE.has(action)&&!token)return reply({ok:false,error:'Sesi berakhir. Silakan masuk kembali.'});
 try{
  const out=await fetch(API,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({action,data,tenant,key:PUBLIC.has(action)?'':token}),redirect:'follow'});
  if(!out.ok)throw Error('backend');
  const result=await out.json();
  if(action==='authLogout'&&(result.ok||/Sesi (tidak valid|berakhir)/i.test(result.error||'')))return reply({ok:true,data:{loggedOut:true}},200,clearCookie());
  if(!result.ok)return reply({ok:false,error:String(result.error||'Permintaan gagal.').slice(0,250)},200,action==='authMe'&&/Sesi (tidak valid|berakhir)/i.test(result.error||'')?clearCookie():undefined);
  if(LOGIN.has(action)){
   const session=result.data||{},k=session.key;
   if(session.role!=='owner'||!/^ks_[a-f0-9]{64}$/.test(k||'')||!Number.isFinite(session.expires))throw Error('invalid session');
   const max=Math.min(30*86400,Math.max(0,Math.floor((session.expires-Date.now())/1000)));
   const cookie=COOKIE+'='+k+'; Path=/; Secure; HttpOnly; SameSite=Strict'+(data.remember===true?'; Max-Age='+max:'');
   return reply({ok:true,data:{cookie:true,role:'owner',expires:session.expires}},200,cookie);
  }
  if(action==='authMe'&&result.data?.role==='owner'&&result.data.remember===true&&Number.isFinite(result.data.sessionExpires)){
   const max=Math.min(30*86400,Math.max(0,Math.floor((result.data.sessionExpires-Date.now())/1000)));
   if(max>0)return reply({ok:true,data:result.data},200,COOKIE+'='+token+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+max);
  }
  return reply({ok:true,data:result.data});
 }catch(_){return reply({ok:false,error:'Layanan backend belum dapat dihubungi. Coba lagi.'},200);}
}
