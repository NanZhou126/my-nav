/* Offline integrity check: reads exact pinned vendor bytes, never executes SheetJS. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=__dirname,lock=JSON.parse(fs.readFileSync(path.join(root,'sheetjs.lock.json'),'utf8'));
assert.equal(lock.version,'0.20.3');assert.equal(lock.build,'full standalone browser');
assert.equal(lock.officialSource,'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js');
assert.equal(lock.artifact.path,'vendor/sheetjs-0.20.3/xlsx.full.min.js');
assert.equal(lock.licenseFile.path,'vendor/sheetjs-0.20.3/LICENSE');
const sha=(algo,buf,encoding='hex')=>crypto.createHash(algo).update(buf).digest(encoding);
const expected=[
 {field:lock.artifact,bytes:951904,sha256:'cc015130aa8521e7f088f88898eba949ccdcbfb38df0bd129b44b7273c3a6f41'},
 {field:lock.licenseFile,bytes:11355,sha256:'4d2a38ac35cda06a555c84074a819d413339cd3691b822cae50f8f322fe01f64'}
];
for(const {field,bytes,sha256} of expected){
 assert.equal(field.bytes,bytes);assert.equal(field.sha256,sha256);
 const filename=path.join(root,field.path);
 assert.ok(fs.lstatSync(filename).isFile(),'expected a regular vendored file: '+field.path);
 const b=fs.readFileSync(filename);assert.equal(b.length,bytes,field.path+' size mismatch');assert.equal(sha('sha256',b),sha256,field.path+' SHA256 mismatch');
 if(field===lock.artifact){
  assert.equal(sha('md5',b),'6b3130af1ceadf07caa0ec08af7addff');
  assert.equal('sha384-'+sha('sha384',b,'base64'),lock.artifact.sriSha384);
 }
}
assert.ok(fs.lstatSync(path.join(root,'vendor/sheetjs-0.20.3/THIRD_PARTY_NOTICES.md')).isFile());
process.stdout.write(JSON.stringify({version:lock.version,build:lock.build,filesVerified:expected.length,passed:true,executedVendor:false,network:false})+'\n');

