// Real subprocess ownership probe; all paths are disposable test directories.
require('ts-node').register({transpileOnly:true,compilerOptions:{module:'CommonJS',moduleResolution:'Node',esModuleInterop:true}});
const {EirLocalFileStore}=require('./eir-local-file-store');
try {
  const store=new EirLocalFileStore(process.argv[2]);
  process.send({kind:'owned'});
  process.on('message',message=>{
    if(message==='close'){store.close();process.exit(0);}
    if(message.type==='reviews'){
      const results=message.inputs.map(input=>{try{store.writeTerminalTransition(input,'rejected');return 'success';}catch{return 'conflict';}});
      process.send({kind:'reviews',results});
    }
  });
} catch(error) { process.send({kind:'denied',code:error.code});process.exit(1); }
