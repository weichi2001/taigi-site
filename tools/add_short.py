#!/usr/bin/env python3
"""把你自己的影片轉成適合短影音頁播放的格式，並登記到 shorts.json。
用法：python3 tools/add_short.py 影片檔.mp4 "標題" [id]
輸出：shorts/<id>.mp4（直式 720x1280、H.264、faststart）、shorts/<id>.jpg（封面）
shorts.json 一出現任何一支影片，戲台的短影音就會改用這批自有影片（原生播放、最順）。"""
import json,os,subprocess,sys,hashlib
src=sys.argv[1];title=sys.argv[2] if len(sys.argv)>2 else os.path.splitext(os.path.basename(src))[0]
vid=sys.argv[3] if len(sys.argv)>3 else hashlib.md5(open(src,'rb').read(1<<20)).hexdigest()[:8]
os.makedirs('shorts',exist_ok=True)
out=f'shorts/{vid}.mp4';pos=f'shorts/{vid}.jpg'
subprocess.run(['ffmpeg','-loglevel','error','-y','-i',src,'-vf','scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2:black,fps=30','-c:v','libx264','-preset','medium','-crf','26','-pix_fmt','yuv420p','-c:a','aac','-b:a','96k','-movflags','+faststart',out],check=True)
subprocess.run(['ffmpeg','-loglevel','error','-y','-ss','0.5','-i',out,'-frames:v','1','-q:v','4',pos],check=True)
d={'videos':[]}
if os.path.exists('shorts.json'):d=json.load(open('shorts.json'))
d['videos']=[v for v in d['videos'] if v['id']!=vid]+[{'id':vid,'src':out,'poster':pos,'title':title}]
json.dump(d,open('shorts.json','w'),ensure_ascii=False,indent=1)
print('ok',out,round(os.path.getsize(out)/1e6,1),'MB')
