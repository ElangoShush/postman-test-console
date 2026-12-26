export function parseEnvironment(doc) {
 if(!doc || !Array.isArray(doc.values)||typeof doc.name!=='string'||!doc.name.trim()) throw Error('Select a valid Postman environment JSON.');
 const vars=Object.create(null); const disabled=new Set();
 for(const v of doc.values) {if(typeof v.key!=='string'||!v.key.trim()||v.key.startsWith('-')) continue;
 if(Object.hasOwn(vars,v.key)) throw Error('Duplicate environment variable: '+v.key);
 vars[v.key]=String(v.value??'');if(v.enabled===false)disabled.add(v.key);}
 return {name:doc.name,vars,disabled};
}
export function resolve(value,vars,missing=new Set()) {
 let s=String(value??'');for(let k=0;k<10;k++){let next=s.replace(/\{\{([^{}]+)\}\}/g,(all,key)=>Object.hasOwn(vars,key.trim())?String(vars[key.trim()]):all);if(next===s)break;s=next;}
 for(const m of s.matchAll(/\{\{([^{}]+)\}\}/g))missing.add(m[1]); return s;
}
export function activeVariables(env){return Object.fromEntries(Object.entries(env.vars).filter(([k])=>!env.disabled.has(k)));}
export function parseCollection(doc){
 if(!doc?.info?.name||!Array.isArray(doc.item))throw Error('Select a Postman collection v2.1 JSON.');
 const out=[]; const count=n=>(n.event||[]).some(e=>e.script?.exec?.join?.('').trim());
 function walk(items,path=[],scripted=count(doc),scope=doc.variable||[],auth=doc.auth){
 for(const i of items){const has=scripted||count(i);const local=[...scope,...(i.variable||[])];const a=i.auth||auth;
 if(Array.isArray(i.item)){walk(i.item,[...path,i.name],has,local,a);continue;}
 const r=i.request;if(!r||typeof r!=='object')continue;
 const u=r.url;const mode=r.body?.mode||'none';
 out.push({id:'local-'+out.length,path,name:i.name,method:r.method||'GET',url:typeof u==='string'?u:u?.raw||'',headers:(r.header||[]).filter(x=>!x.disabled&&x.key).map(x=>({key:x.key,value:x.value??''})),mode,body:mode==='raw'?r.body.raw||'':mode==='urlencoded'?(r.body.urlencoded||[]).filter(x=>!x.disabled):'',auth:r.auth||a,scope:Object.fromEntries(local.filter(v=>v.key&&!v.disabled).map(v=>[v.key,String(v.value??'')])),scripted:Boolean(has),enabled:true});}}
 walk(doc.item);return {name:doc.info.name,requests:out};
}
const forbidden=/^(host|cookie|content-length|connection|origin|referer|user-agent|accept-encoding|transfer-encoding|upgrade|date|via|keep-alive|sec-.*|proxy-.*|access-control-request-.*)$/i;
export function buildRequest(r,env) {
 const vars={...(r.scope||{}),...activeVariables(env)};const missing=new Set();
 const need=(v)=>resolve(v,vars,missing);
 // Resolve query placeholders as encoded components, preserving host/path substitutions.
 const raw=String(r.url);const ix=raw.indexOf('?');let url=need(ix<0?raw:raw.slice(0,ix));
 if(ix>=0){const q=raw.slice(ix+1).split('&').map(p=>{const j=p.indexOf('=');if(j<0)return need(p);return need(p.slice(0,j))+'='+p.slice(j+1).replace(/\{\{([^{}]+)\}\}/g,(a,k)=>encodeURIComponent(need(a)));});url+='?'+q.join('&');}
 let headers=new Headers();for(const h of r.headers||[]){if(!h.key)continue;const key=need(h.key);if(forbidden.test(key))throw Error('Browser-managed header is unsupported: '+key);headers.append(key,need(h.value));}
 const auth=r.auth;if(auth&&auth.type!=='noauth'&&!headers.has('authorization')){
 const a=Object.fromEntries((auth[auth.type]||[]).map(v=>[v.key,v.value]));if(auth.type==='bearer')headers.set('Authorization','Bearer '+need(a.token));else if(auth.type==='basic')headers.set('Authorization','Basic '+btoa(need(a.username)+':'+need(a.password)));else if(auth.type==='apikey'){if(a.in==='query'){const u=new URL(url);u.searchParams.set(need(a.key),need(a.value));url=u.href;}else{const k=need(a.key);if(forbidden.test(k))throw Error('Forbidden auth header');headers.set(k,need(a.value));}}else throw Error('Unsupported auth: '+auth.type+' — set the Authorization header manually.');}
 const method=String(r.method).toUpperCase();if(!['GET','HEAD','POST','PUT','PATCH','DELETE','OPTIONS'].includes(method))throw Error('Unsupported method');
 let body;if(!['GET','HEAD'].includes(method)){if(r.mode==='raw'){body=need(r.body);}else if(r.mode==='urlencoded'){body=new URLSearchParams((r.body||[]).map(v=>[need(v.key),need(v.value)])).toString();if(!headers.has('content-type'))headers.set('content-type','application/x-www-form-urlencoded');}else if(r.mode!=='none')throw Error('Unsupported body mode '+r.mode);}
 if(missing.size)throw Error('Unresolved variables: '+[...missing].join(', '));
 const u=new URL(url);if(u.protocol!=='https:'&&!(u.protocol==='http:'&&['localhost','127.0.0.1'].includes(u.hostname)))throw Error('HTTPS is required (loopback HTTP allowed for development).');if(u.username||u.password)throw Error('Credentials in URL not supported.');
 return {url:u.href,method,headers,body};
}
const bytes=new TextEncoder();const base64url=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
export async function assertion(env,endpoint){
 const v=activeVariables(env), alg=v.INPUT_JWT_SIGNING_ALGORITHM||'RS256', key=v.INPUT_PRIVATE_KEY, id=v.INPUT_CLIENT_ID;
 if(!id||!key)throw Error('Set INPUT_CLIENT_ID and INPUT_PRIVATE_KEY (PKCS#8 PEM).');
 const conf={RS256:[{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},{name:'RSASSA-PKCS1-v1_5'}],PS256:[{name:'RSA-PSS',hash:'SHA-256'},{name:'RSA-PSS',saltLength:32}],ES256:[{name:'ECDSA',namedCurve:'P-256'},{name:'ECDSA',hash:'SHA-256'}]}[alg];
 if(!conf)throw Error('Supported JWT signing algorithms: RS256, PS256, ES256.');
 if(!key.includes('BEGIN PRIVATE KEY'))throw Error('Private key must use unencrypted PKCS#8 PEM.');
 const raw=Uint8Array.from(atob(key.replace(/-----[^-]+-----|\s/g,'')),c=>c.charCodeAt(0));const privateKey=await crypto.subtle.importKey('pkcs8',raw,conf[0],false,['sign']);
 const now=Math.floor(Date.now()/1000), h={alg,typ:'JWT'};if(v.INPUT_JWT_KID)h.kid=v.INPUT_JWT_KID;
 const data=base64url(bytes.encode(JSON.stringify(h)))+'.'+base64url(bytes.encode(JSON.stringify({iss:id,sub:id,aud:v.INPUT_JWT_AUDIENCE||endpoint,iat:now,nbf:now-120,exp:now+120,jti:crypto.randomUUID()})));
 return data+'.'+base64url(await crypto.subtle.sign(conf[1],privateKey,bytes.encode(data)));
}
export async function hashPhone(value){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes.encode(value))),b=>b.toString(16).padStart(2,'0')).join('');}
export function redactHeaders(headers){return Object.fromEntries([...headers].map(([k,v])=>[k,/authorization|cookie|token|secret|key|hash/i.test(k)?'••••••••':v]));}
