// Cloudflare Pages has a 25 MiB per-asset limit. Stage the verified release once at build time.
import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
if (process.env.CF_PAGES === '1') {
  const pinned = {assetUrl:'https://github.com/kbenterprises019-lang/kb-smart-print-app/releases/download/android-native-ce1d0a1d76ae/KB-Smart-Print.apk',sha256:'2816412a066271a144bc69bbe8d97b16bfdaa7e40b1363d76d2a9b058897cdf8'};
  const asset = process.env.KB_ANDROID_APK_URL || pinned.assetUrl;
  const metadata = process.env.KB_ANDROID_UPDATE_MANIFEST ? JSON.parse(process.env.KB_ANDROID_UPDATE_MANIFEST) : pinned;
  if (!/^https:\/\/github\.com\/kbenterprises019-lang\/kb-smart-print-app\/releases\/download\/android-native-[a-f0-9]{12}\/KB-Smart-Print\.apk$/.test(asset) ||
      metadata.assetUrl !== asset || !/^[a-f0-9]{64}$/i.test(metadata.sha256 || '')) throw Error('Unapproved APK build configuration');
  const response = await fetch(asset,{signal:AbortSignal.timeout(180000)});
  if (!response.ok) throw Error('APK build download failed: '+response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  if (sha256 !== metadata.sha256.toLowerCase()) throw Error('APK SHA-256 mismatch');
  const release = asset.split('/').at(-2);
  const chunkSize = 20*1024*1024;
  const dir = join('dist','_kb-apk',release);
  await mkdir(dir,{recursive:true});
  for(let offset=0,i=0;offset<bytes.length;offset+=chunkSize,i++) {
    await writeFile(join(dir,'part-'+i+'.bin'),bytes.subarray(offset,offset+chunkSize));
  }
  await writeFile(join(dir,'index.json'),JSON.stringify({sha256,size:bytes.length,chunkSize,release}));
  console.log('Verified APK staged on Pages: '+bytes.length+' bytes, '+Math.ceil(bytes.length/chunkSize)+' parts, SHA-256 '+sha256);
}
