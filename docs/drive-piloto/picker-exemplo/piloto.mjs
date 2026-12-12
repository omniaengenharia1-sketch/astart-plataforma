const BASE='https://www.googleapis.com';
const PREF='https://www.googleapis.com/auth/drive.file';
const TIPO='application/vnd.google-apps.folder';
const ID=/^[a-zA-Z0-9_-]{8,128}$/;
const FOTO=Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/n8sAAAAASUVORK5CYII='),c=>c.charCodeAt(0));
let appNumber='';
const rootHash='a11bc621872b07da0c54a75f9809bd1dc4d80af29154fac32dcfa52461b66c5e';
const $=id=>document.getElementById(id);
const say=t=>{ $('status').textContent=t; };
const hash=async a=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',a)),x=>x.toString(16).padStart(2,'0')).join('');
let access='', apiKey='', chosen='', loaded=false;
$('prepare').addEventListener('submit',e=>{
  e.preventDefault(); $('choose').hidden=true; $('run').hidden=true; access=''; chosen='';
  if(!globalThis.google?.accounts?.oauth2||!globalThis.gapi){say('O Google ainda está carregando. Tente de novo em instantes.');return;}
  const client=$('client').value.trim();
  appNumber=$('project').value.trim(); if(!/^\d{6,20}$/.test(appNumber)){say('Confira o número do projeto.');return;}
  if(!/^[A-Za-z0-9_.-]+\.apps\.googleusercontent\.com$/.test(client)||!/^AIza[\w-]{25,80}$/.test($('key').value.trim())){
    say('Confira os identificadores do projeto de teste. Não informe segredo OAuth.');return;
  }
  apiKey=$('key').value.trim();$('key').value='';
  const ready=()=>{loaded=true;if(access)$('choose').hidden=false;};
  if(!loaded)gapi.load('picker',{callback:ready,onerror:()=>say('O seletor do Google não carregou.')});
  google.accounts.oauth2.initTokenClient({
    client_id:client,scope:PREF,include_granted_scopes:false,prompt:'consent',
    error_callback:()=>say('A janela de autorização não foi concluída.'),
    callback:res=>{
      if(res.error || !google.accounts.oauth2.hasGrantedAllScopes(res,PREF) ||
          res.scope?.split(/\s+/).some(s=>s.startsWith('https://www.googleapis.com/auth/drive')&&s!==PREF)){
        say('A autorização mínima do Google não foi concluída.');return;
      }
      access=res.access_token;if(loaded)$('choose').hidden=false;
      say('Autorização temporária recebida. Selecione a pasta Galerias Sistema.');
    }
  }).requestAccessToken();
});
$('choose').addEventListener('click',()=>{
  if(!access||!loaded)return;
  const p=google.picker;
  const view=new p.DocsView(p.ViewId.FOLDERS).setIncludeFolders(true).setSelectFolderEnabled(true);
  new p.PickerBuilder().addView(view).setAppId(appNumber).setOAuthToken(access)
    .setDeveloperKey(apiKey).setOrigin(location.origin).setTitle('Selecione Galerias Sistema')
    .setCallback(async res=>{
      if(res.action!==p.Action.PICKED)return;
      const candidate=res.docs?.[0]?.id;
      if(typeof candidate!=='string'||!ID.test(candidate)||await hash(new TextEncoder().encode(candidate))!==rootHash){
        chosen='';$('run').hidden=true;say('Essa não é a pasta Galerias Sistema combinada.');return;
      }
      chosen=candidate;$('run').hidden=false;say('Pasta certa selecionada. Agora você pode rodar o teste.');
    }).build().setVisible(true);
});
async function api(path,opt={}){
  const res=await fetch(BASE+path,{...opt,redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',
    signal:AbortSignal.timeout(25000),headers:{...opt.headers,Authorization:'Bearer '+access}});
  if(!res.ok)throw Error('O Drive recusou a etapa ('+res.status+').');
  return res;
}
const json=async(p,o)=>(await api(p,o)).json();
async function checkFolder(id,parent){
  if(!ID.test(id))throw Error('Identificador de pasta inválido.');
  const base='/drive/v3/files/'+id;
  const m=await json(base+'?fields=id,parents,trashed,mimeType,inheritedPermissionsDisabled,capabilities(canAddChildren)');
  if(m.id!==id||m.trashed!==false||m.mimeType!==TIPO||m.capabilities?.canAddChildren!==true||
    (parent?!m.parents?.includes(parent):m.inheritedPermissionsDisabled!==true))throw Error('A pasta não está pronta para gravar.');
  let page, seen=new Set();
  do{
    const params=new URLSearchParams({fields:'nextPageToken,permissions(type,view,deleted)',pageSize:'100',includePermissionsForView:'published'});
    if(page){if(seen.has(page))throw Error('Não consegui conferir o acesso.');seen.add(page);params.set('pageToken',page);}
    const check=await json(base+'/permissions?'+params);
    if(!Array.isArray(check.permissions)||check.permissions.some(x=>!x.deleted&&['anyone','domain'].includes(x.type)&&x.view!=='metadata'))
      throw Error('O destino não está restrito. Nenhuma imagem será enviada.');
    page=check.nextPageToken;
  }while(page);
}
$('run').addEventListener('click',async()=>{
  if(!access||!chosen)return;
  $('run').disabled=true;$('choose').disabled=true;$('connect').disabled=true;
  try{
    say('Conferindo as permissões da pasta…');
    await checkFolder(chosen);
    const folder=await json('/drive/v3/files?fields=id',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({name:'Piloto Astart OAuth '+crypto.randomUUID().slice(0,8),mimeType:TIPO,parents:[chosen]})});
    await checkFolder(folder.id,chosen);
    const boundary='piloto_'+crypto.randomUUID().replaceAll('-','');
    const head='--'+boundary+'\r\nContent-Type: application/json\r\n\r\n'+JSON.stringify({name:'imagem-ficticia.png',mimeType:'image/png',parents:[folder.id]})+'\r\n--'+boundary+'\r\nContent-Type: image/png\r\n\r\n';
    const file=await json('/upload/drive/v3/files?uploadType=multipart&fields=id,parents,size',{
      method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},
      body:new Blob([head,FOTO,'\r\n--'+boundary+'--\r\n'])
    });
    if(!ID.test(file.id)||!file.parents?.includes(folder.id)||Number(file.size)!==FOTO.length)throw Error('Destino ou tamanho do original não confirmado.');
    const downloaded=new Uint8Array(await (await api('/drive/v3/files/'+file.id+'?alt=media')).arrayBuffer());
    if(await hash(downloaded)!==await hash(FOTO))throw Error('A imagem retornou diferente. Interrompi o piloto.');
    say('Teste concluído: imagem gravada e baixada sem alterar nenhum byte. Nenhuma foto de cliente foi usada.');
    $('run').hidden=true;
  }catch(err){say(err.message||'Não consegui concluir o teste.');}
  finally{ $('run').disabled=false;$('choose').disabled=false;$('connect').disabled=false; }
});
