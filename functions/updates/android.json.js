// Published from the same deployment configuration as the signed download route.
// Fail closed if the release metadata is incomplete. No customer-side redirect.
const DOWNLOAD='https://kb-smart-print.pages.dev/downloads/KB-Smart-Print.apk';
const ASSET=/^https:\/\/github\.com\/kbenterprises019-lang\/kb-smart-print-app\/releases\/download\/android-native-[a-f0-9]{12}\/KB-Smart-Print\.apk$/;
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
export async function onRequest({request,env}){
  if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{...headers,Allow:'GET, HEAD'}});
  try{
    if(!ASSET.test(env.KB_ANDROID_APK_URL||''))throw Error('No approved release');
    const m=JSON.parse(env.KB_ANDROID_UPDATE_MANIFEST||'null');
    if(!m||typeof m.versionName!=='string'||!m.versionName||m.versionName.length>64||
       !Number.isInteger(m.buildNumber)||!Number.isInteger(m.minNativeBuild)||m.minNativeBuild<1||m.buildNumber<m.minNativeBuild||m.buildNumber>2100000000||
       typeof m.sha256!=='string'||!/^[a-f0-9]{64}$/i.test(m.sha256)||typeof m.releaseNotes!=='string'||m.releaseNotes.length>4000||
       m.assetUrl!==env.KB_ANDROID_APK_URL)throw Error('Invalid release metadata');
    const body=JSON.stringify({versionName:m.versionName,buildNumber:m.buildNumber,minNativeBuild:m.minNativeBuild,apkUrl:DOWNLOAD,sha256:m.sha256.toLowerCase(),releaseNotes:m.releaseNotes});
    return new Response(request.method==='HEAD'?null:body,{status:200,headers});
  }catch{return new Response(request.method==='HEAD'?null:JSON.stringify({error:'No verified Android update available.'}),{status:503,headers});}
}
