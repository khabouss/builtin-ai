// Explicit opt-in installation recipe, not an installer and never executed by SDK imports.
// Linux glibc x64 only: other platforms need their own validated native package set.
export function cpuNativeDependencies(profile,platform=process.platform,arch=process.arch,glibc=process.report?.getReport().header.glibcVersionRuntime){
 if(platform!=='linux'||arch!=='x64'||!glibc)throw Error('CPU-only install recipe is validated only on Linux glibc x64')
 if(!['full','text','tasks'].includes(profile))throw Error('Unknown package profile: '+profile)
 return [
  ...(profile==='tasks'?[]:['@node-llama-cpp/linux-x64@3.22.4']),
  ...(profile==='text'?[]:['sharp@0.35.6','@img/sharp-linux-x64@0.35.6','@img/sharp-libvips-linux-x64@1.3.5'])
 ]
}
