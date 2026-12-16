// Test-only JavaScript transport restriction, not an OS-level network sandbox.
// Load before test modules with node --import ./test/offline-guard.mjs.
import net from 'node:net'
const original=net.Socket.prototype.connect
net.Socket.prototype.connect=function(...args){
 // Node may supply an internal normalized [options, callback] array.
 const first=Array.isArray(args[0])?args[0][0]:args[0]
 const options=typeof first==='object'&&first!==null?first:{port:first,host:typeof args[1]==='string'?args[1]:undefined}
 const host=options.host??'localhost'
 if(options.path||!['localhost','127.0.0.1','::1'].includes(host))throw new Error('Offline test guard blocked network connection: '+host)
 return original.apply(this,args)
}
const fetchOriginal=globalThis.fetch
globalThis.fetch=function(input,...rest){
 const url=new URL(typeof input==='string'||input instanceof URL?input:input.url)
 if(!['localhost','127.0.0.1','[::1]'].includes(url.hostname))throw new Error('Offline test guard blocked fetch: '+url.hostname)
 return fetchOriginal.call(this,input,...rest)
}
