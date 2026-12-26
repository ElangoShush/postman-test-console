"""Create a public catalog. Default exports curated NV templates + names only for other tests.
Full manual request mode requires review; never exports scripts, examples or collection values."""
import argparse,json,re
from pathlib import Path
p=argparse.ArgumentParser()
p.add_argument('collection',type=Path);p.add_argument('output',type=Path)
p.add_argument('--reviewed-full',action='store_true',help='Enable other raw request definitions after administrator review of all URLs, headers and bodies')
a=p.parse_args()
doc=json.loads(a.collection.read_text()); out=[]
def scripts(n):return sum(bool(''.join(e.get('script',{}).get('exec',[])).strip()) for e in n.get('event',[]))
def walk(items,path=(), inherited=0):
 for i in items:
  if 'item' in i:walk(i['item'],path+(i['name'],),inherited+scripts(i));continue
  r=i.get('request')
  if not isinstance(r,dict):continue
  nv=path and 'Number Verification v2.0.0'==path[0]
  entry={'id':str(len(out)+1),'path':list(path),'name':i['name'],'method':r.get('method','GET'),'scripted':bool(inherited+scripts(i))}
  if nv or a.reviewed_full:
   # allow only explicitly enumerated request fields; do not copy examples, scripts or auth credentials.
   u=r.get('url',{}); url=u if isinstance(u,str) else u.get('raw','')
   h=[]
   for v in r.get('header',[]):
    if v.get('disabled') or not v.get('key'):continue
    name=v['key'];val=str(v.get('value',''))
    if name.lower() in ('authorization','cookie','proxy-authorization','x-api-key','x-pop-consumer-id','x-pop-phone-hash') and '{{' not in val:
     val='{{'+re.sub(r'[^A-Za-z0-9]+','_',name).upper()+'}}'
    h.append({'key':name,'value':val})
   b=r.get('body',{});mode=b.get('mode','none')
   body=b.get('raw','') if mode=='raw' else [{'key':v.get('key',''),'value':v.get('value','')} for v in b.get('urlencoded',[]) if not v.get('disabled')] if mode=='urlencoded' else ''
   entry.update(url=url,headers=h,mode=mode,body=body,enabled=True)
   if nv:
    # Curated translation of the supplied NV test scripts; no script evaluation.
    name=i['name'];missing='missing technical scope' in name
    if name.startswith('Authorize -'):
     entry['url']='{{AUTHORIZATION_ENDPOINT}}?redirect_uri={{INPUT_REDIRECT_URI}}&response_type=code&client_id={{INPUT_CLIENT_ID}}&scope={{NV_SCOPE}}&state={{STATE}}&prompt=none'
     entry['kind']='authorize';entry['technicalScope']='' if missing else ('number-verification:device-phone-number:read' if 'device-phone-number' in path[1] else 'number-verification:verify')
     entry['headers']=[]
    elif name.startswith('Token Request'):
     entry['kind']='token';entry['saveToken']='ACCESS_TOKEN_MISSING_SCOPE' if missing else ('ACCESS_TOKEN_VERIFY' if 'device-phone-number' in path[1] else 'ACCESS_TOKEN_VALID_PHONENUMBER1');entry['expected']=200
    else:
     entry['kind']='nv'
     # Invalid-token examples use harmless dummy literals, not credentials.
     for header in h:
      if header['value'] in ('{{bearer_token_02j9}}','{{bearer_token_0ppj}}'):header['value']='Bearer invalid-test-token'
     if 'missing_phone_number' in name:entry['body']='{}'
     for e in i.get('event',[]):
      if e.get('listen')=='test':
       m=re.search(r'checkHttpStatusCode\(pm,\s*(\d{3})\)', '\n'.join(e.get('script',{}).get('exec',[])))
       if m:entry['expected']=int(m.group(1))
  else:entry['enabled']=False
  out.append(entry)
walk(doc['item'],inherited=scripts(doc))
a.output.parent.mkdir(parents=True,exist_ok=True)
a.output.write_text(json.dumps({'name':doc['info']['name'],'requests':out},ensure_ascii=False,separators=(',',':')))
print(f'{len(out)} indexed; {sum(x["enabled"] for x in out)} executable templates')
