export const limit=8*1024*1024
export const hex=(n,width=2)=>n.toString(16).toUpperCase().padStart(width,'0')
export function bytes(text){
  if(text.startsWith('"'))return Buffer.from(text.slice(1),'ascii')
  const s=text.replace(/\s/g,'')
  if(!/^(?:[0-9a-f]{2})+$/i.test(s))throw Error('Use hex pairs or prefix ASCII with "')
  return Buffer.from(s,'hex')
}
export class Editor{
  pos=0
  marks=new Map()
  undoStack=[]
  redoStack=[]
  serial=0
  version=0
  saved=0
  constructor(data=Buffer.alloc(0)){
    if(data.length>limit)throw Error('8 MiB limit')
    this.data=Buffer.from(data)
  }
  get dirty(){return this.saved!==this.version}
  go(n){this.pos=Math.max(0,Math.min(n,this.data.length))}
  inspect(le){
    const b=this.data,p=this.pos,n=b.length-p
    if(!n)return 'EOF'
    const order=le?'LE':'BE'
    const fields=['Dec '+b[p],'Bin '+b[p].toString(2).padStart(8,'0'),order]
    if(n>=2)fields.push('U16 '+b['readUInt16'+order](p))
    if(n>=4)fields.push('U32 '+b['readUInt32'+order](p),'I32 '+b['readInt32'+order](p))
    return fields.join('  ')
  }
  write(buf,insert=false){
    this.change(insert?0:Math.min(buf.length,this.data.length-this.pos),buf)
  }
  change(count,buf){
    const p=this.pos
    if(count<0||p+count>this.data.length||!count&&!buf.length)throw Error('No bytes selected')
    if(this.data.length-count+buf.length>limit)throw Error('8 MiB limit')
    const after=new Map()
    for(const [at,note] of this.marks){
      if(at<p)after.set(at,note)
      else if(at>=p+count)after.set(at+buf.length-count,note)
      else if(at<p+buf.length)after.set(at,note)
    }
    const record={p,before:this.version,after:++this.serial,old:Buffer.from(this.data.subarray(p,p+count)),
      next:Buffer.from(buf),marks:this.marks,updated:after}
    this.apply(record,true)
    this.undoStack.push(record)
    if(this.undoStack.length>256)this.undoStack.shift()
    this.redoStack=[]
  }
  apply(r,forward){
    const [a,b]=forward?[r.old,r.next]:[r.next,r.old]
    if(a.length===b.length)b.copy(this.data,r.p)
    else this.data=Buffer.concat([this.data.subarray(0,r.p),b,this.data.subarray(r.p+a.length)])
    this.marks=forward?r.updated:r.marks
    this.version=forward?r.after:r.before
    this.go(r.p+(forward?b.length:0))
  }
  history(redo=false){
    const [from,to]=redo?[this.redoStack,this.undoStack]:[this.undoStack,this.redoStack]
    if(!from.length)return
    const r=from.pop()
    this.apply(r,redo)
    to.push(r)
  }
  mark(note){
    if(note&&!this.marks.has(this.pos)&&this.marks.size>=64)throw Error('64 marks maximum')
    if(note)this.marks.set(this.pos,note)
    else this.marks.delete(this.pos)
  }
  nextMark(){
    const list=[...this.marks.keys()].sort((a,b)=>a-b)
    if(list.length)this.go(list.find(n=>n>this.pos)??list[0])
  }
  find(pattern,next=false){
    if(!pattern.length)throw Error('Empty pattern')
    let i=this.data.indexOf(pattern,this.pos+(next?1:0))
    if(i<0)i=this.data.indexOf(pattern)
    if(i<0)throw Error('Not found')
    this.go(i)
  }
  replace(pattern,replacement){
    if(!pattern.length||!this.data.subarray(this.pos,this.pos+pattern.length).equals(pattern))
      throw Error('Find a match first')
    this.change(pattern.length,replacement)
  }
  difference(other,backwards=false){
    // Visit each editable byte once. A longer reference contributes one
    // additional stop at EOF, where the next reference byte can be appended.
    const last=this.data.length-1+Number(other.length>this.data.length)
    if(backwards){
      for(let i=this.pos-1;i>=0;i--)if(this.data[i]!==other[i])return this.go(i)
      for(let i=last;i>=this.pos;i--)if(this.data[i]!==other[i])return this.go(i)
    }else{
      for(let i=this.pos+1;i<=last;i++)if(this.data[i]!==other[i])return this.go(i)
      for(let i=0;i<=Math.min(last,this.pos);i++)if(this.data[i]!==other[i])return this.go(i)
    }
    throw Error('Files match')
  }
}
