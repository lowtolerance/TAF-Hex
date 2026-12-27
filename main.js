import {launch,options} from './local-host.js'
import {hexApp} from './hex.js'
import {local} from './storage.js'
const settings=options(process.argv.slice(2))

await launch(hexApp,{...local,initial:settings.args[0],compare:settings.args[1]},settings)
