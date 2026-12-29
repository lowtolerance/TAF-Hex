import {styleBars} from './chrome.js'
import {Editor,bytes,hex} from './model.js'

const safe=s=>String(s).replace(/[^ -~]/g,'?')
const modes=[['Hex',16,2],['Dec',10,3],['Bin',2,8]]
const commands=['Open','Save','Find','Next','Replace','Go','Compare','Mark','View','Quit']
// These rows are also the complete fallback for actions hidden by a narrow footer.
const help=[
  'TAF / HEX      Esc or F1 returns',
  'Arrows  Home/End  PgUp/Dn  Click byte',
  'Tab ASCII/numbers   Ins insert/replace',
  'Type a byte. Esc cancels. Del removes.',
  'Ctrl-Z undo  Ctrl-Y redo  Ctrl-E endian',
  'F1 Open   F2 Save new copy   F10 Quit',
  'F3 Find hex pairs or "text   F4 Next',
  'F5 Replace match   F6 Go to hex offset',
  'F7 Compare  Ctrl-D/P next/prev diff',
  'Ctrl-L split  Ctrl-R use reference byte',
  'F8 Note (blank clears) Ctrl-N next note',
  'F9 Hex / Dec / Bin    Ctrl-G Help',
  'Notes last only for this session.'
]
// Size by whole labels. Paint and hit-test the same intervals, including
// multi-digit function keys. Always retain Open, Save, Help and Quit.
function footer(width,ascii){
  // Some terminals scroll after a write into the bottom-right cell.
  width--
  const items=commands.map((label,i)=>({key:'f'+(i+1),label:'F'+(i+1)+' '+label}))
  const quit=items.pop(),guide={key:'help',label:ascii?'^G Help':'? Help'}
  let spare=width-guide.label.length-quit.label.length-1
  const shown=[]
  for(const item of items){
    if(spare<item.label.length+1)break
    shown.push(item)
    spare-=item.label.length+1
  }
  shown.push(guide,quit)
  let left=0
  return shown.map(({key,label},i)=>{
    const extra=Math.floor(spare/(shown.length-i))
    spare-=extra
    const start=left
    left+=label.length+extra+Number(i<shown.length-1)
    return {key,label,start,end:left}
  })
}
const fits=(w,h)=>w>=40&&h>=13
export async function hexApp(ui){
  const {load,save,initial,compare,read,check}=ui.services
  const pointer=read||ui.capabilities?.pointer===false?null:ui.openPointer?.()
  let rev=0,layout='',editor=new Editor(),name='Untitled',other,otherName
  let mode=0,ascii=false,insert=false,le=true,top=0,pending='',pattern,msg='Tab ASCII  Ins mode  Ctrl-Z undo'
  let showHelp=false,previousCount,split=true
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
    layout=''
    for(;;){
      const {cols:w,rows:h}=ui
      const small=!fits(w,h)
      if(small){
        ui.screen.clear()
        bar(0,'Esc cancel / 40x13')
      }else{
        const prefix=label+' > '
        bar(h-1,prefix+value.slice(-(w-prefix.length-1))+'_')
      }
      flush()
      const k=await input()
      if(!k)continue
      if(k.name==='escape')return null
      if(small||!fits(ui.cols,ui.rows)||k.action)continue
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
    other=await load(path);otherName=path;split=true
    msg='Ctrl-D/P diffs  ^L split  ^R use ref'
  }
  const explain=e=>e.code==='EEXIST'?'Destination exists. Choose a new name.':e.code?'File unavailable':safe(e.publicMessage||e.message)
  try{
    try{if(initial)await openFile(initial);if(compare)await compareFile(compare)}
    catch(e){msg=explain(e)}
    for(;;){
      check?.()
      const {screen:b,cols:w,rows:h}=ui
      const [label,base,digits]=modes[mode],stride=digits+1
      const paired=!!other&&split
      const count=(pointer&&w<80?[8,4,2]:[32,16,8,4,2]).find(n=>12+n*(stride+1)+(paired?n*stride:0)<=w)||1
      const ax=11+stride*count,rx=ax+count+1,height=Math.max(1,h-6)
      const {data,pos,marks}=editor,row=Math.floor(pos/count)
      // Preserve the first visible byte across mode and column changes.
      if(previousCount!==undefined && previousCount!==count)top=Math.floor(top*previousCount/count)
      previousCount=count
      top=Math.max(0,Math.min(row,Math.max(top,row-height+1)))
      const small=!fits(w,h)
      const actions=small?[]:footer(w,ascii)
      const shape=[w,h,top,mode,showHelp,ascii,paired,data.length].join(',')
      if(layout!==shape){layout=shape;rev++}
      b.clear();b.hideCursor()
      if(small)bar(0,editor.dirty?'Edits held / 40x13':'F10 Quit / 40x13')
      else if(showHelp)help.forEach((line,i)=>bar(i,pointer?line:line.replace('  Click byte',''),15,1))
      else{
        const heading='TAF / HEX'+(editor.dirty?'* ':'  ')+label+' '+(insert?'INS':'OVR')+' '+(ascii?'ASCII':'NUM')+' '+data.length+'B '
        const room=w-heading.length
        bar(0,heading+(name.length>room?'~'+name.slice(1-room):name))
        b.put(1,1,'OFFSET',{fg:8})
        for(let i=0;i<count;i++)b.put(10+i*stride,1,hex(i).padStart(digits),{fg:11})
        b.put(ax,1,paired&&count<=4?'A':'ASCII',{fg:11})
        if(paired)b.put(rx,1,'REF',{fg:14})
        const format=n=>n===undefined?'-'.repeat(digits):n.toString(base).toUpperCase().padStart(digits,'0')
        for(let y=0;y<height;y++){
          const offset=(top+y)*count
          if(offset>data.length)break
          b.put(0,y+2,hex(offset,8),{fg:y+top===row?14:8})
          for(let j=0;j<count&&offset+j<=data.length;j++){
            const p=offset+j,n=data[p],sel=p===pos
            const diff=other&&n!==other[p]
            const text=format(n)
            const fg=diff?12:marks.has(p)?14:n===0?8:7
            const style=focus=>sel?{fg:0,bg:focus?11:7}:{fg}
            b.put(10+j*stride,y+2,sel&&pending?pending.padEnd(digits,'_'):text,style(!ascii))
            b.put(ax+j,y+2,n===undefined?'+':n>=32&&n<127?String.fromCharCode(n):'.',style(ascii))
            if(paired)b.put(rx+j*stride,y+2,format(other[p]),sel?{fg:0,bg:diff?12:14}:{fg:diff?12:8})
          }
        }
        const fields=editor.inspect(le).split('  ')
        let inspect=' @'+hex(pos,8)
        while(fields.length&&inspect.length+2+fields[0].length<=w)inspect+='  '+fields.shift()
        bar(h-4,inspect,15,4)
        const ref=other?'Ref '+(pos<other.length?hex(other[pos]):'EOF')+' / '+other.length+' B '+otherName:''
        const details=ref+(marks.has(pos)?'  Note: '+marks.get(pos):'')
        bar(h-3,details?' '+details:fields.join(' '),14,0)
        bar(h-2,' '+msg,11,0)
        actions.forEach(({label,start,end},i)=>b.put(start,h-1,label.padEnd(end-start),{fg:i%2?0:15,bg:i%2?7:4}))
      }
      styleBars(ui, [0,h-4,h-3,h-2,h-1])
      flush()
      const k=await input()
      if(!k||k.name==='refresh'||k.name==='resize')continue
      if(ui.cols!==w||ui.rows!==h||k.action&&k.revision!=null&&k.revision!==rev)continue
      let c=k.ctrl?'ctrl-'+k.name:k.name
      if(showHelp){if(c==='escape'||c==='f1'||k.action==='press'||k.ch==='?')showHelp=false;continue}
      if(small){
        if(c==='f10'&&!editor.dirty)return
        continue
      }
      if(k.action){
        if(k.action==='wheel')c=k.deltaRows>0?'down':'up'
        else if(k.action!=='press'||k.button!==0)continue
        else if(k.row===h-1){
          const target=actions.find(a=>a.start<=k.col&&k.col<a.end)
          if(!target)continue
          c=target.key
        }
        else if(k.row>=2&&k.row<h-4&&k.col>=10){
          const a=k.col>=ax&&k.col<ax+count
          const x=k.col-(paired&&k.col>=rx?rx:10)
          if(!a&&x%stride===digits)continue
          const j=a?k.col-ax:Math.floor(x/stride)
          if(j>=count || (top+k.row-2)*count+j>data.length)continue
          ascii=a;editor.go((top+k.row-2)*count+j);pending=''
          continue
        }else continue
      }
      msg=''
      if(c!=='char'&&c!=='help'&&c!=='ctrl-g'&&c!=='ctrl-h')pending=''
      try{
        if(c==='f10'){if(await discard())return;continue}
        if(c==='help'||c==='ctrl-g'||c==='ctrl-h'||(c==='char'&&!ascii&&k.ch==='?')){showHelp=true;continue}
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
        if(c==='ctrl-d'||c==='ctrl-p'||c==='ctrl-l'||c==='ctrl-r'){
          if(!other){msg='F7 opens a comparison';continue}
          if(c==='ctrl-l')split=!split
          else if(c==='ctrl-r'){
            if(pos>=other.length)msg='No reference byte at this offset'
            else if(data[pos]===other[pos])msg='Bytes already match'
            else{editor.write(other.subarray(pos,pos+1));msg='Used reference byte. Ctrl-Z undoes.'}
          }else editor.difference(other,c==='ctrl-p')
        }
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
