import json,urllib.request,datetime,concurrent.futures as cf,sys
def one(d):
    u=f"https://www.services-rte.com/cms/open_data/v1/balancing_volumes_prices/volumes/table?startDate={d:%d/%m/%Y}"
    for k in range(3):
        try:
            v=json.load(urllib.request.urlopen(u,timeout=60))['values']
            if not v: return d,None,None
            r=[(x['date'][11:16],(x.get('tso_mutual_emergency') or {}).get('rise'),(x.get('tso_mutual_emergency') or {}).get('drop')) for x in v]
            up=[(t,a) for t,a,b in r if a]; dn=[(t,b) for t,a,b in r if b]
            return d,up,dn
        except Exception as e: err=e
    return d,'ERR',str(err)[:60]
a=datetime.date.fromisoformat(sys.argv[1]); b=datetime.date.fromisoformat(sys.argv[2])
days=[a+datetime.timedelta(i) for i in range((b-a).days+1)]
with cf.ThreadPoolExecutor(4) as ex:
    res=sorted(ex.map(one,days))
nodata=[d for d,u,x in res if u is None]; err=[d for d,u,x in res if u=='ERR']
print('days',len(res),'no data',len(nodata),(nodata[0],nodata[-1]) if nodata else '','errors',len(err))
for d,u,x in res:
    if u and u!='ERR': print(d,'hausse',len(u),'qh, max',max(v for t,v in u),'MWh/qh', u[0][0],'→',u[-1][0])
    if x and u!='ERR' and x: print(d,'baisse',len(x),'qh, max',max(v for t,v in x))
