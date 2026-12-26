import {open,unlink,lstat} from 'node:fs/promises'
import {limit} from './model.js'
export const local={
  async load(path){
    if(!(await lstat(path)).isFile())throw Error('Select a regular file')
    const f=await open(path,'r')
    try{
      const stat=await f.stat()
      if(!stat.isFile()||stat.size>limit)throw Error('Select a file up to 8 MiB')
      const data=Buffer.alloc(stat.size)
      for(let i=0;i<data.length;){
        const {bytesRead}=await f.read(data,i,data.length-i,i)
        if(!bytesRead)throw Error('File changed during read')
        i+=bytesRead
      }
      return data
    }finally{await f.close()}
  },
  async save(path,data){
    const f=await open(path,'wx',0o600)
    try{await f.writeFile(data);await f.sync()}
    catch(err){await f.close();await unlink(path);throw err}
    await f.close()
  }
}
