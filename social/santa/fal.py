import sys,json,base64,time,urllib.request
def du(p):
    mt='image/png' if p.endswith('png') else 'image/jpeg'
    return f"data:{mt};base64,"+base64.b64encode(open(p,'rb').read()).decode()
def req(url,data=None):
    r=urllib.request.Request(url,data=json.dumps(data).encode() if data is not None else None,headers={"Authorization":"Key x","Content-Type":"application/json"},method="POST" if data is not None else "GET")
    return json.load(urllib.request.urlopen(r,timeout=120))
def run(model,args):
    j=req(f"https://queue.fal.run/{model}",args)
    su,ru=j['status_url'],j['response_url']
    while True:
        s=req(su)
        if s['status']=='COMPLETED': return req(ru)
        if s['status'] not in('IN_QUEUE','IN_PROGRESS'): raise SystemExit(s)
        time.sleep(4)
