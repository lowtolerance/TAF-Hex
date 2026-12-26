import {TerminalSession,Disconnected} from './vendor/src/session/index.js'
import {runApp} from './vendor/src/runtime/index.js'
import {stdioTransport} from './vendor/src/transport/stdio.js'
import {hexApp} from './hex.js'
import {local} from './storage.js'

const wire=stdioTransport()
try{
  await runApp(new TerminalSession(wire),hexApp,{...local,initial:process.argv[2],compare:process.argv[3]})
}catch(e){if(!(e instanceof Disconnected))throw e}
finally{wire.close()}
