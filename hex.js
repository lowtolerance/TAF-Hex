import {Editor,bytes,hex} from './model.js'

const safe=s=>String(s).replace(/[^ -~]/g,'?')
const modes=[['Hex',16,2],['Dec',10,3],['Bin',2,8]]
const commands=['Open','Save','Find','Next','Replace','Go','Compare','Mark','View','Quit']
const help=[
  'TAF-HEX   /   Press Esc or F1 to return',
  'Arrows, Home/End, PgUp/Dn or click a byte.',
  'Tab: ASCII / numbers   Ins: insert / overwrite',
  'Type a complete number to edit. Esc cancels.',
  'Delete removes a byte. Ctrl-Z / Ctrl-Y undo/redo.',
  'F1 opens a file. F2 always saves a new copy.',
  'F3 hex pairs or " followed by text. F4 next.',
  'F5 replaces the current match. F6 hex offset.',
  'F7 compare. Ctrl-D jumps to next difference.',
  'F8 note (empty removes). Ctrl-N next note.',
  'F9 base. Ctrl-E endian. F10 quit. ? help.',
  'Session notes are separate from file bytes.'
]
export async function hexApp(ui){
  const {load,save,initial,compare,read,check}=ui.services
  const pointer=read?null:ui.openPointer?.()
  let rev=0,layout='',editor=new Editor(),name='Untitled',other,otherName
  let mode=0,ascii=false,insert=false,le=true,top=0,pending='',pattern,msg='? Help   Tab ASCII   Ins mode   Ctrl-E endian   Ctrl-Z undo'
  let showHelp=false
  const flush=()=>pointer?pointer.flush(rev):ui.flush()
  const input=async()=>{
    const e=read?await read():pointer?await pointer.read():await ui.key()
    check?.()
    return e?.key??e
  }
  function bar(y,label,fg=0,bg=11){
    const w=ui.cols
    ui.screen.put(0,y,safe(label).slice(0,w).padEnd(w),{fg,bg})
  }
  async function ask(label,value=''){
    rev++
    for(;;){
      bar(ui.rows-1,(label+' > '+value+'_').slice(-ui.cols))
      flush()
      const k=await input()
      if(!k)continue
      if(k.name==='escape')return null
      if(k.name==='enter')return value
      if(k.name==='backspace')value=value.slice(0,-1)
      if(k.name==='char'&&/^[ -~]$/.test(k.ch)&&value.length<256)value+=k.ch
    }
  }
  async function discard(){
    return !editor.dirty||await ask('Discard edits? Type YES')==='YES'
  }
  async function openFile(path){
    editor=new Editor(await load(path))
    name=path;other=pattern=null;top=0
  }
  async function compareFile(path){
    other=await load(path);otherName=path
    msg='Compare active. Ctrl-D next difference'
  }
  const explain=e=>e.code==='EEXIST'?'Destination exists. Choose a new name.':e.code?'File unavailable':safe(e.publicMessage||e.message)
  try{
    try{if(initial)await openFile(initial);if(compare)await compareFile(compare)}
    catch(e){msg=explain(e)}
    for(;;){
      check?.()
      const {screen:b,cols:w,rows:h}=ui
      const [label,base,digits]=modes[mode],stride=digits+1
      const count=[32,16,8,4,2].find(n=>12+n*(stride+1)<=w)||1
      const ax=11+stride*count,height=Math.max(1,h-6),step=Math.floor(w/10)
      const {data,pos,marks}=editor,row=Math.floor(pos/count)
      top=Math.max(0,Math.min(row,Math.max(top,row-height+1)))
      const small=w<40||h<13
      const shape=[w,h,top,mode,showHelp].join(',')
      if(layout!==shape){layout=shape;rev++}
      b.clear();b.hideCursor()
      if(small)bar(0,'Resize to 40x13 or F10 to quit')
      else if(showHelp)help.forEach((line,i)=>bar(i,line,15,1))
      else{
        bar(0,' TAF / HEX '+(editor.dirty?'* ':'  ')+label+' '+(insert?'INS':'OVR')+' '+(ascii?'ASCII':'NUM')+'   '+data.length+' B   '+name)
        b.put(1,1,'OFFSET',{fg:8})
        for(let i=0;i<count;i++)b.put(10+i*stride,1,hex(i).padStart(digits),{fg:11})
        b.put(ax,1,'ASCII'.slice(0,count),{fg:11})
        for(let y=0;y<height;y++){
          const offset=(top+y)*count
          if(offset>data.length)break
          b.put(0,y+2,hex(offset,8),{fg:y+top===row?14:8})
          for(let j=0;j<count&&offset+j<=data.length;j++){
            const p=offset+j,n=data[p],sel=p===pos
            const diff=other&&n!==other[p]
            const text=n===undefined?'-'.repeat(digits):n.toString(base).toUpperCase().padStart(digits,'0')
            const fg=diff?12:marks.has(p)?14:n===0?8:7
            const style=focus=>sel?{fg:0,bg:focus?11:7}:{fg}
            b.put(10+j*stride,y+2,sel&&pending?pending.padEnd(digits,'_'):text,style(!ascii))
            b.put(ax+j,y+2,n===undefined?'+':n>=32&&n<127?String.fromCharCode(n):'.',style(ascii))
          }
        }
        bar(h-4,' @'+hex(pos,8)+'  '+editor.inspect(le),15,4)
        const ref=other?'Ref '+(pos<other.length?hex(other[pos]):'EOF')+' / '+other.length+' B '+otherName:''
        bar(h-3,' '+ref+(marks.has(pos)?'  Note: '+marks.get(pos):''),14,0)
        bar(h-2,' '+msg,11,0)
        commands.forEach((v,i)=>b.put(i*step,h-1,((i+1)+' '+v).slice(0,step).padEnd(step),{fg:i%2?0:15,bg:i%2?7:4}))
      }
      flush()
      const k=await input()
      if(!k||k.name==='refresh'||k.name==='resize')continue
      let c=k.ctrl?'ctrl-'+k.name:k.name
      if(showHelp){if(c==='escape'||c==='f1'||k.action==='press'||k.ch==='?')showHelp=false;continue}
      if(small&&c!=='f10')continue
      if(k.action){
        if(k.action==='wheel')c=k.deltaRows>0?'down':'up'
        else if(k.action!=='press'||k.button!==0)continue
        else if(k.row===h-1&&k.col<step*10)c='f'+(1+Math.floor(k.col/step))
        else if(k.row>=2&&k.row<h-4&&k.col>=10&&k.col<ax+count){
          const a=k.col>=ax,j=a?k.col-ax:Math.floor((k.col-10)/stride)
          if(j>=count)continue
          ascii=a;editor.go((top+k.row-2)*count+j);pending=''
          continue
        }else continue
      }
      msg=''
      if(c!=='char')pending=''
      try{
        if(c==='f10'){if(await discard())return;continue}
        if(c==='ctrl-h'||(c==='char'&&!ascii&&k.ch==='?')){pending='';showHelp=true;continue}
        if(c==='char'){
          if(ascii&&/^[ -~]$/.test(k.ch))editor.write(Buffer.from(k.ch),insert)
          else if(!ascii&&/^[0-9a-f]$/i.test(k.ch)&&parseInt(k.ch,16)<base){
            pending+=k.ch.toUpperCase()
            if(pending.length===digits){
              const n=parseInt(pending,base);pending=''
              if(n>255)throw Error('Use a value from 0 to 255')
              editor.write(Buffer.from([n]),insert)
            }
          }
          continue
        }
        const delta={left:-1,right:1,up:-count,down:count,pageup:-height*count,pagedown:height*count,home:-Infinity,end:Infinity}[c]
        if(delta)editor.go(pos+delta)
        if(c==='insert')insert=!insert
        if(c==='tab')ascii=!ascii
        if(c==='delete'&&pos<data.length)editor.change(1,Buffer.alloc(0))
        if(c==='ctrl-z'||c==='ctrl-y')editor.history(c==='ctrl-y')
        if(c==='ctrl-e')le=!le
        if(c==='ctrl-n'){editor.nextMark();msg=marks.get(editor.pos)||'No marks'}
        if(c==='ctrl-d'){if(other)editor.difference(other);else msg='F7 opens a comparison'}
        if(c==='f1'){
          const path=await ask('Open path')
          if(path&&await discard())await openFile(path)
        }
        if(c==='f2'){
          const path=await ask('Save new copy')
          if(path){await save(path,data);name=path;editor.saved=editor.version;msg='Saved '+path}
        }
        if(c==='f3'){
          const q=await ask('Find hex or "text')
          if(q){pattern=bytes(q);editor.find(pattern);msg='Match at '+hex(editor.pos,8)}
        }
        if(c==='f4'&&pattern)editor.find(pattern,true)
        if(c==='f5'){
          if(!pattern)throw Error('F3 finds a pattern first')
          const q=await ask('Replace match with hex or "text')
          if(q)editor.replace(pattern,bytes(q))
        }
        if(c==='f6'){
          const q=await ask('Hex offset')
          if(q){if(!/^(0x)?[0-9a-f]+$/i.test(q)||parseInt(q,16)>data.length)throw Error('Offset outside file');editor.go(parseInt(q,16))}
        }
        if(c==='f7'){
          const path=await ask('Compare path (blank clears)')
          if(path)await compareFile(path)
          else if(path==='')other=null
        }
        if(c==='f8'){
          const note=await ask('Note',marks.get(pos)||'')
          if(note!==null)editor.mark(note)
        }
        if(c==='f9'){mode=(mode+1)%3;ascii=false}
      }catch(e){msg=explain(e)}
    }
  }finally{pointer?.close()}
}
