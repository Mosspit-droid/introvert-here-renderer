import subprocess,sys
V=sys.argv[1]=='v'
if V:
    OW,OH=1080,1920; card='../carollers/endcard-snow.mp4'; out='santa-v1.mp4'
    seg=[('vA.mp4',0,2.5,0),('vB2.mp4',0,5,0),('vC2.mp4',0,3.8,0),('vB2.mp4',4.9,5.0,1.4),('vD2.mp4',0,5,0),('vE.mp4',0,5,0),('vF5.mp4',0,4.6,0),('zv/%04d.png',None,None,0),(card,None,None,0)]
else:
    OW,OH=1920,1080; card='../carollers/wide/endcard-snow-w.mp4'; out='santa-wide-v1.mp4'
    seg=[('wA3.mp4',0,5,1.6),('wC.mp4',0.6,5,0),('wD1.mp4',0.8,5,0),('wD2.mp4',0,5,0),('wE5.mp4',0,4.6,0),('zw/%04d.png',None,None,0),(card,None,None,0)]
VF=f"scale={OW}:{OH},setsar=1,fps=30,settb=1/30,format=yuv420p"
ins=[];fl=[];t=0;starts=[]
for i,(f,a,b,hold) in enumerate(seg):
    if f.endswith('.png'): ins+=['-framerate','30','-i',f]; d=8.0; fl.append(f"[{i}:v]{VF}[v{i}]")
    elif f==card: ins+=['-i',f]; d=float(subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',f],capture_output=True,text=True).stdout); fl.append(f"[{i}:v]{VF}[v{i}]")
    else:
        ins+=['-i',f]; d=b-a+hold; tp=f",tpad=stop_mode=clone:stop_duration={hold}" if hold else ""
        fl.append(f"[{i}:v]trim={a}:{b},setpts=PTS-STARTPTS,{VF}{tp}[v{i}]")
    starts.append(t); t+=d
n=len(seg); fl.append("".join(f"[v{i}]" for i in range(n))+f"concat=n={n}:v=1:a=0,format=yuv420p[v]")
zoom_t=starts[-2]; card_t=starts[-1]; T=t
A=lambda k:f"aresample=44100,aformat=channel_layouts=stereo"
k=n; ains=[]; mix=[]
def add(f,ms,vol,extra=""):
    global k
    ains.extend(['-i',f]); fl.append(f"[{k}:a]{A(0)},volume={vol}{extra},adelay={int(ms)}|{int(ms)}[a{k}]"); mix.append(f"[a{k}]"); k+=1
add('sfx-fire.wav',0,0.5,f",aloop=loop=-1:size=2e9,atrim=0:{zoom_t},afade=t=out:st={zoom_t-0.6}:d=0.6")
if V:
    add('sfx-arrive.wav',(starts[1]+0.6)*1000,1.0)
    add('sfx-tick.wav',starts[2]*1000,0.35,f",atrim=0:{starts[4]-starts[2]},afade=t=out:st={starts[4]-starts[2]-0.5}:d=0.5")
    add('sfx-steps.wav',(starts[4]+0.3)*1000,0.8)
    add('sfx-climb.wav',(starts[5]+2.3)*1000,0.9)
else:
    add('sfx-arrive.wav',0.1*1000,1.0)
    add('sfx-tick.wav',3.0*1000,0.35,f",atrim=0:{starts[1]+0.5-3.0},afade=t=out:st={starts[1]-3.0}:d=0.5")
    add('sfx-steps.wav',(starts[1]+0.2)*1000,0.8)
    add('sfx-steps.wav',(starts[2]+0.2)*1000,0.8)
    add('sfx-climb.wav',(starts[3]+2.4)*1000,0.9)
add('sfx-wind.wav',zoom_t*1000,0.6,",afade=t=in:d=0.5,atrim=0:8.3,afade=t=out:st=7.6:d=0.6")
fl.append(f"[{n-1}:a]{A(0)},adelay={int(card_t*1000)}|{int(card_t*1000)}[ac]"); mix.append("[ac]")
fl.append("".join(mix)+f"amix=inputs={len(mix)}:duration=longest:normalize=0,atrim=0:{T}[a]")
cmd=['ffmpeg','-loglevel','error','-y']+ins+ains+['-filter_complex',";".join(fl),'-map','[v]','-map','[a]','-c:v','libx264','-profile:v','high','-level','4.1','-crf','18','-pix_fmt','yuv420p','-c:a','aac','-b:a','160k','-movflags','+faststart',out]
subprocess.run(cmd,check=True); print(out,round(T,2),[round(s,2) for s in starts])
