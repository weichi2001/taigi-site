"""下載教育部辭典的「分類索引」：每個分類頁（/zh-hant/hunlui/N/）標題是「大類——小類」。
輸出 hunlui.json：{ "小類": ["大類", 分類頁編號] }；同名小類出現在兩個大類時，記在 "_dup"。"""
import json,re,urllib.request,urllib.error,pathlib,sys
from concurrent.futures import ThreadPoolExecutor
HERE=pathlib.Path(__file__).resolve().parent.parent
SU='https://sutian.moe.edu.tw/zh-hant/hunlui/%d/'
def get(n):
    for _ in range(3):
        try:
            r=urllib.request.urlopen(urllib.request.Request(SU%n,headers={'user-agent':'Mozilla/5.0'}),timeout=30)
            return r.read().decode('utf-8','replace')
        except urllib.error.HTTPError as e:
            if e.code==404: return None
        except Exception: pass
    return False
PAT=re.compile(r'([^\s<>：:—]{1,12})——([^\s<>—]{1,24})')
def one(n):
    h=get(n)
    if not h: return n,None,h
    t=re.sub(r'<script.*?</script>|<style.*?</style>','',h,flags=re.S)
    m=None
    for tag in ('h1','h2','title'):
        mm=re.search(r'<%s[^>]*>(.*?)</%s>'%(tag,tag),t,re.S)
        if mm:
            m=PAT.search(re.sub(r'<[^>]+>','',mm.group(1)))
            if m: break
    if not m: m=PAT.search(re.sub(r'<[^>]+>',' ',t))
    return n,(m.group(1),m.group(2)) if m else None,None
out={};dup={};dbg={}
with ThreadPoolExecutor(8) as ex:
    for n,r,h in ex.map(one,range(1,260)):
        if r is None and h is None and False: pass
        if r:
            big,small=r
            if small in out and out[small][0]!=big: dup.setdefault(small,[out[small][0]]).append(big)
            else: out[small]=[big,n]
        else: dbg[n]='none' if h is None else 'err'
out['_dup']=dup
(HERE/'hunlui.json').write_text(json.dumps(out,ensure_ascii=False,indent=0),encoding='utf-8')
print(len(out)-1,'小類；重名',len(dup),'；沒抓到',len(dbg))
