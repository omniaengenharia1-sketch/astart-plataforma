import test from 'node:test';
import assert from 'node:assert/strict';
import {driveStorage} from '../supabase/functions/_shared/galeria-drive.ts';

test('renova depois do vencimento e volta a conferir a conta e a mesma pasta privada',async()=>{
  const raiz='fixture_12345678';
  let now=1000, emissions=0;
  const history=[];
  const drive=driveStorage({clientId:'client',clientSecret:'secret',refreshToken:'duravel',now:()=>now,async fetcher(address,opt){
    const u=new URL(address);
    if(u.hostname==='oauth2.googleapis.com'){
      assert.equal(opt.body.get('refresh_token'),'duravel');
      assert.equal(opt.body.get('grant_type'),'refresh_token');
      return Response.json({access_token:'access-'+(++emissions),expires_in:120,scope:'https://www.googleapis.com/auth/drive.file'});
    }
    const bearer=new Headers(opt.headers).get('Authorization');
    assert.equal(bearer,'Bearer access-'+emissions);
    history.push([u.pathname,bearer]);
    if(u.pathname.endsWith('/about'))
      return Response.json({user:{emailAddress:'  AGENCIA@example.com  '}});
    if(u.pathname.endsWith('/permissions'))
      return Response.json({permissions:[{type:'anyone',view:'metadata'}]});
    assert.ok(u.pathname.endsWith(raiz));
    return Response.json({id:raiz,trashed:false,mimeType:'application/vnd.google-apps.folder',
      inheritedPermissionsDisabled:true,capabilities:{canAddChildren:true}});
  }});
  assert.equal(await drive.driveAccount(),'agencia@example.com');
  await drive.requirePrivateFolder(raiz);
  assert.equal(emissions,1);
  now+=121000;
  assert.equal(await drive.driveAccount(),'agencia@example.com');
  await drive.requirePrivateFolder(raiz);
  assert.equal(emissions,2);
  assert.equal(history[0][1],'Bearer access-1');
  assert.equal(history[3][1],'Bearer access-2');
});
