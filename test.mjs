import './check-host.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {Editor,bytes,limit} from './model.js'
import {local} from './storage.js'
import {hexApp} from './hex.js'
import {TerminalSession} from './vendor/src/session/index.js'
import {MemoryTransport} from './vendor/src/transport/memory.js'
import {makeCaps} from './vendor/src/term/caps.js'
import {runApp} from './vendor/src/runtime/index.js'

test('endian inspection, search, change length, annotations and history',()=>{
  const e=new Editor(bytes('01 02 03 04 01 02'))
  assert.match(e.inspect(true),/U16 513/)
  assert.match(e.inspect(false),/U16 258/)
  e.find(bytes('0102'),true)
  assert.equal(e.pos,4)
  e.mark('second')
  e.find(bytes('0102'),true)
  e.replace(bytes('0102'),bytes('"ABCD'))
  assert.equal(e.marks.get(6),'second')
  assert.equal(e.data.toString('hex'),'4142434403040102')
  e.history()
  assert.equal(e.marks.get(4),'second')
  assert.equal(e.dirty,false)
  e.history(true)
  assert.equal(e.dirty,true)
  assert.throws(()=>bytes('1ff'))
  assert.throws(()=>bytes('G0'))
})
test('EOF insert, delete, compare and bounds',()=>{
  const e=new Editor(bytes('0001'))
  e.write(bytes('ff'),true)
  assert.deepEqual(e.data,bytes('ff0001'))
  e.change(1,Buffer.alloc(0))
  e.difference(bytes('ff0102'))
  assert.equal(e.pos,2)
  e.write(bytes('02'))
  assert.throws(()=>e.difference(bytes('ff0102')),/match/)
  e.difference(bytes('aa0102'))
  assert.equal(e.pos,0)
  assert.throws(()=>new Editor(Buffer.alloc(limit+1)))
})
test('exclusive save preserves source',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'taf-hex-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const f=join(dir,'old.bin'),out=join(dir,'new.bin')
  await writeFile(f,bytes('1234'))
  const data=await local.load(f)
  data[0]=0
  await assert.rejects(local.save(f,data),{code:'EEXIST'})
  await local.save(out,data)
  assert.deepEqual(await readFile(f),bytes('1234'))
  assert.deepEqual(await readFile(out),bytes('0034'))
})
for(const mouse of [false,true])test(mouse?'mouse select and save':'CP437 numeric, ASCII and insert editing',async()=>{
  const wire=new MemoryTransport({caps:mouse?makeCaps('modern',{mouse:'sgr'}):makeCaps('ansi'),capacity:256})
  const s=new TerminalSession(wire)
  const source=bytes('00112233')
  let saved
  try{
    const task=runApp(s,hexApp,{initial:'test',load:()=>source,save:(path,data)=>{saved=[path,Buffer.from(data)]}})
    await delay(100)
    wire.send(Buffer.from(mouse?'\x1b[<0;14;3M\x1b[<0;14;3mFF':'AB\tZ\x1b[2~X'))
    await delay(80)
    wire.send(Buffer.from((mouse?'\x1b[<0;10;25M':'\x1bOQ')+'copy.bin\r\x1b[21~'))
    await task
    assert.equal(saved[0],'copy.bin')
    assert.deepEqual(saved[1],bytes(mouse?'00ff2233':'ab5a582233'))
    assert.deepEqual(source,bytes('00112233'))
  }finally{s.close()}
})

import {Screen} from './vendor/src/term/screen.js'

async function replay(steps,width=40,height=13){
  const screen=new Screen(width,height),saves=[]
  const ui={
    screen,get cols(){return screen.cols},get rows(){return screen.rows},flush(){},
    services:{
      initial:'test',load:()=>bytes('00112233'),save:(s,b)=>saves.push([s,Buffer.from(b)]),
      read(){
        const rows=Array.from({length:ui.rows},(_,i)=>screen.ch.slice(i*ui.cols,(i+1)*ui.cols).join(''))
        assert.ok(steps.length,'unexpected wait: '+rows.join('\n'))
        const next=steps.shift()
        if(typeof next==='function')return next(rows)
        if(Array.isArray(next)){screen.resize(...next);return {name:'resize'}}
        if(typeof next!=='string')return next
        return next.length===1?{name:'char',ch:next}:{name:next}
      }
    }
  }
  await hexApp(ui)
  assert.deepEqual(steps,[])
  return saves
}
const tap=(row,col)=>({action:'press',button:0,row,col})

test('whole footer targets and complete help at every width from 40 through 120',async()=>{
  for(let w=40;w<=120;w++){
    await replay([
      rows=>{
        assert.ok(rows[1].includes('ASCII'))
        assert.match(rows.at(-1),/Quit +$/)
        assert.match(rows.at(-1),/^F1 Open +F2 Save .*\? Help +F10 Quit *$/)
        return tap(12,rows.at(-1).indexOf('?'))
      },
      rows=>{
        const help=rows.join('\n')
        for(let n=1;n<=10;n++)assert.ok(help.includes('F'+n+' '))
        for(const suffix of ['endian','next note','offset','session.'])assert.ok(help.includes(suffix))
        return {name:'escape'}
      },
      rows=>tap(12,rows.at(-1).indexOf('Quit'))
    ],w)
  }
})
test('help retains partial numbers, ASCII question mark and compact pointer save target',async()=>{
  const saved=await replay(['A','?','escape','B','tab',{name:'g',ctrl:true},'escape','?',
    rows=>{
      assert.ok(rows.at(-1).includes('^G Help'))
      return tap(12,rows.at(-1).indexOf('Save'))
    },'x','enter','f10'])
  assert.deepEqual(saved,[['x',bytes('ab3f2233')]])
})
test('shrink pauses edits, stale clicks and hidden discard, then restores save',async()=>{
  const saved=await replay(['A','A',[39,13],'f10','Y','E','S','enter','delete',[40,13],
    {...tap(12,39),revision:1},'f10',[40,12],'Y','E','S','enter',[40,13],
    rows=>{assert.match(rows.at(-1),/^Discard edits\? Type YES > _/);return {name:'escape'}},
    'f2','b',[8,2],'x','enter',[40,13],'enter','f10'])
  assert.deepEqual(saved,[['b',bytes('aa112233')]])
})

test('clicking a blank row beyond EOF does not change the active byte',async()=>{
  const saved=await replay([tap(5,10),'a','a','f2','b','enter','f10'])
  assert.deepEqual(saved,[['b',bytes('aa112233')]])
})
