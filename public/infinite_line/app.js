'use strict'
const $=id=>document.getElementById(id), icons={
reset:'M3 11a9 9 0 1 1 2 7M3 4v7h7',download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
grid:'M5 5h.5M12 5h.5M19 5h.5M5 12h.5M12 12h.5M19 12h.5M5 19h.5M12 19h.5M19 19h.5',
full:'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',play:'M6 4v16l13-8Z',pause:'M7 5h2v14H7ZM15 5h2v14h-2Z',
prev:'M18 5v14L7 12ZM5 5v14',next:'M6 5v14l11-7ZM19 5v14',loop:'M3 11V9a3 3 0 0 1 3-3h14l-3-3m0 6 3-3M21 13v2a3 3 0 0 1-3 3H4l3-3m0 6-3-3',
left:'M20 12H4l6-6m0 12-6-6',right:'M4 12h16l-6-6m0 12 6-6',trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
pen:'M4 16 17 3l4 4L8 20l-5 1ZM14 6l4 4',curve:'M2 19C16 19 8 5 22 5M2 17v4m20-18v4',
wave:'M2 10Q7 4 12 10T22 10M2 16Q7 10 12 16T22 16',plus:'M12 4v16M4 12h16',close:'M5 5l14 14M5 19 19 5'}
const icon=k=>'<svg width="18" height="18" viewBox="0 0 24 24" fill="'+(['play','pause','prev','next'].includes(k)?'currentColor':'none')+'" stroke="currentColor" stroke-width="'+(k==='grid'?3:1.8)+'" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="'+icons[k]+'"/></svg>'
document.querySelectorAll('[data-icon]').forEach(el=>el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon)))
const cfg={},N=480,ns='http://www.w3.org/2000/svg',tau=Math.PI*2
const controls=[
['stroke','width','Espessura',1,100,36,1,' px'],['stroke','scale','Escala',15,95,64,1,'%'],
['motion','hold','Permanência',0,8,2,.1,' s'],['motion','dur','Transição',.2,5,1.2,.1,' s'],
['fx','twist','Torção',-180,180,0,1,'°'],['fx','wave','Onda',0,100,0,1,'%'],['fx','rip','Ondulação radial',0,100,0,1,'%']]
function fill(el){el.style.setProperty('--p',100*(el.value-el.min)/(el.max-el.min)+'%')}
for(const [group,id,title,min,max,val,step,unit] of controls){
 const wrap=$(group);wrap.className='sliders'
 wrap.insertAdjacentHTML('beforeend','<label>'+title+'<output id="'+id+'Out"></output><input id="'+id+'" type="range" min="'+min+'" max="'+max+'" step="'+step+'" value="'+val+'"></label>')
 const el=$(id)
 el.oninput=()=>{const before=cfg.hold+cfg.dur;cfg[id]=+el.value;fill(el);$(id+'Out').textContent=cfg[id].toFixed(step<1?1:0).replace('.',',')+unit
 if(before&&group==='motion')pos*=period()/before}
 el.oninput()
}
let timeout
function tell(s){$('msg').hidden=false;$('msg').textContent=s;clearTimeout(timeout);timeout=setTimeout(()=>$('msg').hidden=true,4800)}
// Rebuild only geometric attributes, never attach imported markup.
function read(xml,name){
 const doc=new DOMParser().parseFromString(xml,'image/svg+xml')
 if(doc.documentElement.localName!=='svg'||doc.querySelector('parsererror'))throw Error('SVG inválido')
 const shapes=[...doc.querySelectorAll('path,circle,ellipse,rect,polygon,polyline,line,use,text,image')].filter(s=>!s.closest('defs,clipPath,mask,symbol,pattern,marker'))
 if(shapes.length!==1)throw Error('use uma única linha contínua')
 const s=shapes[0],tag=s.localName
 if(['use','text','image'].includes(tag))throw Error('converta em caminho')
 const p=document.createElementNS(ns,tag)
 for(const a of 'd points x y width height rx ry cx cy r x1 x2 y1 y2'.split(' '))if(s.hasAttribute(a))p.setAttribute(a,s.getAttribute(a))
 if(tag==='path'&&(p.getAttribute('d')?.match(/m/gi)||[]).length!==1)throw Error('o caminho deve ter apenas um subtraçado')
 const transforms=[]
 for(let a=s;a;a=a.parentElement)if(a.hasAttribute('transform'))transforms.unshift(a.getAttribute('transform'))
 p.setAttribute('transform',transforms.join(' '))
 const mat=p.transform.baseVal.consolidate()?.matrix||new DOMMatrix(),len=p.getTotalLength()
 if(!Number.isFinite(len)||len<=0)throw Error('caminho vazio')
 const at=t=>new DOMPoint(...xy(p.getPointAtLength(t*len))).matrixTransform(mat)
 function xy(a){return [a.x,a.y]}
 const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
 const dense=[at(0)],arc=[0]
 for(let i=1;i<=N*2;i++){const q=at(i/(N*2));arc.push(arc[i-1]+dist(q,dense[i-1]));dense.push(q)}
 const total=arc.at(-1)
 if(!isFinite(total)||total<=0)throw Error('forma inválida')
 const closed=dist(dense[0],dense.at(-1))<total*.00001
 let j=1
 const pts=Array.from({length:N+1},(_,i)=>{
 const t=i*total/N
 while(j<arc.length-1&&arc[j]<t)j++
 const f=(t-arc[j-1])/(arc[j]-arc[j-1]||1)
 return ['x','y'].map(k=>dense[j-1][k]*(1-f)+dense[j][k]*f)})
 for(let k=0;k<2;k++){let v=pts.map(q=>q[k]),mid=(Math.min(...v)+Math.max(...v))/2;pts.forEach(q=>q[k]-=mid)}
 const size=2*Math.max(...pts.flat().map(Math.abs))
 if(!size)throw Error('forma pequena demais')
 pts.forEach(q=>{q[0]/=size;q[1]/=size})
 if(closed)pts[N]=pts[0]
 return {pts,name,closed}
}
// Find the least travel across both directions and every possible seam.
function match(a,b){
 if(!a.closed&&b.closed){let [y,x]=match(b,a);return [x,y]}
 let best=Infinity,start=0,dir=1
 for(let d of [1,-1])for(let i=0;i<(a.closed?N:1);i++){
 let score=0
 for(let j=0;j<N;j+=4){let x=a.pts[(i+j)%N],y=b.pts[d===1?j:N-j]
 score+=(x[0]-y[0])**2+(x[1]-y[1])**2}
 if(score<best){best=score;start=i;dir=d}}
 return [a.closed?a.pts.map((_,j)=>a.pts[(start+j)%N]):a.pts,dir===1?b.pts:b.pts.slice().reverse()]
}
let shapes=examples.map((s,i)=>read(s,'Asset-'+(10+i)+'.svg')),pairs=[],pos=0,playing=true,repeat=true,current=-1
const period=()=>cfg.hold+cfg.dur,total=()=>shapes.length*period()
const curves=[t=>t<.5?4*t**3:1-4*(1-t)**3,t=>t*t,t=>1-(1-t)**2,t=>t,t=>t*t*(3-2*t),t=>1-Math.cos(t*Math.PI*3)*(1-t)**3*(1+3*t)]
// Keep the full stroke inside the square, even at extreme distortions.
function frame(time){
 const pts=interpolate(time)
 const limit=(.499-cfg.width/2160)*100/cfg.scale
 let extent=0
 for(const [x,y] of pts)extent=Math.max(extent,Math.abs(x),Math.abs(y))
 if(extent<=limit)return pts
 return pts.map(([x,y])=>[x*limit/extent,y*limit/extent])
}
function interpolate(time){
 const slot=Math.floor(time/period()+1e-9),index=slot%pairs.length,[a,b]=pairs[index]
 const t=Math.max(0,(time-slot*period()-cfg.hold)/cfg.dur)
 if(!t)return a
 const f=curves[$('ease').selectedIndex](t),env=Math.sin(Math.PI*t)**2
 return a.map(([x,y],i)=>{
 x+=(b[i][0]-x)*f;y+=(b[i][1]-y)*f
 let angle=Math.hypot(x,y)*cfg.twist*tau/360*env*1.6
 let r=1+cfg.rip*.0025*env*Math.sin(6*Math.atan2(y,x)+tau*t)
 return [r*(x*Math.cos(angle)-y*Math.sin(angle)),r*(y*Math.cos(angle)+x*Math.sin(angle))+cfg.wave*.0014*env*Math.sin(11*x+tau*t)]
 })
}
function draw(canvas,pts,thumb=false,solid=false){
 const ctx=canvas.getContext('2d'),w=canvas.width
 ctx.clearRect(0,0,w,w)
 if(solid){ctx.fillStyle=$('bg').value;ctx.fillRect(0,0,w,w)}
 ctx.save();ctx.translate(w/2,w/2);ctx.scale(w,w)
 ctx.lineCap=ctx.lineJoin='round';ctx.lineWidth=thumb?.045:cfg.width/1080;ctx.strokeStyle=thumb?'#b3b0fd':$('ink').value
 ctx.beginPath();let k=thumb?.63:cfg.scale/100
 for(const [x,y] of pts)ctx.lineTo(x*k,y*k)
 ctx.stroke();ctx.restore()
}
function seek(i){pos=((i+shapes.length)%shapes.length)*period();setPlay(false);update();$('strip').children[current].scrollIntoView({block:'nearest',inline:'nearest'})}
function rebuild(){
 pairs=shapes.map((a,i)=>match(a,shapes[(i+1)%shapes.length]))
 const strip=$('strip');strip.replaceChildren();current=-1
 $('count').textContent=String(shapes.length).padStart(2,'0')
 shapes.forEach((s,i)=>{
 let btn=document.createElement('button');btn.title=s.name;btn.innerHTML='<span>'+String(i+1).padStart(2,'0')+'</span><canvas width="220" height="220"></canvas>';draw(btn.lastChild,s.pts,true);btn.onclick=()=>seek(i);strip.append(btn)
 })
 strip.insertAdjacentHTML('beforeend','<button id="add">'+icon('plus')+' SVG</button>');$('add').onclick=()=>$('upload').click()
 $('trash').disabled=shapes.length===1
 update()
}
function setPlay(v){playing=v;$('play').innerHTML=icon(v?'pause':'play')}
function update(){
 let i=Math.floor(pos/period()+1e-9)%shapes.length
 if(i!==current){current=i;[...$('strip').children].forEach((b,j)=>b.classList.toggle('active',i===j));$('left').disabled=!i;$('right').disabled=i===shapes.length-1}
 $('seek').value=pos/total();fill($('seek'))
 const fmt=t=>t.toFixed(1).padStart(4,'0').replace('.',',')
 document.querySelector('time').innerHTML='<strong>'+fmt(pos)+'</strong> / '+fmt(total())+' s'
 draw($('screen'),frame(pos))
}
$('play').onclick=()=>{if(pos>=total())pos=0;setPlay(!playing)}
$('prev').onclick=()=>seek(current-1);$('next').onclick=()=>seek(current+1)
$('seek').oninput=()=>{setPlay(false);pos=+$('seek').value*total();update()}
$('loop').onclick=()=>$('loop').setAttribute('aria-pressed',repeat=!repeat)
$('grid').onclick=()=>$('grid').setAttribute('aria-pressed',$('stage').classList.toggle('dots'))
$('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():$('stage').requestFullscreen()
$('bg').oninput=()=>$('stage').style.backgroundColor=$('bg').value
$('reset').onclick=()=>{for(const el of document.querySelectorAll('aside input')){el.value=el.defaultValue;el.oninput?.()}$('ease').selectedIndex=0}
function move(d){let i=current;shapes.splice(i+d,0,shapes.splice(i,1)[0]);rebuild();seek(i+d)}
$('left').onclick=()=>move(-1);$('right').onclick=()=>move(1)
$('trash').onclick=()=>{const i=current;shapes.splice(i,1);pos=0;rebuild();seek(Math.min(i,shapes.length-1))}
async function importFiles(files){
 let added=[],errors=[]
 for(let file of files)try{if(file.size>2000000)throw Error('limite de 2 MB');added.push(read(await file.text(),file.name))}catch(e){errors.push(file.name+' — '+e.message)}
 if(added.length){const i=shapes.length;shapes.push(...added);rebuild();seek(i)}
 if(errors.length)tell(errors.join(' • '))
}
$('upload').onchange=async e=>{await importFiles([...e.target.files]);e.target.value=''}
document.ondragover=e=>e.preventDefault()
document.ondrop=e=>{e.preventDefault();if(!dlg.open)importFiles([...e.dataTransfer.files])}
document.onkeydown=e=>{if(dlg.open||e.target.closest('button,input,select'))return
 if(e.code==='Space'){e.preventDefault();$('play').click()}
 if(e.key==='ArrowLeft')$('prev').click()
 if(e.key==='ArrowRight')$('next').click()}
let last=null
function tick(now){
 if(playing){pos+=Math.max(0,Math.min(.15,(now-(last??now))/1000));if(pos>=total()){pos=repeat?pos%total():total();if(!repeat)setPlay(false)}}
 last=now;update();requestAnimationFrame(tick)
}
rebuild();setPlay(true);requestAnimationFrame(tick)
const dlg=document.querySelector('dialog')
let busy=false,wasPlaying=false
function info(){
 const video=$('format').selectedIndex
 $('alpha').disabled=!!video
 if(video)$('alpha').checked=false
 $('info').textContent='Loop de '+total().toFixed(1).replace('.',',')+' s. '+(video?'Mantenha a aba ativa durante a gravação.':'Vetor animado para abrir no navegador ou usar em uma tag <img>.')
}
$('format').onchange=info
$('exp').onclick=()=>{wasPlaying=playing;setPlay(false);info();dlg.showModal()}
dlg.onclose=()=>setPlay(wasPlaying)
dlg.oncancel=e=>{if(busy)e.preventDefault()}
$('close').onclick=()=>dlg.close()
function svgExport(w,fps){
 const values=[],times=[],k=cfg.scale*10.8
 function add(time){
 const pts=frame(time)
 values.push('M'+pts.map(([x,y])=>(540+x*k).toFixed(2)+' '+(540+y*k).toFixed(2)).join(' '))
 times.push((time/total()).toFixed(8))
 }
 for(let i=0;i<pairs.length;i++){
 add(i*period()+1e-9)
 const frames=Math.ceil(cfg.dur*fps)
 for(let j=1;j<frames;j++)add(i*period()+cfg.hold+j*cfg.dur/frames)
 }
 times[0]='0'
 const bg=$('alpha').checked?'':'<rect width="1080" height="1080" fill="'+$('bg').value+'"/>'
 return new Blob(['<svg xmlns="'+ns+'" width="'+w+'" height="'+w+'" viewBox="0 0 1080 1080">'+bg+'<path fill="none" stroke="'+$('ink').value+'" stroke-width="'+cfg.width+'" stroke-linecap="round" stroke-linejoin="round" d="'+values[0]+'"><animate attributeName="d" calcMode="discrete" dur="'+total().toFixed(3)+'s" repeatCount="indefinite" keyTimes="'+times.join(';')+'" values="'+values.join(';')+'"/></path></svg>'],{type:'image/svg+xml'})
}
async function videoExport(w,fps){
 const c=document.createElement('canvas');c.width=c.height=w
 draw(c,frame(0),false,true)
 const stream=c.captureStream(fps)
 try{
 const rec=new MediaRecorder(stream,{mimeType:'video/webm',videoBitsPerSecond:12000000}),chunks=[]
 const result=new Promise((resolve,reject)=>{
 rec.ondataavailable=e=>chunks.push(e.data)
 rec.onstop=()=>resolve(new Blob(chunks,{type:'video/webm'}))
 rec.onerror=reject})
 rec.start()
 const start=performance.now()
 await new Promise(done=>{
 function record(){
 const t=(performance.now()-start)/1000
 if(t>=total()){rec.stop();done();return}
 draw(c,frame(t),false,true)
 $('info').textContent='Gravando '+Math.floor(100*t/total())+'% · mantenha esta aba ativa'
 requestAnimationFrame(record)}
 record()})
 return await result
 }finally{stream.getTracks().forEach(t=>t.stop())}
}
$('save').onclick=async()=>{
 function lock(v){busy=v;dlg.querySelectorAll('button,select,input').forEach(e=>e.disabled=v)}
 const video=$('format').selectedIndex,w=+$('size').value,fps=+$('fps').value
 lock(true)
 try{
 const blob=video?await videoExport(w,fps):svgExport(w,fps)
 if(!blob.size)throw Error()
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='infinite-line.'+(video?'webm':'svg');a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);dlg.close()
 }catch(e){$('info').textContent='Falha na exportação. Tente SVG ou use o Chrome.'}
 finally{lock(false);$('alpha').disabled=!!video}
}
