import {test} from 'node:test';
import assert from 'node:assert/strict';
import {onRequest} from '../functions/updates/android.json.js';
const asset='https://github.com/kbenterprises019-lang/kb-smart-print-app/releases/download/android-native-0123456789ab/KB-Smart-Print.apk';
const metadata={versionName:'1.1.0',buildNumber:2,minNativeBuild:2,sha256:'a'.repeat(64),releaseNotes:'Native update',assetUrl:asset};
const request=new Request('https://kb-smart-print.pages.dev/updates/android.json');
const call=(env,req=request)=>onRequest({request:req,env});
test('unconfigured manifest fails closed',async()=>assert.equal((await call({})).status,503));
test('valid release exposes shop domain only',async()=>{
 const r=await call({KB_ANDROID_APK_URL:asset,KB_ANDROID_UPDATE_MANIFEST:JSON.stringify(metadata)});
 assert.equal(r.status,200);assert.equal(r.headers.get('Cache-Control'),'no-store');
 const m=await r.json();
 assert.equal(m.apkUrl,'https://kb-smart-print.pages.dev/downloads/KB-Smart-Print.apk');
 assert.equal(m.sha256,metadata.sha256);assert.equal(m.assetUrl,undefined);
 assert.equal(r.headers.get('Location'),null);
});
test('mismatched asset, invalid digest and invalid minimum are rejected',async()=>{
 for(const m of [{...metadata,assetUrl:asset+'x'},{...metadata,sha256:'bad'},{...metadata,minNativeBuild:3}]){
 assert.equal((await call({KB_ANDROID_APK_URL:asset,KB_ANDROID_UPDATE_MANIFEST:JSON.stringify(m)})).status,503);
 }
});
test('non-read methods rejected',async()=>assert.equal((await call({},new Request(request.url,{method:'POST'}))).status,405));
