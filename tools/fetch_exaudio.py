"""抓教育部詞條頁的「例句音檔編號」→ ex_audio.json：{詞目id:[每個例句的音檔編號或0]}，順序與 ex.json 相同。
音檔網址：https://sutian.moe.edu.tw/media/senn/mp3/imtong/leku/{編號//1000}/{編號}.mp3
以羅馬字逐句對應（頁面每個播放鈕旁都有該句羅馬字）；已抓過的詞目不重抓。"""
import json,re,html,unicodedata,pathlib,urllib.request,time
from concurrent.futures import ThreadPoolExecutor
ROOT=pathlib.Path(__file__).resolve().parent.parent
EX=json.loads((ROOT/'ex.json').read_text(encoding='utf-8'))
OUT=ROOT/'ex_audio.json'
old=json.loads(OUT.read_text(encoding='utf-8')) if OUT.exists() else {}
N=lambda s:re.sub(r'[\s\-‑–—]+','',unicodedata.normalize('NFC',html.unescape(s))).lower()
RX=re.compile(r'data-src="/media/senn/mp3/imtong/leku/\d+/(\d+)\.mp3".*?播放例句(.*?)</span>',re.S)
def one(k):
    for t in range(3):
        try:
            h=urllib.request.urlopen(urllib.request.Request('https://sutian.moe.edu.tw/zh-hant/su/%s/'%k,headers={'user-agent':'Mozilla/5.0'}),timeout=40).read().decode('utf-8')
            break
        except Exception as e:
            if t==2: return k,None
            time.sleep(2*(t+1))
    pg={}
    for m in RX.finditer(h): pg.setdefault(N(re.sub(r'<[^>]+>','',m.group(2))),int(m.group(1)))
    return k,[pg.get(N(r[1]),0) for r in EX[k]]
todo=[k for k in EX if k not in old]
print('todo',len(todo))
with ThreadPoolExecutor(12) as ex:
    for i,(k,v) in enumerate(ex.map(one,todo)):
        if v is not None: old[k]=v
        if i%1000==999: OUT.write_text(json.dumps(old,separators=(',',':')),encoding='utf-8'); print(i+1,flush=True)
OUT.write_text(json.dumps(old,separators=(',',':')),encoding='utf-8')
tot=sum(len(v) for v in old.values());ok=sum(1 for v in old.values() for x in v if x)
print('words',len(old),'examples',tot,'with audio',ok)
