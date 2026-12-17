import json, sys
with open('C:/Users/harit/AppData/Local/Temp/logs.json','r',encoding='utf-8') as f:
    for line in f:
        line=line.strip()
        if not line.startswith('{'): continue
        try:
            d=json.loads(line)
            msg=d.get('message','')[:600]
            if msg and 'DeprecationWarning' not in msg and 'url.parse' not in msg:
                code=d.get('responseStatusCode','-')
                path=d.get('requestPath','-')
                print(f"[{code}] {path}: {msg}\n---")
            for sub in d.get('logs',[]):
                m=sub.get('message','')
                if m and 'DeprecationWarning' not in m and 'url.parse' not in m:
                    print(f"  >> {m[:500]}")
        except Exception as e: pass
