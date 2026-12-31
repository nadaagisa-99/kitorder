// KitOrder: authenticated server-to-device Web Push gateway.
const enc = new TextEncoder();
const join = (...parts) => { const out = new Uint8Array(parts.reduce((n,p) => n+p.length,0)); let i=0; for(const p of parts){out.set(p,i);i+=p.length;} return out; };
const b64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
function dec(s){ if(typeof s!=='string'||!/^[A-Za-z0-9_-]+$/.test(s))throw Error('Invalid key');const a=atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4));return Uint8Array.from(a,c=>c.charCodeAt(0)); }
const json = (data,status=200) => new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
function cfg(env){ const c=JSON.parse(env.KITORDER_PUSH_CONFIG||'null'); if(!c?.token||!c.key?.d||!c.publicKey)throw Error('Push not configured');return c; }
function safeEqual(a,b){if(typeof a!=='string'||a.length!==b.length)return false;let v=0;for(let i=0;i<a.length;i++)v|=a.charCodeAt(i)^b.charCodeAt(i);return v===0;}
function pushURL(endpoint){ const u=new URL(endpoint);if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||!(/^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com)$/.test(u.hostname)||u.hostname.endsWith('.notify.windows.com')))throw Error('Unsupported push provider');return u; }
async function hkdf(ikm,salt,info,n){const key=await crypto.subtle.importKey('raw',ikm,'HKDF',false,['deriveBits']);return new Uint8Array(await crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt,info},key,n*8));}
async function authorize(c,origin){const header=b64(enc.encode(JSON.stringify({typ:'JWT',alg:'ES256'}))),body=b64(enc.encode(JSON.stringify({aud:origin,exp:Math.floor(Date.now()/1000)+21600,sub:c.subject})));const input=header+'.'+body;const k=await crypto.subtle.importKey('jwk',c.key,{name:'ECDSA',namedCurve:'P-256'},false,['sign']);const sig=new Uint8Array(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},k,enc.encode(input)));return 'vapid t='+input+'.'+b64(sig)+', k='+c.publicKey;}
async function encrypted(sub,notification){
 const ua=dec(sub.keys.p256dh),auth=dec(sub.keys.auth);
 if(ua.length!==65||ua[0]!==4||auth.length!==16)throw Error('Invalid subscription');
 const client=await crypto.subtle.importKey('raw',ua,{name:'ECDH',namedCurve:'P-256'},false,[]);
 const kp=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
 const server=new Uint8Array(await crypto.subtle.exportKey('raw',kp.publicKey));
 const shared=new Uint8Array(await crypto.subtle.deriveBits({name:'ECDH',public:client},kp.privateKey,256));
 const ikm=await hkdf(shared,auth,join(enc.encode('WebPush: info\0'),ua,server),32);
 const salt=crypto.getRandomValues(new Uint8Array(16)),cek=await hkdf(ikm,salt,enc.encode('Content-Encoding: aes128gcm\0'),16),nonce=await hkdf(ikm,salt,enc.encode('Content-Encoding: nonce\0'),12);
 const plaintext=join(enc.encode(JSON.stringify(notification)),Uint8Array.of(2));
 if(plaintext.length>2800)throw Error('Payload too large');
 const key=await crypto.subtle.importKey('raw',cek,{name:'AES-GCM'},false,['encrypt']);
 const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce,tagLength:128},key,plaintext));
 return join(salt,Uint8Array.of(0,0,16,0,server.length),server,cipher);
}
export async function onRequestGet(context){try{return json({publicKey:cfg(context.env).publicKey});}catch(_){return json({error:'Push unavailable'},503);}}
export async function onRequestPost(context){
 let c;try{c=cfg(context.env);}catch(_){return json({ok:false,error:'Push unavailable'},503);}
 const req=context.request;
 if(!safeEqual(req.headers.get('Authorization'),'Bearer '+c.token))return json({ok:false},401);
 try{
  const raw=await req.text();if(raw.length>12000)return json({ok:false},413);
  const {subscription:s,notification:n}=JSON.parse(raw);const url=pushURL(s.endpoint);
  const notification={title:String(n.title||'KitOrder').slice(0,100),body:String(n.body||'').slice(0,300),tag:String(n.tag||'kitorder').slice(0,80),url:'/'}; 
  const payload=await encrypted(s,notification),authorization=await authorize(c,url.origin);
  const result=await fetch(url.href,{method:'POST',redirect:'manual',headers:{Authorization:authorization,'Content-Encoding':'aes128gcm','Content-Type':'application/octet-stream',TTL:'3600',Urgency:'high'},body:payload});
  return json({ok:result.status>=200&&result.status<300,gone:result.status===404||result.status===410,status:result.status});
 }catch(_){return json({ok:false,error:'Push delivery failed'},400);}
}
