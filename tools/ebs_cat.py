"""冊房分類：依台灣雲端書庫的 categories 代碼＋書名／簡介關鍵字，替 ebs.json 的書標上體裁。
體裁：小說、詩、散文、童書（繪本童謠）、漫畫、戲劇、語言（字典語音學習）、其他"""
import re,json,pathlib
ROOT=pathlib.Path(__file__).resolve().parent.parent
CAT={'300':'詩','116':'小說','124':'小說','614':'散文','320':'漫畫','60':'語言','20':'語言'}
# 書庫代碼不一定準，這些是人工看過簡介後定的（用書名片段比對）
OVR={'春光閘袂離':'其他','行旅':'詩','我隨意，你盡量':'散文','台味飄撇':'散文','湊陣':'小說','漂流的霧派':'詩',
'逆：叛之':'小說','四種花開':'其他','傲慢佮偏見':'小說','福摩思':'小說','都柏林人':'小說','一粒米':'散文','清靜歌':'其他',
'日子：台語曆日':'詩','阿烏會學游':'語言','咱來讀讀':'語言','給幼兒的一百個':'語言','小王子':'小說','台灣動物來唱名':'童書',
'台灣動物來唱歌':'童書','文學獎得獎':'其他','作家作品集':'其他','就愛這味':'其他','拉封丹':'小說','青瓦厝':'小說','銀河鐵道':'小說',
'你無聽--過ê格林':'童書','槍聲':'小說','月落胭脂巷':'小說'}
def genre(title,m):
    for k,v in OVR.items():
        if k in title: return v
    t=title;d=(m or {}).get('description','')[:300];cs=(m or {}).get('categories',[])
    if re.search(r'漫畫',t): return '漫畫'
    if re.search(r'劇本|名劇',t): return '戲劇'
    if re.search(r'詩',t) and not re.search(r'詩人$',t): return '詩'
    if re.search(r'小說',t): return '小說'
    if re.search(r'散文',t): return '散文'
    for c in cs:
        if c in CAT: return CAT[c]
    if '66' in cs or '140' in cs or '325' in cs or '633' in cs: return '童書'
    if re.search(r'長篇|短篇|小說|故事集',d): return '小說'
    if re.search(r'詩集|詩作|詩人|的詩|新詩',d): return '詩'
    if re.search(r'散文|隨筆|札記',d): return '散文'
    return '其他'
if __name__=='__main__':
    meta=json.loads((ROOT/'ebs_meta.json').read_text(encoding='utf-8'))
    out={b[1]:genre(b[2],meta.get(b[1])) for b in json.loads((ROOT/'ebs.json').read_text(encoding='utf-8'))}
    (ROOT/'ebs_cat.json').write_text(json.dumps(out,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
    print(len(out))
