#!/usr/bin/env node
// LOCAL candidate: a sealed non-runtime cart source qualification, not a runtime exception.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const ROOT=path.resolve(__dirname,'../..');
const REPO='saintgroovie/furniture-commerce';
const JOBS={'storefront':'Storefront production gates','backend-fidelity':'Backend fidelity tests','release-governance':'Release governance gates'};
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const fail=m=>{throw Error(m);};
const git=(repo,args)=>execFileSync('git',['-C',repo,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const registry=()=>JSON.parse(fs.readFileSync(path.join(__dirname,'storefront-source-qualifications.json')));
const TEST_CONTEXT_FILE='apps/workspace/src/server/catalog-policy.mjs';
function canonicalTestContext(map){
  if(!map||typeof map!=='object'||Array.isArray(map))fail('test context map');
  const keys=Object.keys(map).sort();if(!keys.length)return {};
  if(JSON.stringify(keys)!==JSON.stringify([TEST_CONTEXT_FILE]))fail('closed test context');
  const s=map[TEST_CONTEXT_FILE];
  if(!s||JSON.stringify(Object.keys(s).sort())!==JSON.stringify(['blob','mode','sha256'])||s.mode!=='100644'||!/^[0-9a-f]{64}$/.test(s.sha256)||!/^[0-9a-f]{40}$/.test(s.blob))fail('test context descriptor');
  return {[TEST_CONTEXT_FILE]:{blob:s.blob,mode:s.mode,sha256:s.sha256}};
}
function testContextMap(c){
  if(c.test_context===undefined)return null;
  const map=canonicalTestContext(c.test_context);
  if(!['common-storefront-b461-v1','gallery-storefront-01f-exact7-v1','contacts-roi-storefront-b173-exact8-v1','native-family-storefront-cf211-exact20-v1','native-family-storefront-cf211-exact22-v1','seo-storefront-ab1-exact5-v1','seo-storefront-ab1-exact6-v2','seo-storefront-ab1-exact8-room-preflight-v1','photo-card-sku-c3f1-exact166-v1','photo-card-sku-c3f1-exact166-ts2300-v1','photo-card-sku-c3f1-exact166-origin-v1','photo-card-sku-c3f1-exact168-fidelity19-v1','photo-card-sku-c3f1-exact168-prepared-recovery-v1','seo-category5-8b9e-exact10-v1','seo-category5-http404-9b86-exact3-v1','seo-category5-spacing-5910-exact1-v1','seo-contacts-analytics-0e02-exact4-v1','seo-ru4-shell-fbeac-exact2-v1','seo-ru4-nojs-41e10-exact3-v1','seo-links10-8-c0af-exact4-v1','seo-links-next10-87e4-exact1-v1','seo-links-third10-3da184-exact1-v1','seo-links-fourth10-337f-exact1-v1','seo-titles39-fifth10-59c7-exact3-v1','customer-audit26-590a-exact26-v1','customer-audit26-parser-origin-590a-exact26-v2','customer-audit26-gallery-recovery-590a-exact26-v3','seo-links-final20-8a96-exact2-v1','seo-category-texts5-e189-exact1-v1','storefront-ui-ec98-exact22-v1','storefront-ui-focus-ec98-exact23-v1','storefront-mobile-controls-8d6a-exact6-v1','storefront-catalog-three-d565-exact10-v1','storefront-catalog-nojs-d565-exact12-v1','storefront-catalog-pool-a0d8-exact4-v1','storefront-oliver-four-2ceeaa77-exact3-v1','storefront-home3-d069aaa7-exact4-v1','storefront-mv12-5e4ce7c8-exact12-v1','storefront-mv12fix-5e4ce7c8-exact12-v1','storefront-mv12b-5e4ce7c8-exact12-v1','storefront-visual6-9107910f-exact4-v1'].includes(c.kind)||!map[TEST_CONTEXT_FILE]||c.context_hashes[TEST_CONTEXT_FILE]!==map[TEST_CONTEXT_FILE].sha256)fail('test context binding');
  return map;
}
function contextOptions(c,opts={}){
  const identity=opts.identity||{runId:Number(process.env.GITHUB_RUN_ID),attempt:Number(process.env.GITHUB_RUN_ATTEMPT),job:'storefront',sourceSha:c.source_sha,policySha:process.env.GITHUB_SHA};
  if(!Number.isSafeInteger(identity.runId)||identity.runId<=0||identity.attempt!==1||identity.job!=='storefront'||identity.sourceSha!==c.source_sha||!/^[0-9a-f]{40}$/.test(identity.policySha||''))fail('context owner identity');
  const runnerTemp=opts.runnerTemp||process.env.RUNNER_TEMP;
  if(!runnerTemp||!path.isAbsolute(runnerTemp))fail('context runner temp');
  return {identity,runnerTemp};
}
// openat/no-follow operations work on both the hosted Linux runner and local
// POSIX fixtures. No arbitrary context path or cleanup target is accepted.
const TEST_CONTEXT_WORKER=String.raw`import os,sys,json,stat,hashlib,base64
r=json.load(sys.stdin); parts=['apps','workspace','src','server']; leaf='catalog-policy.mjs'
D=os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW; F=os.O_RDONLY|os.O_NOFOLLOW
def need(ok,msg):
 if not ok: raise RuntimeError(msg)
def absolute_dir(p):
 need(os.path.isabs(p) and os.path.normpath(p)==p,'absolute context directory')
 fd=os.open('/',D)
 try:
  for x in p.split('/')[1:]:
   if x:
    n=os.open(x,D,dir_fd=fd);os.close(fd);fd=n
  return fd
 except:
  os.close(fd);raise
def identity(s):return [s.st_dev,s.st_ino]
def parents(root,create=False,created=None):
 fd=os.dup(root);rel=[]
 try:
  for x in parts:
   rel.append(x);made=False
   if create:
    try:os.mkdir(x,0o755,dir_fd=fd);made=True
    except FileExistsError:pass
   try:n=os.open(x,D,dir_fd=fd)
   except FileNotFoundError:
    os.close(fd);return None
   os.close(fd);fd=n
   if made:
    s=os.fstat(fd);created.append({'parts':list(rel),'id':identity(s),'uid':s.st_uid,'mode':stat.S_IMODE(s.st_mode)})
  return fd
 except:
  os.close(fd);raise
def read_at(fd,name,mode,limit):
 f=os.open(name,F,dir_fd=fd)
 try:
  s=os.fstat(f);need(stat.S_ISREG(s.st_mode) and stat.S_IMODE(s.st_mode)==mode and s.st_uid==os.geteuid() and s.st_nlink==1,'context regular owned file')
  b=os.read(f,limit+1);need(len(b)<=limit,'context size');return s,b
 finally:os.close(f)
def absent(fd,name):
 try:os.stat(name,dir_fd=fd,follow_symlinks=False);return False
 except FileNotFoundError:return True
def remove_dirs(root,created):
 for rec in reversed(created):
  pp=rec['parts'];need(pp in [parts[:i] for i in range(1,len(parts)+1)],'created directory scope')
  fd=os.dup(root)
  try:
   for x in pp[:-1]:
    n=os.open(x,D,dir_fd=fd);os.close(fd);fd=n
   d=os.open(pp[-1],D,dir_fd=fd)
   try:
    s=os.fstat(d);need(identity(s)==rec['id'] and s.st_uid==rec['uid']==os.geteuid() and stat.S_IMODE(s.st_mode)==rec['mode'] and not os.listdir(d),'created directory changed/nonempty')
   finally:os.close(d)
   need(identity(os.stat(pp[-1],dir_fd=fd,follow_symlinks=False))==rec['id'],'created directory replacement')
   os.rmdir(pp[-1],dir_fd=fd)
  finally:os.close(fd)
root=absolute_dir(r['repo']);parent=None;temp=None
try:
 parent=parents(root);present=parent is not None and not absent(parent,leaf)
 if r['op']=='check' and not r['present']:
  need(not present,'unexpected test context');print(json.dumps({'present':False}));sys.exit(0)
 own=r['owner'];temp=absolute_dir(own['runnerTemp']);who=own['identity'];name='woodright-source-context-%s-%s-storefront.json'%(who['runId'],who['attempt'])
 need(who['job']=='storefront' and who['attempt']==1 and isinstance(who['runId'],int) and who['runId']>0,'context marker identity')
 spec=r['spec'];need(spec['mode']=='100644','context mode')
 if r['op']=='install':
  need(not present and absent(temp,name),'preexisting context/owner')
  data=base64.b64decode(r['bytes'],validate=True);need(len(data)<=65536 and hashlib.sha256(data).hexdigest()==spec['sha256'] and hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==spec['blob'],'trusted context bytes')
  created=[];made=None;made_mode=0o600;written=0;marker=None;marker_written=0;record_bytes=b''
  if parent is not None:os.close(parent);parent=None
  try:
   parent=parents(root,True,created);f=os.open(leaf,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600,dir_fd=parent)
   try:
    made=identity(os.fstat(f));os.fchmod(f,0o644);made_mode=0o644
    while written<len(data):
     n=os.write(f,data[written:]);need(n>0,'context write');written+=n
    os.fsync(f)
   finally:os.close(f)
   record={'schema':1,'identity':who,'repo':identity(os.fstat(root)),'runner':identity(os.fstat(temp)),'file':made,'spec':spec,'created':created}
   m=os.open(name,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600,dir_fd=temp)
   try:
    marker=identity(os.fstat(m));record['marker']=marker;record_bytes=json.dumps(record,sort_keys=True).encode()
    while marker_written<len(record_bytes):
     n=os.write(m,record_bytes[marker_written:]);need(n>0,'marker write');marker_written+=n
    os.fsync(m)
   finally:os.close(m)
  except:
   if marker is not None:
    s,b=read_at(temp,name,0o600,16384);need(identity(s)==marker and b==record_bytes[:marker_written],'changed partial owner');os.unlink(name,dir_fd=temp)
   if made is not None:
    s,b=read_at(parent,leaf,made_mode,65536);need(identity(s)==made and b==data[:written],'changed partial context');os.unlink(leaf,dir_fd=parent)
   remove_dirs(root,created);raise
  print(json.dumps({'installed':True,'owned':True,'created_directories':len(created)}));sys.exit(0)
 if absent(temp,name):
  need(r['op']=='cleanup' and not present,'missing context owner');print(json.dumps({'clean':True,'already_absent':True}));sys.exit(0)
 ms,mb=read_at(temp,name,0o600,16384);record=json.loads(mb)
 need(set(record)=={'schema','identity','repo','runner','marker','file','spec','created'} and record['schema']==1 and record['identity']==who and record['repo']==identity(os.fstat(root)) and record['runner']==identity(os.fstat(temp)) and record['marker']==identity(ms) and record['spec']==spec,'context owner mismatch')
 need(present,'owned context missing');s,b=read_at(parent,leaf,0o644,65536)
 need(identity(s)==record['file'] and hashlib.sha256(b).hexdigest()==spec['sha256'],'owned context changed')
 if r['op']=='cleanup':
  need(identity(os.stat(leaf,dir_fd=parent,follow_symlinks=False))==record['file'],'context replaced');os.unlink(leaf,dir_fd=parent)
  remove_dirs(root,record['created']);need(identity(os.stat(name,dir_fd=temp,follow_symlinks=False))==identity(ms),'marker replaced');os.unlink(name,dir_fd=temp)
  print(json.dumps({'clean':True,'owned_removed':True}));sys.exit(0)
 need(r['op']=='check','context operation');print(json.dumps({'present':True,'owned':True}))
finally:
 if parent is not None:os.close(parent)
 if temp is not None:os.close(temp)
 os.close(root)
`;
function contextWorker(c,repo,op,present,opts){
  const map=testContextMap(c);if(!map)fail('unregistered test context');
  const req={repo:path.resolve(repo),op,present,spec:map[TEST_CONTEXT_FILE]};
  if(present||op!=='check'){
    req.owner=contextOptions(c,opts);
    const rt=path.resolve(req.owner.runnerTemp);
    if(rt===req.repo||rt.startsWith(req.repo+path.sep))fail('context marker must be outside source');
  }
  if(op==='install'){
    if(git(repo,['ls-files','--others','-z','--','apps/workspace/src']))fail('untracked workspace context before install');
    const file=path.join(ROOT,TEST_CONTEXT_FILE),fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
    let b;try{const s=fs.fstatSync(fd);if(!s.isFile()||s.size>65536)fail('trusted context file');b=fs.readFileSync(fd);}finally{fs.closeSync(fd);}
    if(hash(b)!==req.spec.sha256||crypto.createHash('sha1').update(Buffer.concat([Buffer.from(`blob ${b.length}\0`),b])).digest('hex')!==req.spec.blob)fail('trusted context bytes');
    req.bytes=b.toString('base64');
  }
  return JSON.parse(execFileSync('python3',['-c',TEST_CONTEXT_WORKER],{input:JSON.stringify(req),encoding:'utf8',timeout:15000,maxBuffer:16384,stdio:['pipe','pipe','pipe']}));
}
function testContextFacts(c,repo,post,job,opts){
  const map=testContextMap(c);if(!map)return {};
  const present=post&&job==='storefront',expected=present?map:{};
  const untracked=git(repo,['ls-files','--others','-z','--','apps/workspace/src']).split('\0').filter(Boolean).sort();
  if(JSON.stringify(untracked)!==JSON.stringify(Object.keys(expected).sort()))fail('unsealed workspace test context');
  contextWorker(c,repo,'check',present,opts);
  return {testContext:expected,testContextDigest:hash(JSON.stringify(expected))};
}
function selectContract(reg,input,key){
  if(reg.schema!==1||!reg.qualifications||typeof reg.qualifications!=='object')fail('source qualification registry');
  const matches=Object.entries(reg.qualifications).filter(([,c])=>recognized(c,input));
  if(matches.length>1)fail('ambiguous source qualification');
  if(!matches.length){if(key)fail('unregistered qualification');return null;}
  const [id,c]=matches[0];
  if(key&&key!==id)fail('qualification key mismatch');
  if(input.sourceSha!==c.source_sha||(input.releaseRef!==undefined&&input.releaseRef!==c.release_ref))fail('partial qualification identity');
  return {id,contract:c};
}
function sourcePaths(c){
  if(c.paths===undefined){
    if(c.kind==='gallery-storefront-01f-exact7-v1')fail('missing gallery path map');
    if(c.kind==='contacts-roi-storefront-b173-exact8-v1')fail('missing contacts ROI path map');
    if(c.kind==='native-family-storefront-cf211-exact20-v1')fail('missing native family V4 path map');
    if(c.kind==='native-family-storefront-cf211-exact22-v1')fail('missing native family22 path map');
    if(c.kind==='seo-storefront-ab1-exact5-v1')fail('missing P02 exact5 path map');
    if(c.kind==='seo-storefront-ab1-exact6-v2')fail('missing P02 corrected exact6 path map');
    if(c.kind==='seo-storefront-ab1-exact8-room-preflight-v1')fail('missing P02 room preflight exact8 path map');
    if(c.kind==='seo-category5-8b9e-exact10-v1')fail('missing CATEGORY5 exact10 path map');
    if(c.kind==='seo-category5-spacing-5910-exact1-v1')fail('missing CATEGORY5 spacing exact1 path map');
    if(c.kind==='seo-contacts-analytics-0e02-exact4-v1')fail('missing contacts analytics exact4 path map');
    if(c.kind==='seo-ru4-shell-fbeac-exact2-v1')fail('missing RU4 shell exact2 path map');
    if(c.kind==='seo-ru4-nojs-41e10-exact3-v1')fail('missing RU4 noJS exact3 path map');
    if(c.kind==='seo-links10-8-c0af-exact4-v1')fail('missing links10+8 exact4 path map');
    if(c.kind==='seo-links-next10-87e4-exact1-v1')fail('missing next10 exact1 path map');
    if(c.kind==='seo-titles39-fifth10-59c7-exact3-v1')fail('missing title39 fifth10 exact3 path map');
    if(c.kind==='customer-audit26-590a-exact26-v1')fail('missing customer audit exact26 path map');
    if(c.kind==='customer-audit26-parser-origin-590a-exact26-v2')fail('missing customer audit parser-origin exact26 V2 path map');
    if(c.kind==='storefront-visual6-9107910f-exact4-v1')fail('missing VISUAL6 exact4 path map');
    if(c.kind==='storefront-mv12b-5e4ce7c8-exact12-v1')fail('missing MV12B exact12 path map');
    if(c.kind==='storefront-mv12fix-5e4ce7c8-exact12-v1')fail('missing MV12FIX exact12 path map');
    if(c.kind==='storefront-mv12-5e4ce7c8-exact12-v1')fail('missing MV12 exact12 path map');
    if(c.kind==='storefront-home3-d069aaa7-exact4-v1')fail('missing Home3 exact4 path map');
    if(c.kind==='storefront-oliver-four-2ceeaa77-exact3-v1')fail('missing OliverFour exact3 path map');
    if(c.kind==='storefront-catalog-pool-a0d8-exact4-v1')fail('missing CatalogPool exact4 path map');
    if(c.kind==='storefront-catalog-nojs-d565-exact12-v1')fail('missing CatalogFix exact12 path map');
    if(c.kind==='storefront-catalog-three-d565-exact10-v1')fail('missing CatalogThree exact10 path map');
    if(c.kind==='storefront-mobile-controls-8d6a-exact6-v1')fail('missing MobileSeven exact6 path map');
    if(c.kind==='storefront-ui-focus-ec98-exact23-v1')fail('missing UI24Focus exact23 path map');
    if(c.kind==='storefront-ui-ec98-exact22-v1')fail('missing UI24 exact22 path map');
    if(c.kind==='seo-category-texts5-e189-exact1-v1')fail('missing SEO5 exact1 path map');
    if(c.kind==='seo-links-final20-8a96-exact2-v1')fail('missing final20 exact2 path map');
    if(c.kind==='customer-audit26-gallery-recovery-590a-exact26-v3')fail('missing customer audit gallery recovery exact26 V3 path map');
    if(c.kind==='seo-links-fourth10-337f-exact1-v1')fail('missing fourth10 exact1 path map');
    if(c.kind==='seo-links-third10-3da184-exact1-v1')fail('missing third10 exact1 path map');
    if(c.kind==='seo-category5-http404-9b86-exact3-v1')fail('missing CATEGORY5 HTTP404 exact3 path map');
    if(c.kind==='photo-card-sku-c3f1-exact166-v1')fail('missing exact166 path map');
    if(c.kind==='photo-card-sku-c3f1-exact166-ts2300-v1')fail('missing TS2300 exact166 path map');
    if(c.kind==='photo-card-sku-c3f1-exact166-origin-v1')fail('missing origin exact166 path map');
    if(c.kind==='photo-card-sku-c3f1-exact168-fidelity19-v1')fail('missing fidelity19 exact168 path map');
    if(c.kind==='photo-card-sku-c3f1-exact168-prepared-recovery-v1')fail('missing prepared recovery exact168 path map');
    return {[c.path]:{before:c.before,after:c.after}};
  }
  const names=Object.keys(c.paths);
  if(c.kind==='gallery-storefront-01f-exact7-v1'){
    const galleryPaths=[
      'apps/storefront/src/app/product/[id]/page.tsx',
      'apps/storefront/src/components/pdp-hinge-side-media-switcher.tsx',
      'apps/storefront/src/lib/data/media-near-dup-collapse.json',
      'apps/storefront/src/lib/oliver-desk-variants.fidelity.test.ts',
      'apps/storefront/src/lib/oliver-desk-variants.ts',
      'apps/storefront/src/lib/pdp-hinge-side-media.fidelity.test.ts',
      'apps/storefront/src/lib/pdp-hinge-side-media.ts',
    ];
    if(JSON.stringify(names)!==JSON.stringify(galleryPaths))fail('closed gallery path map');
  }else if(c.kind==='contacts-roi-storefront-b173-exact8-v1'){
    const contactsPaths=[
      'apps/storefront/src/components/contacts-page-layout.tsx',
      'apps/storefront/src/components/contacts-showroom-carousel.css',
      'apps/storefront/src/components/contacts-showroom-carousel.tsx',
      'apps/storefront/src/components/product-card-media-gallery-core.tsx',
      'apps/storefront/src/lib/oliver14-fabric-photo-swatch.fidelity.test.cjs',
      'apps/storefront/src/lib/oliver14-fabric-photo-swatch.ts',
      'apps/storefront/src/lib/showroom-carousel-media.ts',
      'apps/storefront/src/lib/woodright-copy.ts',
    ];
    if(JSON.stringify(names)!==JSON.stringify(contactsPaths))fail('closed contacts ROI path map');
  }else if(c.kind==='native-family-storefront-cf211-exact20-v1'){
    // Exact reviewed V4 descriptors: no arbitrary path/hash/mode registration.
    if(names.length!==20||hash(JSON.stringify(c.paths))!=='4e5e509725bdb34f7da4f9aeb2818be228d2858b401cccab3bf490ecf0bbb2a1')fail('closed native family V4 path/hash map');
    if(c.base_sha!=='cf211341a12f0c937b303969347281789c53fc66'||c.base_tree!=='c6f5e4b53a62bf3c55d35cd7391ab75641ca45b5'||c.source_tree!=='7140fcbf0a43efe9778fb0c22def71b185218ef9')fail('native family V4 source/base trees');
  }else if(c.kind==='native-family-storefront-cf211-exact22-v1'){
    // Separate exact22 source; historical exact20 admission remains unchanged.
    if(names.length!==22||hash(JSON.stringify(c.paths))!=='b226fb2c9eb948bfbf431e9c3f72cd039ddd76ba973369974ee8e0bd45d292b7')fail('closed native family22 path/hash map');
    if(c.base_sha!=='cf211341a12f0c937b303969347281789c53fc66'||c.base_tree!=='c6f5e4b53a62bf3c55d35cd7391ab75641ca45b5'||c.source_tree!=='2775fcfa8c379115ca93c6cc3ef24b2ed3c5e4a5')fail('native family22 source/base trees');
  }else if(c.kind==='seo-storefront-ab1-exact5-v1'){
    // Independent P02 contract. Historical P01 exact22 admission stays unchanged.
    if(names.length!==5||hash(JSON.stringify(c.paths))!=='e9e79a24b3a41f05e44bfadbd3b2f4b4ba1297c020dad4a7793dfebaf161a3c6')fail('closed P02 exact5 path/hash/mode map');
    if(c.base_sha!=='ab1c674c8ff19e7e9fcafba497b88be5fc20605c'||c.base_tree!=='2775fcfa8c379115ca93c6cc3ef24b2ed3c5e4a5')fail('P02 exact published base');
    // Draft nulls cannot admit anything. Real metadata is later checked against Git
    // by sourceFacts: exact HEAD/tree, sole genuine parent, branch tip, all5 blobs.
    if(!/^[0-9a-f]{40}$/.test(c.source_sha||'')||!/^[0-9a-f]{40}$/.test(c.source_tree||'')||c.source_sha===c.base_sha||c.source_tree===c.base_tree||!/^release\/[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(c.release_ref||'')||c.release_ref.includes('..'))fail('P02 genuine immutable source metadata required');
  }else if(c.kind==='seo-storefront-ab1-exact6-v2'){
    // New closed6 successor; the failed immutable exact5/v1 contract is preserved.
    if(names.length!==6||hash(JSON.stringify(c.paths))!=='1eb4c0040151ab6b2e0a38cdf597534f27c44dd7ef994302752b6b113171fcbe')fail('closed P02 corrected exact6 path/hash/mode map');
    if(c.base_sha!=='ab1c674c8ff19e7e9fcafba497b88be5fc20605c'||c.base_tree!=='2775fcfa8c379115ca93c6cc3ef24b2ed3c5e4a5')fail('P02 corrected exact published base');
    if(!/^[0-9a-f]{40}$/.test(c.source_sha||'')||!/^[0-9a-f]{40}$/.test(c.source_tree||'')||c.source_sha===c.base_sha||c.source_tree===c.base_tree||!/^release\/[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(c.release_ref||'')||c.release_ref.includes('..'))fail('P02 corrected genuine immutable source metadata required');
    if(c.source_sha==='94ac8e55270e0242a875f6677b83845d5f299e4e'||c.source_tree==='e847888e61f1552a7a8e748ba1fcf1ececb9c187'||c.release_ref==='release/seo-sitemap-rooms-ab1-20261030')fail('failed exact5 source identity cannot be reused');
  }else if(c.kind==='seo-storefront-ab1-exact8-room-preflight-v1'){
    // Replacement source on the genuine published base; sourceFacts stays unchanged.
    if(names.length!==8||hash(JSON.stringify(c.paths))!=='6578811a134a3b447d95dada6ab2e0a57b94455457484c69a86b4c0a79678b15')fail('closed P02 room preflight exact8 path/hash/mode map');
    if(c.base_sha!=='ab1c674c8ff19e7e9fcafba497b88be5fc20605c'||c.base_tree!=='2775fcfa8c379115ca93c6cc3ef24b2ed3c5e4a5'||c.production_storefront_digest!=='sha256:95eacfce54758c435e58d5872e269ea171aecb888d013b4e4877bae28824410c')fail('P02 room preflight exact published base');
    if(c.backend_revision!=='b121f193064aea1733a132bca431f082e6ae8072'||c.backend_tree!=='ecd092a0f057865c361ae07f0c4efcee07210f41'||c.backend_digest!=='sha256:98c0bf52c856b6a047957cc135ce8bdf5266ca5cb7859836a5b9c6ee69a0712f')fail('P02 room preflight retained backend');
    if(hash(JSON.stringify({protected:c.protected,protected_before:c.protected_before,context_hashes:c.context_hashes,test_context:c.test_context,retained_backend_proof:c.retained_backend_proof}))!=='c1c22ed500382b429623f8adcea6e4a4e91ab55d881ef932dcefaa67cc378af9')fail('P02 room preflight preserved context');
    // Draft nulls are deliberately non-executable; only an actual Git receipt fills them.
    if(!/^[0-9a-f]{40}$/.test(c.source_sha||'')||!/^[0-9a-f]{40}$/.test(c.source_tree||'')||c.source_sha===c.base_sha||c.source_tree===c.base_tree||!/^release\/[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(c.release_ref||'')||c.release_ref.includes('..'))fail('P02 room preflight genuine immutable source metadata required');
    if(['94ac8e55270e0242a875f6677b83845d5f299e4e','4a42f3bd3ddf2b13e141f8de23d08dabdd4eb4b0'].includes(c.source_sha)||['e847888e61f1552a7a8e748ba1fcf1ececb9c187','7ec15dba0d54aceb63f4e8ec3e7aca7f918dc103'].includes(c.source_tree)||['release/seo-sitemap-rooms-ab1-20261030','release/seo-sitemap-rooms-ab1-closed6-20261102'].includes(c.release_ref))fail('historical P02 identities cannot be reused for exact8');
  }else if(c.kind==='storefront-visual6-9107910f-exact4-v1'){
    if(names.length!==4||hash(JSON.stringify(c.paths))!=='7f275e175cf3c40d3563fb3ec63176297c788be4fd1b257178084a10597d05bc')fail('closed VISUAL6 exact4 path/blob/mode map');
    if(c.base_sha!=='9107910f5fb180ee2933bce32ca608f9306d16c7'||c.base_tree!=='4ad6cec30218519cbb61f46e91e749bc07fe9bf2'||c.production_base_sha!=='9107910f5fb180ee2933bce32ca608f9306d16c7'||c.production_storefront_digest!=='sha256:38b685241a4d687aaf95100a0e9c96f1bdea76de907b59ca819cb852ad555b4c')fail('VISUAL6 genuine parent and production pair');
    if(c.source_sha!=='7c25224aa03acab5869151699eaa7e27ef7376a4'||c.source_tree!=='b9ef725c0a3c0a6ecdb4429169d472ac5a9fe72a'||c.release_ref!=='release/storefront-visual6-9107910f-20261228')fail('VISUAL6 exact source/tree/release');
    if(c.backend_revision!=='5e05ea104abe0dc126cf2bd76e266f7910066616'||c.backend_tree!=='b018029f79eb538e8928670ea96209c3ecaadb8f'||c.backend_digest!=='sha256:69ca746dbac27bd58c19825ae3a2c921d61848927298a62b94533934bf612fcd')fail('VISUAL6 retained backend');
    if(hash(JSON.stringify({protected_before:c.protected_before,protected:c.protected,context_hashes:c.context_hashes,test_context:c.test_context,retained_backend_proof:c.retained_backend_proof,workflow:c.workflow,workflow_sha256:c.workflow_sha256}))!=='44791111c0686e11828d4178a8949cac875a3eedfa9559379440540721e75593')fail('VISUAL6 sealed context and workflow pins');
  }else if(c.kind==='storefront-mv12b-5e4ce7c8-exact12-v1'){
    if(names.length!==12||hash(JSON.stringify(c.paths))!=='2275f81ee1840a5e16152ab9d86f82bf5782c555c5725c3d6ae31eabc3582f0c')fail('closed MV12B exact12 path/blob/mode map');
    if(c.base_sha!=='5e4ce7c869bab9823857b101ad8f62283cfabe72'||c.base_tree!=='5cf0de057d3c169eb0389c2a739b9d24dda05c5c'||c.production_base_sha!=='5e4ce7c869bab9823857b101ad8f62283cfabe72'||c.production_storefront_digest!=='sha256:4d4442e017e82d58eafcdd500eaf1592866f92a5322245a95f6d94b4df3d151f')fail('MV12B genuine parent and production pair');
    if(c.source_sha!=='9107910f5fb180ee2933bce32ca608f9306d16c7'||c.source_tree!=='4ad6cec30218519cbb61f46e91e749bc07fe9bf2'||c.release_ref!=='release/storefront-mv12b-5e4ce7c8-20261228')fail('MV12B exact source/tree/release');
    if(c.backend_revision!=='5e05ea104abe0dc126cf2bd76e266f7910066616'||c.backend_tree!=='b018029f79eb538e8928670ea96209c3ecaadb8f'||c.backend_digest!=='sha256:69ca746dbac27bd58c19825ae3a2c921d61848927298a62b94533934bf612fcd')fail('MV12B retained backend');
    if(hash(JSON.stringify({protected_before:c.protected_before,protected:c.protected,context_hashes:c.context_hashes,test_context:c.test_context,retained_backend_proof:c.retained_backend_proof,workflow:c.workflow,workflow_sha256:c.workflow_sha256}))!=='25b866bf35704ef48e63e78ab6a4662764ec7ab804c207b4caef2e7725044cd5')fail('MV12B sealed context and workflow pins');
  }else if(c.kind==='storefront-mv12fix-5e4ce7c8-exact12-v1'){
    if(names.length!==12||hash(JSON.stringify(c.paths))!=='91aecb84b64b5b48f7d23334bb591f0dd38d271d31f355da131038565e14f6c6')fail('closed MV12FIX exact12 path/blob/mode map');
    if(c.base_sha!=='5e4ce7c869bab9823857b101ad8f62283cfabe72'||c.base_tree!=='5cf0de057d3c169eb0389c2a739b9d24dda05c5c'||c.production_base_sha!=='5e4ce7c869bab9823857b101ad8f62283cfabe72'||c.production_storefront_digest!=='sha256:4d4442e017e82d58eafcdd500eaf1592866f92a5322245a95f6d94b4df3d151f')fail('MV12FIX genuine parent and production pair');
    if(c.source_sha!=='7eee22d821f88986525817f644642c787bc029ab'||c.source_tree!=='7a0a78791c07d9e5a71d2d4f6948a43e2f37e32a'||c.release_ref!=='release/storefront-mv12fix-5e4ce7c8-20261227')fail('MV12FIX exact source/tree/release');
    if(c.backend_revision!=='5e05ea104abe0dc126cf2bd76e266f7910066616'||c.backend_tree!=='b018029f79eb538e8928670ea96209c3ecaadb8f'||c.backend_digest!=='sha256:69ca746dbac27bd58c19825ae3a2c921d61848927298a62b94533934bf612fcd')fail('MV12FIX retained backend');
    if(hash(JSON.stringify({protected_before:c.protected_before,protected:c.protected,context_hashes:c.context_hashes,test_context:c.test_context,retained_backend_proof:c.retained_backend_proof,workflow:c.workflow,workflow_sha256:c.workflow_sha256}))!=='ce321d040fdcdf09e2dea5dcc6995c264039adf90e93ded2c16b4d162ec71db2')fail('MV12FIX sealed context and workflow pins');
  }else if(c.kind==='storefront-mv12-5e4ce7c8-exact12-v1'){
    if(names.length!==12||hash(JSON.stringify(c.paths))!=='c3af620e41326212aa4d1f3e47e2e9535cceb4473459d15bfef2e4f318920bb6')fail('closed MV12 exact12 path/blob/mode map');
    if(c.base_sha!=='5e4ce7c869bab9823857b101ad8f62283cfabe72'||c.base_tree!=='5cf0de057d3c169eb0389c2a739b9d24dda05c5c'||c.production_base_sha!=='5e4ce7c869bab9823857b101ad8f62283cfabe72'||c.production_storefront_digest!=='sha256:4d4442e017e82d58eafcdd500eaf1592866f92a5322245a95f6d94b4df3d151f')fail('MV12 genuine parent and production pair');
    if(c.source_sha!=='666a4250f34552edbe353dcce600388b8646e70c'||c.source_tree!=='7214988ff082d995d92e65d2caeca6a011dbd30b'||c.release_ref!=='release/storefront-mv12-5e4ce7c8-20261227')fail('MV12 exact source/tree/release');
    if(c.backend_revision!=='5e05ea104abe0dc126cf2bd76e266f7910066616'||c.backend_tree!=='b018029f79eb538e8928670ea96209c3ecaadb8f'||c.backend_digest!=='sha256:69ca746dbac27bd58c19825ae3a2c921d61848927298a62b94533934bf612fcd')fail('MV12 retained backend');
    if(hash(JSON.stringify({protected_before:c.protected_before,protected:c.protected,context_hashes:c.context_hashes,test_context:c.test_context,retained_backend_proof:c.retained_backend_proof,workflow:c.workflow,workflow_sha256:c.workflow_sha256}))!=='ce321d040fdcdf09e2dea5dcc6995c264039adf90e93ded2c16b4d162ec71db2')fail('MV12 sealed context and workflow pins');
  }else if(c.kind==='storefront-home3-d069aaa7-exact4-v1'){
    if(names.length!==4||hash(JSON.stringify(c.paths))!=='b9288a02d9fdd6add82b035bbf00db6593292755b67624888fc5ed51171a9735')fail('closed Home3 exact4 path/blob/mode map');
    if(c.base_sha!=='d069aaa7310e5836356f6f874c3844c24aadc416'||c.base_tree!=='7d82c5f6210d659698824c72a9e545a3d4c5df77'||c.production_base_sha!=='d069aaa7310e5836356f6f874c3844c24aadc416'||c.production_storefront_digest!=='sha256:78dfd2c461e6b8d63e7304087d16a5f2cb1c14819f9bb66eab75c39b9136d0a5')fail('Home3 genuine parent and production pair');
    if(c.source_sha!=='5e4ce7c869bab9823857b101ad8f62283cfabe72'||c.source_tree!=='5cf0de057d3c169eb0389c2a739b9d24dda05c5c'||c.release_ref!=='release/storefront-home3-d069aaa7-20261225')fail('Home3 exact source/tree/release');
    if(c.backend_revision!=='5e05ea104abe0dc126cf2bd76e266f7910066616'||c.backend_tree!=='b018029f79eb538e8928670ea96209c3ecaadb8f'||c.backend_digest!=='sha256:69ca746dbac27bd58c19825ae3a2c921d61848927298a62b94533934bf612fcd')fail('Home3 retained backend');
    if(hash(JSON.stringify({protected_before:c.protected_before,protected:c.protected,context_hashes:c.context_hashes,test_context:c.test_context,retained_backend_proof:c.retained_backend_proof,workflow:c.workflow,workflow_sha256:c.workflow_sha256}))!=='d8ce4d449691ab5235d41e889d28d314800ac749fcc67b76e5712d1099941773')fail('Home3 sealed context and workflow pins');
  }else if(c.kind==='storefront-oliver-four-2ceeaa77-exact3-v1'){
    if(names.length!==3||hash(JSON.stringify(c.paths))!=='e2247380ca7c7f6125f758bddf29d8f254c22d7beaeb5a32e7733858edc7d031')fail('closed OliverFour exact3 path/blob/mode map');
    if(c.base_sha!=='2ceeaa77737227c67f823a3e6029056e4a1ea39e'||c.base_tree!=='c106c5058e3ec10fd3cd274c395fa2d512d74b0d'||c.production_base_sha!=='2ceeaa77737227c67f823a3e6029056e4a1ea39e'||c.production_storefront_digest!=='sha256:471670b084b15d04c5443e32ace1d71bde2a4947001485fcebc00ca73dc23932')fail('OliverFour genuine parent and production pair');
    if(c.source_sha!=='d069aaa7310e5836356f6f874c3844c24aadc416'||c.source_tree!=='7d82c5f6210d659698824c72a9e545a3d4c5df77'||c.release_ref!=='release/storefront-oliver-four-2ceeaa77-20261224')fail('OliverFour exact source/tree/release');
    if(c.backend_revision!=='5e05ea104abe0dc126cf2bd76e266f7910066616'||c.backend_tree!=='b018029f79eb538e8928670ea96209c3ecaadb8f'||c.backend_digest!=='sha256:69ca746dbac27bd58c19825ae3a2c921d61848927298a62b94533934bf612fcd')fail('OliverFour retained backend');
    if(hash(JSON.stringify({protected_before:c.protected_before,protected:c.protected,context_hashes:c.context_hashes,test_context:c.test_context,retained_backend_proof:c.retained_backend_proof,workflow:c.workflow,workflow_sha256:c.workflow_sha256}))!=='5c0126ed102140415dae00b1835940fde4be5917c524a2370b51521406c1f1d8')fail('OliverFour sealed context and workflow pins');
  }else if(c.kind==='storefront-catalog-pool-a0d8-exact4-v1'){
    if(names.length!==4||hash(JSON.stringify(c.paths))!=='073a6d2f7cb9a9f725e68142ff6b02c17aafabd1895d0072c629906930096d95')fail('closed CatalogPool exact4 path/blob/mode map');
    if(c.base_sha!=='a0d826017ea663de480eb9f98bc319a13a77a1f6'||c.base_tree!=='13dd3db1a660bbaacb7fe678390af470cb9c1c91'||c.production_base_sha!=='a0d826017ea663de480eb9f98bc319a13a77a1f6'||c.production_storefront_digest!=='sha256:629787e5bebd43bdea003d00e795cc51ad3de79b95239bbb4a25d176b02c1b1e')fail('CatalogPool genuine parent and production pair');
    if(c.source_sha!=='2ceeaa77737227c67f823a3e6029056e4a1ea39e'||c.source_tree!=='c106c5058e3ec10fd3cd274c395fa2d512d74b0d'||c.release_ref!=='release/storefront-catalog-pool-a0d8-20261224')fail('CatalogPool exact source/tree/release');
    if(c.backend_revision!=='5e05ea104abe0dc126cf2bd76e266f7910066616'||c.backend_tree!=='b018029f79eb538e8928670ea96209c3ecaadb8f'||c.backend_digest!=='sha256:69ca746dbac27bd58c19825ae3a2c921d61848927298a62b94533934bf612fcd')fail('CatalogPool retained backend');
    if(hash(JSON.stringify({protected_before:c.protected_before,protected:c.protected,context_hashes:c.context_hashes,test_context:c.test_context,retained_backend_proof:c.retained_backend_proof,workflow:c.workflow,workflow_sha256:c.workflow_sha256}))!=='72caf8beab8f3653b803a9fea283f8e0cbe47fdcbb5ae009ef43862fb99df220')fail('CatalogPool sealed context and workflow pins');
  }else if(c.kind==='storefront-catalog-nojs-d565-exact12-v1'){
    if(names.length!==12||hash(JSON.stringify(c.paths))!=='2fe471010b300c9c0784ff724aeca2e90996a7d8ec8925638675d45c5adea30d')fail('closed CatalogFix exact12 path/blob/mode map');
    if(c.base_sha!=='d565aaa14e3f9df96046e4361856b1a9681712b4'||c.base_tree!=='6d48d383abcc4be879661187fce2e10a8a93c968'||c.production_base_sha!=='d565aaa14e3f9df96046e4361856b1a9681712b4'||c.production_storefront_digest!=='sha256:a4630256fbb2a10e0b0f894bc00b1af738ea1b37b423708c563ff76d4d3ccdce')fail('CatalogFix genuine parent and production pair');
    if(c.source_sha!=='a0d826017ea663de480eb9f98bc319a13a77a1f6'||c.source_tree!=='13dd3db1a660bbaacb7fe678390af470cb9c1c91'||c.release_ref!=='release/storefront-catalog-nojs-d565-20261224')fail('CatalogFix exact source/tree/release');
    if(c.backend_revision!=='5e05ea104abe0dc126cf2bd76e266f7910066616'||c.backend_tree!=='b018029f79eb538e8928670ea96209c3ecaadb8f'||c.backend_digest!=='sha256:69ca746dbac27bd58c19825ae3a2c921d61848927298a62b94533934bf612fcd')fail('CatalogFix retained backend');
    if(hash(JSON.stringify({protected_before:c.protected_before,protected:c.protected,context_hashes:c.context_hashes,test_context:c.test_context,retained_backend_proof:c.retained_backend_proof,workflow:c.workflow,workflow_sha256:c.workflow_sha256}))!=='90dac91abda19c093f8c0b79db4cd94cb7893fcb951103c39a941f9e63f9c155')fail('CatalogFix sealed context and workflow pins');
  }else if(c.kind==='storefront-catalog-three-d565-exact10-v1'){
    if(names.length!==10||hash(JSON.stringify(c.paths))!=='2cee24003212c2ca325f48607216323e2e22c3ca716b5aae8b852a1a1fe5202a')fail('closed CatalogThree exact10 path/blob/mode map');
    if(c.base_sha!=='d565aaa14e3f9df96046e4361856b1a9681712b4'||c.base_tree!=='6d48d383abcc4be879661187fce2e10a8a93c968'||c.production_base_sha!=='d565aaa14e3f9df96046e4361856b1a9681712b4'||c.production_storefront_digest!=='sha256:a4630256fbb2a10e0b0f894bc00b1af738ea1b37b423708c563ff76d4d3ccdce')fail('CatalogThree genuine parent and production pair');
    if(c.source_sha!=='d7e765ffa76b708eb03f3a9cee7810f072ecb370'||c.source_tree!=='2ac5365a825c04646f5c7db9a488a82e6e47c45a'||c.release_ref!=='release/storefront-catalog-d565-20261224')fail('CatalogThree exact source/tree/release');
    if(c.backend_revision!=='5e05ea104abe0dc126cf2bd76e266f7910066616'||c.backend_tree!=='b018029f79eb538e8928670ea96209c3ecaadb8f'||c.backend_digest!=='sha256:69ca746dbac27bd58c19825ae3a2c921d61848927298a62b94533934bf612fcd')fail('CatalogThree retained backend');
    if(hash(JSON.stringify({protected_before:c.protected_before,protected:c.protected,context_hashes:c.context_hashes,test_context:c.test_context,retained_backend_proof:c.retained_backend_proof,workflow:c.workflow,workflow_sha256:c.workflow_sha256}))!=='c78bc3e2fa147e48b9db0c3e7dda6264e9fc11c6a9e43df86e4fc567e1dcbad3')fail('CatalogThree sealed context and workflow pins');
  }else if(c.kind==='storefront-mobile-controls-8d6a-exact6-v1'){
    if(names.length!==6||hash(JSON.stringify(c.paths))!=='5e43b6f6b5f6b3ed2f85f54eb01bcc4988871746ab3b03249521656733aa8d0b')fail('closed MobileSeven exact6 path/blob/mode map');
    if(c.base_sha!=='8d6a417b378d4c2505e63a739bb55cb69c535ba2'||c.base_tree!=='bbf980f1ed5e6dae505b4be5ffe4d08fa5fac6ce'||c.production_base_sha!=='8d6a417b378d4c2505e63a739bb55cb69c535ba2'||c.production_storefront_digest!=='sha256:7b224a465ed34c0a852c5b9666c56030e1f1f8face548c7abe52aa05c5ee5e1a')fail('MobileSeven genuine parent and production pair');
    if(c.source_sha!=='d565aaa14e3f9df96046e4361856b1a9681712b4'||c.source_tree!=='6d48d383abcc4be879661187fce2e10a8a93c968'||c.release_ref!=='release/storefront-mobile-controls-8d6a-20261224')fail('MobileSeven exact source/tree/release');
    if(c.backend_revision!=='5e05ea104abe0dc126cf2bd76e266f7910066616'||c.backend_tree!=='b018029f79eb538e8928670ea96209c3ecaadb8f'||c.backend_digest!=='sha256:69ca746dbac27bd58c19825ae3a2c921d61848927298a62b94533934bf612fcd')fail('MobileSeven retained backend');
    if(hash(JSON.stringify({protected_before:c.protected_before,protected:c.protected,context_hashes:c.context_hashes,test_context:c.test_context,retained_backend_proof:c.retained_backend_proof,workflow:c.workflow,workflow_sha256:c.workflow_sha256}))!=='76caebc05674a4dde39f6229099ff520f90fbe28369b08515dea281c17dc8865')fail('MobileSeven sealed context and workflow pins');
  }else if(c.kind==='storefront-ui-focus-ec98-exact23-v1'){
    if(names.length!==23||hash(JSON.stringify(c.paths))!=='4b59d76bcb9dd337f7abf412a100687a38163826a4a985dbf3cc70e94781ca59')fail('closed UI24Focus exact23 path/blob/mode map');
    if(c.base_sha!=='ec98bff611542f028c72aba9aefb0088ab59b9f3'||c.base_tree!=='de60514944f0c2664c9e21c5f1c60892b28d7455'||c.production_base_sha!=='ec98bff611542f028c72aba9aefb0088ab59b9f3'||c.production_storefront_digest!=='sha256:783d0ba1e0e5cf76022477a8ff38eb602d4bd926ce53ba5b97028ce5fe966021')fail('UI24Focus genuine parent and production pair');
    if(c.source_sha!=='8d6a417b378d4c2505e63a739bb55cb69c535ba2'||c.source_tree!=='bbf980f1ed5e6dae505b4be5ffe4d08fa5fac6ce'||c.release_ref!=='release/storefront-ui-focus-ec98-20261224')fail('UI24Focus exact source/tree/release');
    if(c.backend_revision!=='5e05ea104abe0dc126cf2bd76e266f7910066616'||c.backend_tree!=='b018029f79eb538e8928670ea96209c3ecaadb8f'||c.backend_digest!=='sha256:69ca746dbac27bd58c19825ae3a2c921d61848927298a62b94533934bf612fcd')fail('UI24Focus retained backend');
    if(hash(JSON.stringify({protected_before:c.protected_before,protected:c.protected,context_hashes:c.context_hashes,test_context:c.test_context,retained_backend_proof:c.retained_backend_proof,workflow:c.workflow,workflow_sha256:c.workflow_sha256}))!=='13875fcf21e2097eeb9b9b8d831336b6b5811ff0a4aed5d495507ed813b3043a')fail('UI24Focus sealed context and workflow pins');
  }else if(c.kind==='storefront-ui-ec98-exact22-v1'){
    if(names.length!==22||hash(JSON.stringify(c.paths))!=='3279beeb73e16ff28551f773a40802986df02178c43b6c8b8bc032e03382ce30')fail('closed UI24 exact22 path/blob/mode map');
    if(c.base_sha!=='ec98bff611542f028c72aba9aefb0088ab59b9f3'||c.base_tree!=='de60514944f0c2664c9e21c5f1c60892b28d7455'||c.production_base_sha!=='ec98bff611542f028c72aba9aefb0088ab59b9f3'||c.production_storefront_digest!=='sha256:783d0ba1e0e5cf76022477a8ff38eb602d4bd926ce53ba5b97028ce5fe966021')fail('UI24 genuine parent and production pair');
    if(c.source_sha!=='7f3fae9b57d52e15ef7b7c2266150d409f86207e'||c.source_tree!=='79645bfed9796b3d4ee778191fef9ab4e4602b92'||c.release_ref!=='release/storefront-ui-ec98-20261224')fail('UI24 exact source/tree/release');
    if(c.backend_revision!=='5e05ea104abe0dc126cf2bd76e266f7910066616'||c.backend_tree!=='b018029f79eb538e8928670ea96209c3ecaadb8f'||c.backend_digest!=='sha256:69ca746dbac27bd58c19825ae3a2c921d61848927298a62b94533934bf612fcd')fail('UI24 retained backend');
    if(hash(JSON.stringify({protected_before:c.protected_before,protected:c.protected,context_hashes:c.context_hashes,test_context:c.test_context,retained_backend_proof:c.retained_backend_proof,workflow:c.workflow,workflow_sha256:c.workflow_sha256}))!=='13875fcf21e2097eeb9b9b8d831336b6b5811ff0a4aed5d495507ed813b3043a')fail('UI24 sealed context and workflow pins');
  }else if(c.kind==='seo-category-texts5-e189-exact1-v1'){
    if(names.length!==1||hash(JSON.stringify(c.paths))!=='023406a1c72cbd29c3eecdf168e8953f75e118b3267d2928816a17ced41936d3')fail('closed SEO5 exact1 path/blob/mode map');
    if(c.base_sha!=='e189a9260c32cf15b4f55bea58342679ef1b3c33'||c.base_tree!=='9bad58dac6a68d87ffaf6182ee2456b16f494a3a'||c.production_base_sha!=='e189a9260c32cf15b4f55bea58342679ef1b3c33'||c.production_storefront_digest!=='sha256:ce49eee14b193e919cc63a20cc48a0b59b71417b68115da2c305eb73f618e3a8')fail('SEO5 genuine parent and production pair');
    if(c.source_sha!=='ec98bff611542f028c72aba9aefb0088ab59b9f3'||c.source_tree!=='de60514944f0c2664c9e21c5f1c60892b28d7455'||c.release_ref!=='release/seo5-category-texts-e189-20261223')fail('SEO5 exact source/tree/release');
    if(c.backend_revision!=='5e05ea104abe0dc126cf2bd76e266f7910066616'||c.backend_tree!=='b018029f79eb538e8928670ea96209c3ecaadb8f'||c.backend_digest!=='sha256:69ca746dbac27bd58c19825ae3a2c921d61848927298a62b94533934bf612fcd')fail('SEO5 retained backend');
    if(hash(JSON.stringify({protected_before:c.protected_before,protected:c.protected,context_hashes:c.context_hashes,test_context:c.test_context,retained_backend_proof:c.retained_backend_proof,workflow:c.workflow,workflow_sha256:c.workflow_sha256}))!=='f9faadf6b6c5723927ce402f7b476556dcdbd7d4d8ec7048ef592a400976ebbb')fail('SEO5 sealed context and workflow pins');

  }else if(c.kind==='seo-links-final20-8a96-exact2-v1'){
    if(names.length!==2||hash(JSON.stringify(c.paths))!=='a5af0fb9e2846460e7c074e6c703ecbcb10f5889a77537788fe81bea6a07f871')fail('closed final20 exact2 path/blob/mode map');
    if(c.base_sha!=='8a96ee510231563b0d94ff849a4a18ac9fd055b5'||c.base_tree!=='94e9f2c6a8c5ca5d45c038b145bf6aa03d50e7b0'||c.production_base_sha!=='8a96ee510231563b0d94ff849a4a18ac9fd055b5'||c.production_storefront_digest!=='sha256:4dd68594647403bff9698ab401b4bf74fb5bd316f1af501ea5d00a783c918ed5')fail('final20 exact2 genuine parent and actual production pair');
    if(c.source_tree!=='9bad58dac6a68d87ffaf6182ee2456b16f494a3a'||c.release_ref!=='release/seo-final20-8a96-20261222')fail('final20 exact2 exact reviewed tree/release');
    if(c.backend_revision!=='5e05ea104abe0dc126cf2bd76e266f7910066616'||c.backend_tree!=='b018029f79eb538e8928670ea96209c3ecaadb8f'||c.backend_digest!=='sha256:69ca746dbac27bd58c19825ae3a2c921d61848927298a62b94533934bf612fcd')fail('final20 exact2 retained backend');
    if(hash(JSON.stringify({protected_before:c.protected_before,protected:c.protected,context_hashes:c.context_hashes,test_context:c.test_context,retained_backend_proof:c.retained_backend_proof,workflow:c.workflow,workflow_sha256:c.workflow_sha256}))!=='11c2c75fa3cf3bce4417deb10ca724827db31ba10ac1ee4319654f5dace94d1a')fail('final20 exact2 sealed protected/context/workflow pins');
    if(c.source_sha!=='e189a9260c32cf15b4f55bea58342679ef1b3c33'||!/^[0-9a-f]{40}$/.test(c.source_sha||''))fail('final20 exact2 genuine immutable source commit required');

  }else if(c.kind==='customer-audit26-gallery-recovery-590a-exact26-v3'){
    if(names.length!==26||hash(JSON.stringify(c.paths))!=='413e931a8827a77ea08c353e63da9a31e6a3d0bd0c531b2a3360479f914ef936')fail('closed customer audit gallery recovery26 V3 exact26 path/blob/mode map');
    if(c.base_sha!=='590a7a02cd15baf35d51464e897f710ac1561e87'||c.base_tree!=='788af64936a7e1e000d4cc786f5f19c0e3a57229'||c.production_base_sha!=='590a7a02cd15baf35d51464e897f710ac1561e87'||c.production_storefront_digest!=='sha256:220f33a9893d8e1ddbb03abc1f905c9be344c5184c665e0da26b73c489bd073c')fail('customer audit gallery recovery26 V3 genuine parent and actual production pair');
    if(c.source_tree!=='94e9f2c6a8c5ca5d45c038b145bf6aa03d50e7b0'||c.release_ref!=='release/customer-audit26-gallery-recovery-590a-exact26-v3-20261220')fail('customer audit gallery recovery26 V3 exact reviewed tree/release');
    if(c.backend_revision!=='b9ed45a83f1c9caa0cfb754cc19ac846652986dd'||c.backend_tree!=='346a219c08e5318a7082fc5b3986c4f05267a7ee'||c.backend_digest!=='sha256:dbac014e52919bb3f8e01e342a8c0f2ff8a8e504d870007ac3427f1af69d2ce4')fail('customer audit gallery recovery26 V3 retained backend');
    if(hash(JSON.stringify({protected_before:c.protected_before,protected:c.protected,context_hashes:c.context_hashes,test_context:c.test_context,retained_backend_proof:c.retained_backend_proof,workflow:c.workflow,workflow_sha256:c.workflow_sha256}))!=='5c21e5ec9e5e05a6cf58d363d800cf30e0f76f0f2bac741e3dd7afb41677fd2f')fail('customer audit gallery recovery26 V3 sealed protected/context/workflow pins');
    if(c.source_sha!=='8a96ee510231563b0d94ff849a4a18ac9fd055b5'||!/^[0-9a-f]{40}$/.test(c.source_sha||''))fail('customer audit gallery recovery26 V3 genuine immutable source commit required');

  }else if(c.kind==='customer-audit26-parser-origin-590a-exact26-v2'){
    if(names.length!==26||hash(JSON.stringify(c.paths))!=='478bdde268606ba75a84754f4ea4caa5a16f16fba7fa974b8c9f0a40217bf4e0')fail('closed customer audit parser-origin26 V2 exact26 path/blob/mode map');
    if(c.base_sha!=='590a7a02cd15baf35d51464e897f710ac1561e87'||c.base_tree!=='788af64936a7e1e000d4cc786f5f19c0e3a57229'||c.production_base_sha!=='590a7a02cd15baf35d51464e897f710ac1561e87'||c.production_storefront_digest!=='sha256:220f33a9893d8e1ddbb03abc1f905c9be344c5184c665e0da26b73c489bd073c')fail('customer audit parser-origin26 V2 genuine parent and actual production pair');
    if(c.source_tree!=='809966156e7be8a9ca07f8d855cce819561fc0d9'||c.release_ref!=='release/customer-audit26-parser-origin-590a-exact26-v2-20261220')fail('customer audit parser-origin26 V2 exact reviewed tree/release');
    if(c.backend_revision!=='b9ed45a83f1c9caa0cfb754cc19ac846652986dd'||c.backend_tree!=='346a219c08e5318a7082fc5b3986c4f05267a7ee'||c.backend_digest!=='sha256:dbac014e52919bb3f8e01e342a8c0f2ff8a8e504d870007ac3427f1af69d2ce4')fail('customer audit parser-origin26 V2 retained backend');
    if(hash(JSON.stringify({protected_before:c.protected_before,protected:c.protected,context_hashes:c.context_hashes,test_context:c.test_context,retained_backend_proof:c.retained_backend_proof,workflow:c.workflow,workflow_sha256:c.workflow_sha256}))!=='9c78a7d8c20ebebba776aa56c6e9daf46c59c70d1c7562dc63bf8e02f4f72b3b')fail('customer audit parser-origin26 V2 sealed protected/context/workflow pins');
    if(c.source_sha!=='e22790b4ff6279715e902809c026c6f9f4866d7a')fail('customer audit parser-origin26 V2 genuine immutable source commit required');

  }else if(c.kind==='customer-audit26-590a-exact26-v1'){
    if(names.length!==26||hash(JSON.stringify(c.paths))!=='09089f25fbba22cbd0ff34f7dd6967433fbd2e4f0d1513d863c881eb0df76727')fail('closed customer audit26 exact26 path/blob/mode map');
    if(c.base_sha!=='590a7a02cd15baf35d51464e897f710ac1561e87'||c.base_tree!=='788af64936a7e1e000d4cc786f5f19c0e3a57229'||c.production_base_sha!=='590a7a02cd15baf35d51464e897f710ac1561e87'||c.production_storefront_digest!=='sha256:220f33a9893d8e1ddbb03abc1f905c9be344c5184c665e0da26b73c489bd073c')fail('customer audit26 genuine parent and actual production pair');
    if(c.source_tree!=='3f8f091419bed1b35023496d4b359e69807787a4'||c.release_ref!=='release/customer-audit26-590a-exact26-20261218')fail('customer audit26 exact reviewed tree/release');
    if(c.backend_revision!=='b9ed45a83f1c9caa0cfb754cc19ac846652986dd'||c.backend_tree!=='346a219c08e5318a7082fc5b3986c4f05267a7ee'||c.backend_digest!=='sha256:dbac014e52919bb3f8e01e342a8c0f2ff8a8e504d870007ac3427f1af69d2ce4')fail('customer audit26 retained backend');
    if(hash(JSON.stringify({protected_before:c.protected_before,protected:c.protected,context_hashes:c.context_hashes,test_context:c.test_context,retained_backend_proof:c.retained_backend_proof,workflow:c.workflow,workflow_sha256:c.workflow_sha256}))!=='63707910c146db9aff313f14a2a7ae86e5861991b8e0bae235db96b97ee0e0ba')fail('customer audit26 sealed protected/context/workflow pins');
    if(!/^[0-9a-f]{40}$/.test(c.source_sha||'')||c.source_sha===c.base_sha)fail('customer audit26 genuine immutable source commit required');

  }else if(c.kind==='seo-titles39-fifth10-59c7-exact3-v1'){
    if(names.length!==3||hash(JSON.stringify(c.paths))!=='d7f2e6051c596abd4029a6fd110ac391ac38dc2f89511cd9b8f752e34b904e5a')fail('closed title39 fifth10 exact3 path/blob/mode map');
    if(c.base_sha!=='59c71073c9f7fcd3e768436bd118aff8f4fb7380'||c.base_tree!=='2602cbfd59bf353253056c339d5c36fcbe6a0a35'||c.production_base_sha!=='59c71073c9f7fcd3e768436bd118aff8f4fb7380'||c.production_storefront_digest!=='sha256:5a32817d117c362ec20acd66cb5c2f8d2967dfc2396ca1842e1bd0a3abf91d8d')fail('title39 fifth10 genuine parent and actual production pair');
    if(c.source_tree!=='788af64936a7e1e000d4cc786f5f19c0e3a57229'||c.release_ref!=='release/seo-titles39-fifth10-59c7-exact3-20261218')fail('title39 fifth10 exact reviewed tree/release');
    if(c.backend_revision!=='b9ed45a83f1c9caa0cfb754cc19ac846652986dd'||c.backend_tree!=='346a219c08e5318a7082fc5b3986c4f05267a7ee'||c.backend_digest!=='sha256:dbac014e52919bb3f8e01e342a8c0f2ff8a8e504d870007ac3427f1af69d2ce4')fail('title39 fifth10 retained backend');
    if(hash(JSON.stringify({protected_before:c.protected_before,protected:c.protected,context_hashes:c.context_hashes,test_context:c.test_context,retained_backend_proof:c.retained_backend_proof,workflow:c.workflow,workflow_sha256:c.workflow_sha256}))!=='6380d28be4ab763d8714c3da04c1dbf5b8d66abd5dc7aa3678dd7917727242a0')fail('title39 fifth10 sealed protected/context/workflow pins');
    if(!/^[0-9a-f]{40}$/.test(c.source_sha||'')||c.source_sha===c.base_sha)fail('title39 fifth10 genuine immutable source commit required');

  }else if(c.kind==='seo-links-fourth10-337f-exact1-v1'){
    if(names.length!==1||hash(JSON.stringify(c.paths))!=='1cd0b64f10c7a31cbb00ef3cbd68e17c385c9e9476fd6a0f1345955ab1af8f17')fail('closed fourth10 exact1 path/blob/mode map');
    if(c.base_sha!=='337f0fd5899e9b22891d2055db405f0736e6846a'||c.base_tree!=='4626f3a94939fd538c99f65d67461fcbaf4afcb3'||c.production_base_sha!=='337f0fd5899e9b22891d2055db405f0736e6846a'||c.production_storefront_digest!=='sha256:65b1711500697d43b8dfa01ea8abd3babb1fe4cb46a67ea196f0c8d1bf19c787')fail('fourth10 genuine parent and actual production pair');
    if(c.source_tree!=='2602cbfd59bf353253056c339d5c36fcbe6a0a35'||c.release_ref!=='release/seo-links-fourth10-337f-exact1-20261218')fail('fourth10 exact reviewed tree/release');
    if(c.backend_revision!=='e916d69c50a20fa3a9194f0ee2d13826f520e898'||c.backend_tree!=='ce4531dcb359e55825ac7a27f7c72566827a4dcb'||c.backend_digest!=='sha256:702b57d87b4ad54af3f0b28f172cc32e9854c0abceacedcc480cb0fd65e60c03')fail('fourth10 retained backend');
    if(hash(JSON.stringify({protected_before:c.protected_before,protected:c.protected,context_hashes:c.context_hashes,test_context:c.test_context,retained_backend_proof:c.retained_backend_proof,workflow:c.workflow,workflow_sha256:c.workflow_sha256}))!=='5875978a6a053fbf820e089a363fc9bb95cab79933818c44903604819c125850')fail('fourth10 sealed protected/context/workflow pins');
    if(!/^[0-9a-f]{40}$/.test(c.source_sha||'')||c.source_sha===c.base_sha)fail('fourth10 genuine immutable source commit required');
  }else if(c.kind==='seo-links-third10-3da184-exact1-v1'){
    if(names.length!==1||hash(JSON.stringify(c.paths))!=='4367875fcb3acad02ace33ccfd933247b0eb6dda8bbc72f90f75780ba4644012')fail('closed third10 exact1 path/blob/mode map');
    if(c.base_sha!=='3da18478960bb29b6871d3af8fff03f9497092b5'||c.base_tree!=='cb9ccd083c9c3882769a4a1c5641b6ef8c8ad71c'||c.production_base_sha!=='3da18478960bb29b6871d3af8fff03f9497092b5'||c.production_storefront_digest!=='sha256:a1c179ee4fd6bb80bcb4b3e2d4fc65c8da1db8f6619a5e6eb7cfb11ea3323d4c')fail('third10 genuine parent and actual production pair');
    if(c.source_tree!=='4626f3a94939fd538c99f65d67461fcbaf4afcb3'||c.release_ref!=='release/seo-links-third10-3da184-exact1-20261211')fail('third10 exact reviewed tree/release');
    if(c.backend_revision!=='7ab282657f09c521fcfa4604a5c992355deb175c'||c.backend_tree!=='e21ac219c98e666cd0d1f79fb629c2d783372b81'||c.backend_digest!=='sha256:89e93a7256704b285bd0d210f2592da2449d47d1b423364f9bbeceb2287e274c')fail('third10 retained backend');
    if(hash(JSON.stringify({protected_before:c.protected_before,protected:c.protected,context_hashes:c.context_hashes,test_context:c.test_context,retained_backend_proof:c.retained_backend_proof,workflow:c.workflow,workflow_sha256:c.workflow_sha256}))!=='a8b08136ebef61318f7a336891203104fb7a2f4d2d8945dec9401459fbaa49b8')fail('third10 sealed protected/context/workflow pins');
    if(!/^[0-9a-f]{40}$/.test(c.source_sha||'')||c.source_sha===c.base_sha)fail('third10 genuine immutable source commit required');
  }else if(c.kind==='seo-links-next10-87e4-exact1-v1'){
    if(names.length!==1||hash(JSON.stringify(c.paths))!=='b2b6db9dd1b6714f5a80b38c4f8066f8df099f694a847f942c6fac2caa656856')fail('closed next10 exact1 path/blob/mode map');
    if(c.base_sha!=='87e4f00fbd7b4b33435e62fe5943b9290071b1ab'||c.base_tree!=='d86e2ea61a4830e24ea88f6b67e8a7ab80848755'||c.production_base_sha!=='87e4f00fbd7b4b33435e62fe5943b9290071b1ab'||c.production_storefront_digest!=='sha256:0cff397d4847246b134843174c593aaf8f968e75bd2c35d46635146b6c45fc59')fail('next10 genuine parent and actual production pair');
    if(c.source_tree!=='cb9ccd083c9c3882769a4a1c5641b6ef8c8ad71c'||c.release_ref!=='release/seo-links-next10-87e4-exact1-20261211')fail('next10 exact reviewed tree/release');
    if(c.backend_revision!=='7ab282657f09c521fcfa4604a5c992355deb175c'||c.backend_tree!=='e21ac219c98e666cd0d1f79fb629c2d783372b81'||c.backend_digest!=='sha256:89e93a7256704b285bd0d210f2592da2449d47d1b423364f9bbeceb2287e274c')fail('next10 retained backend');
    if(hash(JSON.stringify({protected_before:c.protected_before,protected:c.protected,context_hashes:c.context_hashes,test_context:c.test_context,retained_backend_proof:c.retained_backend_proof,workflow:c.workflow,workflow_sha256:c.workflow_sha256}))!=='33289343975b85820d66b36a8eb0c72a0052f2bae49338f2a5805e60debf677b')fail('next10 sealed protected/context/workflow pins');
    if(!/^[0-9a-f]{40}$/.test(c.source_sha||'')||c.source_sha===c.base_sha)fail('next10 genuine immutable source commit required');
  }else if(c.kind==='seo-links10-8-c0af-exact4-v1'){
    if(names.length!==4||hash(JSON.stringify(c.paths))!=='665cec71bd4a3e81f6392763e8245941e911cf99aec284b9604d0a6e2913b36c')fail('closed links10+8 exact4 path/blob/mode map');
    if(c.base_sha!=='c0af6c63172c65b9d8c93c5b69783326772fe3b6'||c.base_tree!=='cbaa85cb4a23b48a199eb18328fc300bad8432b8'||c.production_base_sha!=='c0af6c63172c65b9d8c93c5b69783326772fe3b6'||c.production_storefront_digest!=='sha256:076f65f41e2a2b038d428ba7ae9addf8b2b1334f79e14f48ea1908f1c8cecbb7')fail('links10+8 genuine parent and actual production pair');
    if(c.source_tree!=='d86e2ea61a4830e24ea88f6b67e8a7ab80848755'||c.release_ref!=='release/seo-links10-8-c0af-exact4-20261211')fail('links10+8 exact reviewed tree/release');
    if(c.backend_revision!=='7ab282657f09c521fcfa4604a5c992355deb175c'||c.backend_tree!=='e21ac219c98e666cd0d1f79fb629c2d783372b81'||c.backend_digest!=='sha256:89e93a7256704b285bd0d210f2592da2449d47d1b423364f9bbeceb2287e274c')fail('links10+8 retained backend');
    if(hash(JSON.stringify({protected_before:c.protected_before,protected:c.protected,context_hashes:c.context_hashes,test_context:c.test_context,retained_backend_proof:c.retained_backend_proof,workflow:c.workflow,workflow_sha256:c.workflow_sha256}))!=='7e6ca66b1d16cbce6ee6fab3a2500a26ab74ed6dbdd5cb35dcbe60ecca47fc6e')fail('links10+8 sealed protected/context/workflow pins');
    if(!/^[0-9a-f]{40}$/.test(c.source_sha||'')||c.source_sha===c.base_sha)fail('links10+8 genuine immutable source commit required');
  }else if(c.kind==='seo-ru4-nojs-41e10-exact3-v1'){
    if(names.length!==3||hash(JSON.stringify(c.paths))!=='ede046fe3cff2a6696493348406bc8996addef3d6cde97e5091fe2ca3c268860')fail('closed RU4 noJS exact3 path/blob/mode map');
    if(c.base_sha!=='41e10a42542a65bd66d678b2a6ba78524f18e3b3'||c.base_tree!=='2b9673a0318678c1fc6d224d0ebbad89cbb7d221'||c.production_base_sha!=='fbeac89f6ba5d720b0a0b997ad5f0ab625c1febb'||c.production_storefront_digest!=='sha256:12b1159e505e7723fd16e7909ae5c670dbb8de5b0e40465077cdfd637e168d50')fail('RU4 noJS genuine parent and actual production pair');
    if(c.source_tree!=='cbaa85cb4a23b48a199eb18328fc300bad8432b8'||c.release_ref!=='release/seo-ru4-nojs-41e10-exact3-20261210')fail('RU4 noJS exact reviewed tree/release');
    if(c.backend_revision!=='b121f193064aea1733a132bca431f082e6ae8072'||c.backend_tree!=='ecd092a0f057865c361ae07f0c4efcee07210f41'||c.backend_digest!=='sha256:98c0bf52c856b6a047957cc135ce8bdf5266ca5cb7859836a5b9c6ee69a0712f')fail('RU4 noJS retained backend');
    if(hash(JSON.stringify({protected_before:c.protected_before,protected:c.protected,context_hashes:c.context_hashes,test_context:c.test_context,retained_backend_proof:c.retained_backend_proof,workflow:c.workflow,workflow_sha256:c.workflow_sha256}))!=='a5b96d2fed6841176dc6271cc24b2eb4a1ec681581d737719c57067f22c67b98')fail('RU4 noJS sealed protected/context/workflow pins');
    if(!/^[0-9a-f]{40}$/.test(c.source_sha||'')||c.source_sha===c.base_sha)fail('RU4 noJS genuine immutable source commit required');
  }else if(c.kind==='seo-ru4-shell-fbeac-exact2-v1'){
    if(names.length!==2||hash(JSON.stringify(c.paths))!=='8eadc48e522fb5563dfa965ba99a41f2f589d5705d62f39880e68e685946af81')fail('closed RU4 shell exact2 path/blob/mode map');
    if(c.base_sha!=='fbeac89f6ba5d720b0a0b997ad5f0ab625c1febb'||c.base_tree!=='9fe7752c72aaa07a4f71657ef43b4987f3940c6e'||c.production_base_sha!=='fbeac89f6ba5d720b0a0b997ad5f0ab625c1febb'||c.production_storefront_digest!=='sha256:12b1159e505e7723fd16e7909ae5c670dbb8de5b0e40465077cdfd637e168d50')fail('RU4 shell genuine parent and actual production pair');
    if(c.source_tree!=='2b9673a0318678c1fc6d224d0ebbad89cbb7d221'||c.release_ref!=='release/seo-ru4-shell-fbeac-exact2-20261210')fail('RU4 shell exact reviewed tree/release');
    if(c.backend_revision!=='b121f193064aea1733a132bca431f082e6ae8072'||c.backend_tree!=='ecd092a0f057865c361ae07f0c4efcee07210f41'||c.backend_digest!=='sha256:98c0bf52c856b6a047957cc135ce8bdf5266ca5cb7859836a5b9c6ee69a0712f')fail('RU4 shell retained backend');
    if(hash(JSON.stringify({protected_before:c.protected_before,protected:c.protected,context_hashes:c.context_hashes,test_context:c.test_context,retained_backend_proof:c.retained_backend_proof,workflow:c.workflow,workflow_sha256:c.workflow_sha256}))!=='fb5d68e42c5929afe322f75ab0dbb9b6e8ad7f64628f430c3ce1c4e0fa72ea98')fail('RU4 shell sealed protected/context/workflow pins');
    if(!/^[0-9a-f]{40}$/.test(c.source_sha||'')||c.source_sha===c.base_sha)fail('RU4 shell genuine immutable source commit required');
  }else if(c.kind==='seo-contacts-analytics-0e02-exact4-v1'){
    if(names.length!==4||hash(JSON.stringify(c.paths))!=='33c5a805ee7b8fc7d8942b070e7d3fd6ad64b95cb1010e285db8e9a21e2e27f1')fail('closed contacts analytics exact4 path/blob/mode map');
    if(c.base_sha!=='0e02d170eb56eb324fd21974cb38d919ce03820d'||c.base_tree!=='d46f7d35ca07e10bccf12624ef9a04d9c404976e'||c.production_base_sha!=='0e02d170eb56eb324fd21974cb38d919ce03820d'||c.production_storefront_digest!=='sha256:ee46a331fa56937b08bbb4ba72a6bdeacab2980a30beffa6bdb06e9dd27ebfa8')fail('contacts analytics genuine parent and actual production pair');
    if(c.source_tree!=='9fe7752c72aaa07a4f71657ef43b4987f3940c6e'||c.release_ref!=='release/seo-contacts-analytics-0e02-exact4-20261210')fail('contacts analytics exact reviewed tree/release');
    if(c.backend_revision!=='b121f193064aea1733a132bca431f082e6ae8072'||c.backend_tree!=='ecd092a0f057865c361ae07f0c4efcee07210f41'||c.backend_digest!=='sha256:98c0bf52c856b6a047957cc135ce8bdf5266ca5cb7859836a5b9c6ee69a0712f')fail('contacts analytics retained backend');
    if(hash(JSON.stringify({protected_before:c.protected_before,protected:c.protected,context_hashes:c.context_hashes,test_context:c.test_context,retained_backend_proof:c.retained_backend_proof,workflow:c.workflow,workflow_sha256:c.workflow_sha256}))!=='4adea7ba070dd2c632e0ea0b01a28afa32b416f52af64d5e5bac778bd09ad7df')fail('contacts analytics sealed protected/context/workflow pins');
    if(!/^[0-9a-f]{40}$/.test(c.source_sha||'')||c.source_sha===c.base_sha)fail('contacts analytics genuine immutable source commit required');
  }else if(c.kind==='seo-category5-spacing-5910-exact1-v1'){
    if(names.length!==1||hash(JSON.stringify(c.paths))!=='33827a404e5e10808b96fd7a5159ae126112b2764d798e07cf2a12ba73403ac7')fail('closed CATEGORY5 spacing exact1 path/blob/mode map');
    if(c.base_sha!=='5910531f08c5daa552e530018e6dfc152005e772'||c.base_tree!=='bb998fe144931be416ac87e3c1f79b46d49b8189'||c.production_base_sha!=='8b9e7810acfaf6fe11d2f80f0619c4309e764f8e'||c.production_storefront_digest!=='sha256:bf915038c37d38307c130e331aaf4d2c148fe00b415096a934f8b1f97677fa9b')fail('CATEGORY5 spacing genuine parent and production pair');
    if(c.source_tree!=='d46f7d35ca07e10bccf12624ef9a04d9c404976e'||c.release_ref!=='release/seo-category5-spacing-5910-20261204')fail('CATEGORY5 spacing exact reviewed tree/release');
    if(c.backend_revision!=='b121f193064aea1733a132bca431f082e6ae8072'||c.backend_tree!=='ecd092a0f057865c361ae07f0c4efcee07210f41'||c.backend_digest!=='sha256:98c0bf52c856b6a047957cc135ce8bdf5266ca5cb7859836a5b9c6ee69a0712f')fail('CATEGORY5 spacing retained backend');
    if(hash(JSON.stringify({protected_before:c.protected_before,protected:c.protected,context_hashes:c.context_hashes,test_context:c.test_context,retained_backend_proof:c.retained_backend_proof,workflow:c.workflow,workflow_sha256:c.workflow_sha256}))!=='d2a2de63e2e0afaa7a65ba31bfc1b9e3fcd1c80ba03c0a72ef57629419f68558')fail('CATEGORY5 spacing sealed protected/context/workflow pins');
    if(!/^[0-9a-f]{40}$/.test(c.source_sha||'')||c.source_sha===c.base_sha)fail('CATEGORY5 spacing genuine immutable source commit required');
  }else if(c.kind==='seo-category5-http404-9b86-exact3-v1'){
    if(names.length!==3||hash(JSON.stringify(c.paths))!=='3cb8474c3cb42edfeac50d558bed7348669e351c5f25c1a2978bf8e4ab6b6fe6')fail('closed CATEGORY5 HTTP404 exact3 path/blob/mode map');
    // This is the genuine accepted source parent, not a claim that it was published.
    if(c.base_sha!=='9b86b17af26dcefeba9193d47d1cc834d8b74397'||c.base_tree!=='6e2989372841018a798b6137d7f49c46f4a4bab3'||c.production_base_sha!=='8b9e7810acfaf6fe11d2f80f0619c4309e764f8e'||c.production_storefront_digest!=='sha256:bf915038c37d38307c130e331aaf4d2c148fe00b415096a934f8b1f97677fa9b')fail('CATEGORY5 HTTP404 sealed source parent and published image');
    if(c.source_tree!=='bb998fe144931be416ac87e3c1f79b46d49b8189'||c.release_ref!=='release/seo-category5-http404-9b86-20261128')fail('CATEGORY5 HTTP404 exact reviewed tree/release');
    if(c.backend_revision!=='b121f193064aea1733a132bca431f082e6ae8072'||c.backend_tree!=='ecd092a0f057865c361ae07f0c4efcee07210f41'||c.backend_digest!=='sha256:98c0bf52c856b6a047957cc135ce8bdf5266ca5cb7859836a5b9c6ee69a0712f')fail('CATEGORY5 HTTP404 retained backend');
    if(hash(JSON.stringify({protected_before:c.protected_before,protected:c.protected,context_hashes:c.context_hashes,test_context:c.test_context,retained_backend_proof:c.retained_backend_proof,workflow:c.workflow,workflow_sha256:c.workflow_sha256}))!=='79cb9d278e48aecc75629dbe40915a7da3eec9b9f71d3918232b21e69a0f8ff0')fail('CATEGORY5 HTTP404 sealed protected/context/workflow pins');
    // NULL source identity never admits; unchanged sourceFacts verifies genuine Git metadata.
    if(!/^[0-9a-f]{40}$/.test(c.source_sha||'')||c.source_sha===c.base_sha)fail('CATEGORY5 HTTP404 genuine immutable source commit required');
  }else if(c.kind==='seo-category5-8b9e-exact10-v1'){
    if(names.length!==10||hash(JSON.stringify(c.paths))!=='a03500dd0788cbbc0cd87fa91fa66e250f9357a586b191bfc2a443e4c815ed09')fail('closed CATEGORY5 exact10 path/blob/mode map');
    if(c.base_sha!=='8b9e7810acfaf6fe11d2f80f0619c4309e764f8e'||c.base_tree!=='cbdc23ab79a0dd19b05487569cb44c5c99fac288'||c.production_storefront_digest!=='sha256:bf915038c37d38307c130e331aaf4d2c148fe00b415096a934f8b1f97677fa9b')fail('CATEGORY5 actual published base');
    if(c.source_tree!=='6e2989372841018a798b6137d7f49c46f4a4bab3'||c.release_ref!=='release/seo-category5-8b9e-20261127')fail('CATEGORY5 exact reviewed tree/release');
    if(c.backend_revision!=='b121f193064aea1733a132bca431f082e6ae8072'||c.backend_tree!=='ecd092a0f057865c361ae07f0c4efcee07210f41'||c.backend_digest!=='sha256:98c0bf52c856b6a047957cc135ce8bdf5266ca5cb7859836a5b9c6ee69a0712f')fail('CATEGORY5 retained backend');
    if(hash(JSON.stringify({protected_before:c.protected_before,protected:c.protected,context_hashes:c.context_hashes,test_context:c.test_context,retained_backend_proof:c.retained_backend_proof,workflow:c.workflow,workflow_sha256:c.workflow_sha256}))!=='0ff318e94da3b90ce44eaf8422d8216a984e2a67871aadcbaaa1cbd9eef65186')fail('CATEGORY5 sealed protected/context/workflow pins');
    // Draft NULL never admits a source. sourceFacts independently checks actual HEAD/tree/one-parent/ref/blobs.
    if(!/^[0-9a-f]{40}$/.test(c.source_sha||'')||c.source_sha===c.base_sha)fail('CATEGORY5 genuine immutable source commit required');
  }else if(['photo-card-sku-c3f1-exact166-v1','photo-card-sku-c3f1-exact166-ts2300-v1','photo-card-sku-c3f1-exact166-origin-v1','photo-card-sku-c3f1-exact168-fidelity19-v1','photo-card-sku-c3f1-exact168-prepared-recovery-v1'].includes(c.kind)){
    const recovery168=c.kind==='photo-card-sku-c3f1-exact168-prepared-recovery-v1';
    const fidelity168=recovery168||c.kind==='photo-card-sku-c3f1-exact168-fidelity19-v1';
    const closedCount=fidelity168?168:166;
    const profileOrigin=c.kind==='photo-card-sku-c3f1-exact166-origin-v1'||fidelity168;
    const ts2300=c.kind==='photo-card-sku-c3f1-exact166-ts2300-v1'||profileOrigin;
    // Reuse reviewed semantics; actual local166 blob descriptors are now closed too.
    // Genuine sourceFacts/Git and NULL-identity rejection remain mandatory.
    const semantic=Object.fromEntries(names.map(file=>{const p=c.paths[file];return [file,{before:p?.before,after:p?.after,mode:p?.mode,before_mode:p?.before_mode}];}));
    if(names.length!==closedCount||hash(JSON.stringify(semantic))!==(recovery168?'79b0d0b6cc1de88e33eacb659f13de7c7dacf8b045f0c88ab1d38fbc12b7fa53':fidelity168?'740246d97d5e59d548f3a91e156c91a7eb69e18127660ae046c60e42a6523bb5':profileOrigin?'5d732fae92e36c44f1e876f6a92c0df65da47e8cc34fe821234e04d6761971df':ts2300?'793a670d90d803e0b3a71c58cd73db63b0394cbba4c6d1dcc99a71eec716590a':'4b17fd6cdf99b80f6f8ee85851893f8e06008eb0fc1a3d62ac70a96798157986'))fail('closed exact'+closedCount+' path/hash/mode semantics');
    if(hash(JSON.stringify(c.paths))!==(recovery168?'82281119033c52ec0c207ed42e8da40ea53836e2843b8f8edc15d5a6391633c5':fidelity168?'4d23dada1a822156d2420861cbb3573f1149b5d8b9ff3faef960fe9e18a1ec1e':profileOrigin?'d97965459f225d2e8156535e6366b7504c197be58d0c55aaee75ba776542137f':ts2300?'f054648a7a459ea456cc83a4c4042f3593cc82f3c561008fb58cbb506a6feec2':'8fb7019d0037058c2f3bca4c265a14807837fb73d8dac9e207cf7e0b2286cb01'))fail('closed exact'+closedCount+' actual blob map');
    if(c.base_sha!=='c3f1bb46f74a326ea0cd2f0fa9465edecc530dac'||c.base_tree!=='21e92f51db20c3845981d6cf47c63f5bc4df9af5')fail('exact166 actual published P02 base');
    if(hash(JSON.stringify([c.protected_before,c.protected,c.context_hashes,c.test_context]))!==(recovery168?'336b459cf092af8a271051089cbd7ae37e2d09a27ac9f141da0f7645a05a22f8':fidelity168?'4d2b4b671ebb6db302cf77d852849a7e5e2d5c6ff354e2d205d3572b4409643c':ts2300?'966564651537ab32a29b24e297577127bd14e4d2238603de9aedfb5e198a66a6':'3f1f25952967be956427c43dd56a2ee6db17f5a67313afac5d0d70315596b723'))fail('closed exact'+closedCount+' protected/context pins');
    if(c.backend_revision!=='b121f193064aea1733a132bca431f082e6ae8072'||c.backend_tree!=='ecd092a0f057865c361ae07f0c4efcee07210f41'||c.backend_digest!=='sha256:98c0bf52c856b6a047957cc135ce8bdf5266ca5cb7859836a5b9c6ee69a0712f')fail('exact166 retained backend');
    // Published c3f1/84b7 is pinned by accepted stability evidence; fresh CAS stays required.
    if(c.production_storefront_digest!=='sha256:84b7a7efbd7109db7246eb1167ae0f1935d289333fec88d322d7b13391fcb230')fail('exact166 published P02 image required');
    if(!/^[0-9a-f]{40}$/.test(c.source_sha||'')||!/^[0-9a-f]{40}$/.test(c.source_tree||'')||c.source_sha===c.base_sha||c.source_tree===c.base_tree||!/^release\/[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(c.release_ref||'')||c.release_ref.includes('..'))fail('exact166 genuine source identities required');
  }else if(c.kind!=='common-storefront-b461-v1'||names.length!==79||JSON.stringify(names)!==JSON.stringify([...names].sort()))fail('closed common path map');
  for(const file of names){
    const p=c.paths[file];
    if(!/^apps\/storefront\/(src|public|docs|scripts)\/[A-Za-z0-9._/\[\]()-]+$/.test(file)||file.split('/').includes('..')||!p||!/^([0-9a-f]{64})$/.test(p.after)||!(p.before===null||/^[0-9a-f]{64}$/.test(p.before))||!['100644','100755'].includes(p.mode)||!(/^[0-9a-f]{40}$/.test(p.after_blob))||!(p.before_blob===null||/^[0-9a-f]{40}$/.test(p.before_blob)))fail('common path contract');
  }
  if(Object.keys(c.test_overlays).length)fail('common source must contain sealed tests');
  return c.paths;
}
function workflowEnvironment(id,c){
  const values={POLICY_ID:id,RELEASE_REF:c.release_ref,BASE_SHA:['seo-category5-http404-9b86-exact3-v1','seo-category5-spacing-5910-exact1-v1','seo-contacts-analytics-0e02-exact4-v1','seo-ru4-shell-fbeac-exact2-v1','seo-ru4-nojs-41e10-exact3-v1','seo-links10-8-c0af-exact4-v1','seo-links-next10-87e4-exact1-v1','seo-links-third10-3da184-exact1-v1','seo-links-fourth10-337f-exact1-v1','seo-titles39-fifth10-59c7-exact3-v1','customer-audit26-590a-exact26-v1','customer-audit26-parser-origin-590a-exact26-v2','customer-audit26-gallery-recovery-590a-exact26-v3','seo-links-final20-8a96-exact2-v1','seo-category-texts5-e189-exact1-v1','storefront-ui-ec98-exact22-v1','storefront-ui-focus-ec98-exact23-v1','storefront-mobile-controls-8d6a-exact6-v1','storefront-catalog-three-d565-exact10-v1','storefront-catalog-nojs-d565-exact12-v1','storefront-catalog-pool-a0d8-exact4-v1','storefront-oliver-four-2ceeaa77-exact3-v1','storefront-home3-d069aaa7-exact4-v1','storefront-mv12-5e4ce7c8-exact12-v1','storefront-mv12fix-5e4ce7c8-exact12-v1','storefront-mv12b-5e4ce7c8-exact12-v1','storefront-visual6-9107910f-exact4-v1'].includes(c.kind)?c.production_base_sha:c.base_sha,BE_REVISION:c.backend_revision,BE_DIGEST:c.backend_digest,SF_BASE_DIGEST:c.production_storefront_digest,TEST_OVERLAY_MODE:Object.keys(c.test_overlays).length?'sealed':'none',TEST_CONTEXT_MODE:testContextMap(c)?'sealed':'none'};
  if(!/^[a-z0-9-]+$/.test(id)||!/^release\/[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(c.release_ref)||c.release_ref.includes('..')||![c.source_sha,c.source_tree,c.base_sha,c.base_tree,c.backend_revision,c.backend_tree].every(x=>/^[0-9a-f]{40}$/.test(x))||![c.backend_digest,c.production_storefront_digest].every(x=>/^sha256:[0-9a-f]{64}$/.test(x)))fail('unsafe registered workflow identity');
  sourcePaths(c);
  return Object.entries(values).map(([k,v])=>`${k}=${v}\n`).join('');
}
function requireInput(c,i){
  if(c.kind==='storefront-visual6-9107910f-exact4-v1'&&(c.production_base_sha!=='9107910f5fb180ee2933bce32ca608f9306d16c7'||c.production_storefront_digest!=='sha256:38b685241a4d687aaf95100a0e9c96f1bdea76de907b59ca819cb852ad555b4c'))fail('VISUAL6 exact production pair');
  if(c.kind==='storefront-mv12b-5e4ce7c8-exact12-v1'&&(c.production_base_sha!=='5e4ce7c869bab9823857b101ad8f62283cfabe72'||c.production_storefront_digest!=='sha256:4d4442e017e82d58eafcdd500eaf1592866f92a5322245a95f6d94b4df3d151f'))fail('MV12B exact production pair');
  if(c.kind==='storefront-mv12fix-5e4ce7c8-exact12-v1'&&(c.production_base_sha!=='5e4ce7c869bab9823857b101ad8f62283cfabe72'||c.production_storefront_digest!=='sha256:4d4442e017e82d58eafcdd500eaf1592866f92a5322245a95f6d94b4df3d151f'))fail('MV12FIX exact production pair');
  if(c.kind==='storefront-mv12-5e4ce7c8-exact12-v1'&&(c.production_base_sha!=='5e4ce7c869bab9823857b101ad8f62283cfabe72'||c.production_storefront_digest!=='sha256:4d4442e017e82d58eafcdd500eaf1592866f92a5322245a95f6d94b4df3d151f'))fail('MV12 exact production pair');
  if(c.kind==='storefront-home3-d069aaa7-exact4-v1'&&(c.production_base_sha!=='d069aaa7310e5836356f6f874c3844c24aadc416'||c.production_storefront_digest!=='sha256:78dfd2c461e6b8d63e7304087d16a5f2cb1c14819f9bb66eab75c39b9136d0a5'))fail('Home3 exact production pair');
  if(c.kind==='storefront-oliver-four-2ceeaa77-exact3-v1'&&(c.production_base_sha!=='2ceeaa77737227c67f823a3e6029056e4a1ea39e'||c.production_storefront_digest!=='sha256:471670b084b15d04c5443e32ace1d71bde2a4947001485fcebc00ca73dc23932'))fail('OliverFour exact production pair');
  if(c.kind==='storefront-catalog-pool-a0d8-exact4-v1'&&(c.production_base_sha!=='a0d826017ea663de480eb9f98bc319a13a77a1f6'||c.production_storefront_digest!=='sha256:629787e5bebd43bdea003d00e795cc51ad3de79b95239bbb4a25d176b02c1b1e'))fail('CatalogPool exact production pair');
  if(c.kind==='storefront-catalog-nojs-d565-exact12-v1'&&(c.production_base_sha!=='d565aaa14e3f9df96046e4361856b1a9681712b4'||c.production_storefront_digest!=='sha256:a4630256fbb2a10e0b0f894bc00b1af738ea1b37b423708c563ff76d4d3ccdce'))fail('CatalogFix exact production pair');
  if(c.kind==='storefront-catalog-three-d565-exact10-v1'&&(c.production_base_sha!=='d565aaa14e3f9df96046e4361856b1a9681712b4'||c.production_storefront_digest!=='sha256:a4630256fbb2a10e0b0f894bc00b1af738ea1b37b423708c563ff76d4d3ccdce'))fail('CatalogThree exact production pair');
  if(c.kind==='storefront-mobile-controls-8d6a-exact6-v1'&&(c.production_base_sha!=='8d6a417b378d4c2505e63a739bb55cb69c535ba2'||c.production_storefront_digest!=='sha256:7b224a465ed34c0a852c5b9666c56030e1f1f8face548c7abe52aa05c5ee5e1a'))fail('MobileSeven exact production pair');
  if(c.kind==='storefront-ui-focus-ec98-exact23-v1'&&(c.production_base_sha!=='ec98bff611542f028c72aba9aefb0088ab59b9f3'||c.production_storefront_digest!=='sha256:783d0ba1e0e5cf76022477a8ff38eb602d4bd926ce53ba5b97028ce5fe966021'))fail('UI24Focus exact production pair');
  if(c.kind==='storefront-ui-ec98-exact22-v1'&&(c.production_base_sha!=='ec98bff611542f028c72aba9aefb0088ab59b9f3'||c.production_storefront_digest!=='sha256:783d0ba1e0e5cf76022477a8ff38eb602d4bd926ce53ba5b97028ce5fe966021'))fail('UI24 exact production pair');
  if(c.kind==='seo-category-texts5-e189-exact1-v1'&&(c.production_base_sha!=='e189a9260c32cf15b4f55bea58342679ef1b3c33'||c.production_storefront_digest!=='sha256:ce49eee14b193e919cc63a20cc48a0b59b71417b68115da2c305eb73f618e3a8'))fail('SEO5 exact production pair');
  if(c.kind==='seo-links-final20-8a96-exact2-v1'&&(c.production_base_sha!=='8a96ee510231563b0d94ff849a4a18ac9fd055b5'||c.production_storefront_digest!=='sha256:4dd68594647403bff9698ab401b4bf74fb5bd316f1af501ea5d00a783c918ed5'))fail('final20 exact2 production pair');
  if(c.kind==='customer-audit26-gallery-recovery-590a-exact26-v3'&&(c.production_base_sha!=='590a7a02cd15baf35d51464e897f710ac1561e87'||c.production_storefront_digest!=='sha256:220f33a9893d8e1ddbb03abc1f905c9be344c5184c665e0da26b73c489bd073c'))fail('customer audit gallery recovery26 V3 exact production pair');
  if(c.kind==='customer-audit26-parser-origin-590a-exact26-v2'&&(c.production_base_sha!=='590a7a02cd15baf35d51464e897f710ac1561e87'||c.production_storefront_digest!=='sha256:220f33a9893d8e1ddbb03abc1f905c9be344c5184c665e0da26b73c489bd073c'))fail('customer audit parser-origin26 V2 exact production pair');
  if(c.kind==='customer-audit26-590a-exact26-v1'&&(c.production_base_sha!=='590a7a02cd15baf35d51464e897f710ac1561e87'||c.production_storefront_digest!=='sha256:220f33a9893d8e1ddbb03abc1f905c9be344c5184c665e0da26b73c489bd073c'))fail('customer audit26 exact production pair');
  if(c.kind==='seo-titles39-fifth10-59c7-exact3-v1'&&(c.production_base_sha!=='59c71073c9f7fcd3e768436bd118aff8f4fb7380'||c.production_storefront_digest!=='sha256:5a32817d117c362ec20acd66cb5c2f8d2967dfc2396ca1842e1bd0a3abf91d8d'))fail('title39 fifth10 exact production pair');
  if(c.kind==='seo-links-fourth10-337f-exact1-v1'&&(c.production_base_sha!=='337f0fd5899e9b22891d2055db405f0736e6846a'||c.production_storefront_digest!=='sha256:65b1711500697d43b8dfa01ea8abd3babb1fe4cb46a67ea196f0c8d1bf19c787'))fail('fourth10 exact production pair');
  if(c.kind==='seo-links-third10-3da184-exact1-v1'&&(c.production_base_sha!=='3da18478960bb29b6871d3af8fff03f9497092b5'||c.production_storefront_digest!=='sha256:a1c179ee4fd6bb80bcb4b3e2d4fc65c8da1db8f6619a5e6eb7cfb11ea3323d4c'))fail('third10 exact production pair');
  if(c.kind==='seo-links-next10-87e4-exact1-v1'&&(c.production_base_sha!=='87e4f00fbd7b4b33435e62fe5943b9290071b1ab'||c.production_storefront_digest!=='sha256:0cff397d4847246b134843174c593aaf8f968e75bd2c35d46635146b6c45fc59'))fail('next10 exact production pair');
  if(c.kind==='seo-links10-8-c0af-exact4-v1'&&(c.production_base_sha!=='c0af6c63172c65b9d8c93c5b69783326772fe3b6'||c.production_storefront_digest!=='sha256:076f65f41e2a2b038d428ba7ae9addf8b2b1334f79e14f48ea1908f1c8cecbb7'))fail('links10+8 exact production pair');
  if(c.kind==='seo-ru4-nojs-41e10-exact3-v1'&&(c.production_base_sha!=='fbeac89f6ba5d720b0a0b997ad5f0ab625c1febb'||c.production_storefront_digest!=='sha256:12b1159e505e7723fd16e7909ae5c670dbb8de5b0e40465077cdfd637e168d50'))fail('RU4 noJS exact production pair');
  if(c.kind==='seo-ru4-shell-fbeac-exact2-v1'&&(c.production_base_sha!=='fbeac89f6ba5d720b0a0b997ad5f0ab625c1febb'||c.production_storefront_digest!=='sha256:12b1159e505e7723fd16e7909ae5c670dbb8de5b0e40465077cdfd637e168d50'))fail('RU4 shell exact production pair');
  if(c.kind==='seo-contacts-analytics-0e02-exact4-v1'&&(c.production_base_sha!=='0e02d170eb56eb324fd21974cb38d919ce03820d'||c.production_storefront_digest!=='sha256:ee46a331fa56937b08bbb4ba72a6bdeacab2980a30beffa6bdb06e9dd27ebfa8'))fail('contacts analytics exact production pair');
  if(['seo-category5-http404-9b86-exact3-v1','seo-category5-spacing-5910-exact1-v1'].includes(c.kind)&&c.production_base_sha!=='8b9e7810acfaf6fe11d2f80f0619c4309e764f8e')fail('CATEGORY5 HTTP404 exact production base');
  for(const [field,key] of [['sourceSha','source_sha'],['productionBaseSha',['seo-category5-http404-9b86-exact3-v1','seo-category5-spacing-5910-exact1-v1','seo-contacts-analytics-0e02-exact4-v1','seo-ru4-shell-fbeac-exact2-v1','seo-ru4-nojs-41e10-exact3-v1','seo-links10-8-c0af-exact4-v1','seo-links-next10-87e4-exact1-v1','seo-links-third10-3da184-exact1-v1','seo-links-fourth10-337f-exact1-v1','seo-titles39-fifth10-59c7-exact3-v1','customer-audit26-590a-exact26-v1','customer-audit26-parser-origin-590a-exact26-v2','customer-audit26-gallery-recovery-590a-exact26-v3','seo-links-final20-8a96-exact2-v1','seo-category-texts5-e189-exact1-v1','storefront-ui-ec98-exact22-v1','storefront-ui-focus-ec98-exact23-v1','storefront-mobile-controls-8d6a-exact6-v1','storefront-catalog-three-d565-exact10-v1','storefront-catalog-nojs-d565-exact12-v1','storefront-catalog-pool-a0d8-exact4-v1','storefront-oliver-four-2ceeaa77-exact3-v1','storefront-home3-d069aaa7-exact4-v1','storefront-mv12-5e4ce7c8-exact12-v1','storefront-mv12fix-5e4ce7c8-exact12-v1','storefront-mv12b-5e4ce7c8-exact12-v1','storefront-visual6-9107910f-exact4-v1'].includes(c.kind)?'production_base_sha':'base_sha'],['releaseRef','release_ref'],['backendRevision','backend_revision'],['backendDigest','backend_digest'],['productionStorefrontDigest','production_storefront_digest']])if(i[field]!==c[key])fail('contract mismatch: '+field);
  if(!/^[0-9a-f]{40}$/.test(i.trustedPolicySha||''))fail('trusted policy SHA');
}
function sourceFacts(c,repo,post,job,checkExtra=null,contextOpts=undefined){
  if(!Object.hasOwn(JOBS,job))fail('job key');
  if(git(repo,['rev-parse','HEAD'])!==c.source_sha||git(repo,['rev-parse',c.source_sha+'^{tree}'])!==c.source_tree)fail('source checkout/tree');
  if(git(repo,['show','-s','--format=%P',c.source_sha])!==c.base_sha)fail('one genuine parent');
  if(git(repo,['rev-parse',c.base_sha+'^{tree}'])!==c.base_tree)fail('base tree');
  if(git(repo,['rev-parse','refs/remotes/origin/'+c.release_ref])!==c.source_sha)fail('release tip');
  const names=git(repo,['diff','--no-renames','--name-only',c.base_sha,c.source_sha]).split('\n').filter(Boolean);
  const paths=sourcePaths(c);
  if(JSON.stringify(names)!==JSON.stringify(Object.keys(paths)))fail('exact source path map');
  const blob=(ref,file)=>execFileSync('git',['-C',repo,'show',ref+':'+file],{stdio:['ignore','pipe','pipe'],timeout:15000,maxBuffer:8*1024*1024});
  for(const [file,p]of Object.entries(paths)){
    const before=git(repo,['ls-tree',c.base_sha,'--',file]),after=git(repo,['ls-tree',c.source_sha,'--',file]);
    if(p.before===null?before!=='':hash(blob(c.base_sha,file))!==p.before)fail('source before blob');
    if(hash(blob(c.source_sha,file))!==p.after)fail('source after blob');
    if(c.paths&&(after!==`${p.mode} blob ${p.after_blob}\t${file}`||(p.before_blob===null?before!=='':before!==`${p.before_mode} blob ${p.before_blob}\t${file}`)))fail('source mode/blob identity');
  }
  for(const [file,sha]of Object.entries(c.protected))if(hash(fs.readFileSync(path.join(repo,file)))!==sha||hash(blob(c.source_sha,file))!==sha)fail('protected blob');
  if(c.paths)for(const [file,sha]of Object.entries(c.protected_before))if(hash(blob(c.base_sha,file))!==sha)fail('protected base blob');
  if(git(repo,['rev-parse',c.backend_revision+':apps/backend'])!==c.backend_tree)fail('retained backend tree');
  // SF-only Git context stays equal to its declared base. The retained live
  // backend is a separate component, authenticated above and by retainedBackend.
  if(c.paths&&git(repo,['rev-parse',c.source_sha+':apps/backend'])!==git(repo,['rev-parse',c.base_sha+':apps/backend']))fail('common source backend differs from declared base');
  const delta=git(repo,['diff','--name-only','HEAD']).split('\n').filter(Boolean);
  const expected=post&&job==='storefront'?Object.keys(c.test_overlays):[];
  if(JSON.stringify(delta.sort())!==JSON.stringify(expected.sort()))fail('working source delta');
  for(const file of delta)if(hash(fs.readFileSync(path.join(repo,file)))!==c.test_overlays[file])fail('unsealed overlay');
  (checkExtra||require(path.join(__dirname,'validate-isolated-storefront-bake.cjs')).assertNoExtraProductionSource)(repo);
  return {sourceSha:c.source_sha,sourceTree:c.source_tree,baseSha:c.base_sha,releaseRef:c.release_ref,backendTree:c.backend_tree,overlay:post&&job==='storefront'?c.test_overlays:{},...testContextFacts(c,repo,post,job,contextOpts)};
}
function trustedContext(c,sha){
  if(process.env.GITHUB_REF!=='refs/heads/main'||process.env.GITHUB_SHA!==sha||process.env.GITHUB_REPOSITORY!==REPO)fail('trusted main execution');
  if(git(ROOT,['rev-parse','HEAD'])!==sha||git(ROOT,['diff','--name-only','HEAD']))fail('trusted checkout dirty');
  for(const [file,value]of Object.entries(c.context_hashes))if(hash(fs.readFileSync(path.join(ROOT,file)))!==value)fail('trusted template drift');
  if(hash(fs.readFileSync(path.join(ROOT,c.workflow)))!==c.workflow_sha256)fail('qualification workflow bytes');
}
// PROPOSAL ONLY: explicit registered retained main BE component, not SF-source CI.
function mainBackendDefinition(c){
  const p=c.retained_backend_proof;
  if(!p||p.mode!=='authenticated-main-component-v1'||JSON.stringify(Object.keys(p).sort())!==JSON.stringify(['component_id','mode']))fail('closed retained component selector');
  const definitions=registry().retained_backend_components||{};
  if(!Object.hasOwn(definitions,p.component_id))fail('unregistered retained backend component');
  const d=definitions[p.component_id];
  if(d.mode!==p.mode||d.source_sha!==c.backend_revision||d.backend_tree!==c.backend_tree||d.digest!==c.backend_digest)fail('retained component contract mismatch');
  if(git(ROOT,['rev-parse',d.source_sha+'^{tree}'])!==d.source_tree||git(ROOT,['rev-parse',d.source_sha+':apps/backend'])!==d.backend_tree)fail('retained component source/tree');
  return d;
}
function mainBackendSummary(c,d){
  return {origin:'authenticated-main-backend-component-v1',componentId:c.retained_backend_proof.component_id,
    componentRevision:d.source_sha,componentTree:d.backend_tree,componentDigest:d.digest,
    registeredDefinitionSha256:hash(JSON.stringify(d)),sourceCI:d.source_ci,officialBuild:d.official_build,
    OCI:d.oci,audit:d.accepted_evidence_sha256};
}
function mainBackendIO(){
  return {
    api:suffix=>JSON.parse(execFileSync('gh',['api',`repos/${REPO}/${suffix}`],{maxBuffer:4*1024*1024,timeout:30000})),
    archive:id=>execFileSync('gh',['api',`repos/${REPO}/actions/artifacts/${id}/zip`],{maxBuffer:8*1024*1024,timeout:30000}),
    manifest:bytes=>{
      const py=String.raw`import io,sys,zipfile,stat
b=sys.stdin.buffer.read(8388609);assert len(b)<=8388608
with zipfile.ZipFile(io.BytesIO(b)) as z:
 rows=[x for x in z.infolist() if not x.is_dir()]
 names=[x.filename for x in rows]
 assert len(names)==len(set(names)) and set(names)<=set(['build-manifest.json','release-manifest.partial.json']) and 'build-manifest.json' in names
 for x in rows: assert stat.S_IFMT(x.external_attr>>16)!=stat.S_IFLNK and x.file_size<=262144
 sys.stdout.buffer.write(z.read('build-manifest.json'))`;
      return execFileSync('python3',['-c',py],{input:bytes,maxBuffer:262144,timeout:15000,stdio:['pipe','pipe','pipe']});
    },
    oci:(kind,digest)=>{
      if(!['manifests','blobs'].includes(kind)||!/^sha256:[0-9a-f]{64}$/.test(digest))fail('closed OCI metadata request');
      const py=String.raw`import sys,json,urllib.request,urllib.parse
kind,digest=sys.argv[1:];repo='saintgroovie/woodright-backend'
u='https://ghcr.io/token?'+urllib.parse.urlencode({'service':'ghcr.io','scope':'repository:'+repo+':pull'})
t=json.load(urllib.request.urlopen(u,timeout=30))['token']
r=urllib.request.Request('https://ghcr.io/v2/'+repo+'/'+kind+'/'+digest,headers={'Authorization':'Bearer '+t,'Accept':'application/vnd.oci.image.index.v1+json, application/vnd.oci.image.manifest.v1+json'})
b=urllib.request.urlopen(r,timeout=30).read(4194305);assert len(b)<=4194304
sys.stdout.buffer.write(b)`;
      return execFileSync('python3',['-c',py,kind,digest],{maxBuffer:4*1024*1024,timeout:65000});
    }
  };
}
function collectMainBackend(c,io=mainBackendIO()){
  const d=mainBackendDefinition(c);
  const need=(ok,message)=>{if(!ok)fail(message);};
  function runJob(spec,workflow,event,expectedName){
    const run=io.api('actions/runs/'+spec.run_id);
    need(run.id===spec.run_id&&run.repository?.full_name===REPO&&run.path===workflow&&run.event===event&&run.head_branch==='main'&&run.head_sha===d.source_sha&&run.run_attempt===spec.attempt&&run.status==='completed'&&run.conclusion==='success','retained component run');
    const jobs=io.api(`actions/runs/${spec.run_id}/attempts/${spec.attempt}/jobs?per_page=100`).jobs;
    const found=jobs.filter(x=>x.id===spec.job_id&&x.name===expectedName);
    need(found.length===1,'retained component job membership');const j=found[0];
    need(j.run_id===spec.run_id&&j.run_attempt===spec.attempt&&j.head_sha===d.source_sha&&j.status==='completed'&&j.conclusion==='success'&&j.check_run_url===`https://api.github.com/repos/${REPO}/check-runs/${spec.check_id}`,'retained component job');
    const check=io.api('check-runs/'+spec.check_id);
    need(check.id===spec.check_id&&check.name===expectedName&&check.head_sha===d.source_sha&&check.app?.slug==='github-actions'&&check.check_suite?.id===run.check_suite_id&&check.status==='completed'&&check.conclusion==='success','retained component check');
    return {run,job:j};
  }
  runJob(d.source_ci,'.github/workflows/pr-checks.yml','push','Backend fidelity tests');
  const build=runJob(d.official_build,'.github/workflows/build-staging-images.yml','workflow_dispatch','build');
  const steps=Object.fromEntries(build.job.steps.map(x=>[x.name,x.conclusion]));
  need(steps['Build and push backend (unique tag)']==='success'&&steps['SHA parity + write build manifest (release_authorized=false)']==='success'&&steps['Promote mutable-sha alias (optional, non-authoritative)']==='skipped','retained component build steps');
  const artifacts=io.api(`actions/runs/${d.official_build.run_id}/artifacts?per_page=100`).artifacts;
  const spec=d.official_build,rows=artifacts.filter(x=>x.id===spec.artifact_id&&x.name===spec.artifact_name);
  need(rows.length===1&&rows[0].expired===false&&rows[0].workflow_run?.id===spec.run_id&&rows[0].workflow_run?.head_sha===d.source_sha&&rows[0].digest===spec.archive_digest,'retained component artifact');
  const archive=io.archive(spec.artifact_id);need(Buffer.isBuffer(archive)&&archive.length<=8*1024*1024&&'sha256:'+hash(archive)===spec.archive_digest,'retained component archive SHA');
  const raw=io.manifest(archive);need(Buffer.isBuffer(raw)&&raw.length<=262144&&hash(raw)===spec.manifest_sha256,'retained component manifest SHA');const manifest=JSON.parse(raw);
  need(manifest.source_sha===d.source_sha&&manifest.source_branch==='main'&&manifest.workflow_run_id===String(spec.run_id)&&manifest.workflow_run_attempt===spec.attempt&&manifest.event_name==='workflow_dispatch'&&manifest.build_profile==='public_production'&&manifest.release_authorized===false&&Array.isArray(manifest.convenience_aliases)&&manifest.convenience_aliases.length===0&&manifest.backend?.digest===d.digest&&manifest.backend?.oci_revision===d.source_sha&&manifest.backend?.unique_tag===spec.unique_tag&&!manifest.backend?.reused,'retained component native manifest');
  function metadata(kind,digest){const bytes=io.oci(kind,digest);need(Buffer.isBuffer(bytes)&&bytes.length<=4*1024*1024&&'sha256:'+hash(bytes)===digest,'retained component OCI SHA');return JSON.parse(bytes);}
  const root=metadata('manifests',d.digest),platforms=root.manifests?.filter(x=>x.platform?.os==='linux'&&x.platform?.architecture==='amd64');
  need(platforms?.length===1&&platforms[0].digest===d.oci.platform_digest,'retained component platform');
  const platform=metadata('manifests',d.oci.platform_digest);need(platform.config?.digest===d.oci.config_digest,'retained component config descriptor');
  const config=metadata('blobs',d.oci.config_digest),labels=config.config?.Labels||{},env=Object.fromEntries((config.config?.Env||[]).map(x=>{const i=x.indexOf('=');return [x.slice(0,i),x.slice(i+1)];}));
  need(config.os==='linux'&&config.architecture==='amd64'&&labels['org.opencontainers.image.revision']===d.source_sha&&labels['com.woodright.deployment-owner']==='Dokploy'&&labels['woodright.workflow.run_id']===String(spec.run_id)&&labels['woodright.workflow.run_attempt']===String(spec.attempt)&&labels['woodright.image.build_profile']==='public_production'&&labels['woodright.image.build_profile_checksum']===manifest.profile_checksum&&env.WOODRIGHT_BACKEND_SOURCE_SHA===d.source_sha&&JSON.stringify(config.config.Cmd)===JSON.stringify(['./node_modules/.bin/medusa','start'])&&config.config.WorkingDir==='/server','retained component OCI source/profile');
  return mainBackendSummary(c,d);
}

function retainedBackend(c,policySha){
  const mode=c.retained_backend_proof?.mode;
  if(mode!==undefined){if(mode!=='authenticated-main-component-v1')fail('unknown retained backend proof mode');return collectMainBackend(c);}
  if(c.retained_backend_proof?.component_id!==undefined)fail('untyped retained component selector');
  // Only the retained backend component is reused. This is NOT old-source CI for the new cart SHA.
  const old=require(path.join(__dirname,'validate-isolated-storefront-bake.cjs'));
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wr-cart-backend-proof-'));
  try{
    const checks=old.collectSourceChecks({sourceSha:c.retained_backend_proof.source_sha,trustedPolicySha:policySha,
      runtimePolicy:c.retained_backend_proof.runtime_policy,qualificationRunId:c.retained_backend_proof.run_id,
      sourceChecksFile:path.join(dir,'accepted.json')});
    const found=checks.filter(x=>x.name==='Backend fidelity tests');
    if(found.length!==1||found[0].conclusion!=='success')fail('accepted backend check absent');
    return {origin:'authenticated-retained-backend-only',componentRevision:c.backend_revision,componentTree:c.backend_tree,
      componentDigest:c.backend_digest,qualificationSource:c.retained_backend_proof.source_sha,check:found[0]};
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
function validateSeal(c,seal,input,job,runId,registrySha){
  const expected={schema:1,sourceSha:c.source_sha,sourceTree:c.source_tree,baseSha:c.base_sha,releaseRef:c.release_ref,
    backendTree:c.backend_tree,policySha:input.trustedPolicySha,registrySha,job,runId,attempt:1,postChecks:true,
    context:job==='release-governance'?'trusted-policy':job==='backend-fidelity'?'retained-backend-proof':'candidate-with-sealed-test-context'};
  for(const [key,value]of Object.entries(expected))if(seal[key]!==value)fail('seal mismatch: '+key);
  const overlays=job==='storefront'?c.test_overlays:{};
  if(JSON.stringify(seal.overlay)!==JSON.stringify(overlays))fail('seal overlay');
  const tc=testContextMap(c);
  if(tc){const expectedContext=job==='storefront'?tc:{};if(JSON.stringify(canonicalTestContext(seal.testContext))!==JSON.stringify(expectedContext)||seal.testContextDigest!==hash(JSON.stringify(expectedContext)))fail('seal test context/digest');}
  else if(seal.testContext!==undefined||seal.testContextDigest!==undefined)fail('unexpected test context seal');
  if(job==='backend-fidelity'){
    const proof=seal.retainedBackend;
    if(c.retained_backend_proof?.mode!==undefined){
      if(c.retained_backend_proof.mode!=='authenticated-main-component-v1')fail('unknown retained backend proof mode');
      const expected=mainBackendSummary(c,mainBackendDefinition(c));
      if(JSON.stringify(proof)!==JSON.stringify(expected))fail('retained main backend sealed provenance');
    }else{
    if(!proof||proof.origin!=='authenticated-retained-backend-only'||proof.componentRevision!==c.backend_revision||proof.componentDigest!==c.backend_digest||proof.componentTree!==c.backend_tree||proof.qualificationSource!==c.retained_backend_proof.source_sha||proof.check?.source_sha!==c.retained_backend_proof.source_sha||proof.check?.run_id!==c.retained_backend_proof.run_id||proof.check?.conclusion!=='success'||proof.check?.name!=='Backend fidelity tests')fail('retained backend provenance');
    }
  }else if(seal.retainedBackend!==undefined)fail('unexpected backend reuse');
}
function extractArchive(bytes){
  const script=`import io,sys,zipfile,stat
b=sys.stdin.buffer.read(8388609)
assert len(b)<=8388608
with zipfile.ZipFile(io.BytesIO(b)) as z:
 a=z.infolist()
 assert len(a)==1 and a[0].filename=='qualification.json' and not a[0].is_dir()
 assert stat.S_IFMT(a[0].external_attr>>16)!=stat.S_IFLNK and a[0].file_size<=65536
 out=z.read(a[0]); assert len(out)<=65536
 sys.stdout.buffer.write(out)
`;
  return execFileSync('python3',['-c',script],{input:bytes,maxBuffer:65536,timeout:15000,stdio:['pipe','pipe','pipe']});
}
function collectRun(c,input,api,loadArchive,registrySha,extract=extractArchive){
  if(!Number.isSafeInteger(input.runId)||input.runId<=0||String(input.runId)===process.env.GITHUB_RUN_ID)fail('separate qualification run');
  const run=api('actions/runs/'+input.runId);
  if(run.id!==input.runId||run.repository?.full_name!==REPO||run.path!==c.workflow||run.event!=='workflow_dispatch'||run.head_branch!=='main'||run.head_sha!==input.trustedPolicySha||run.run_attempt!==1||run.status!=='completed'||run.conclusion!=='success')fail('qualification run identity');
  const jobs=api(`actions/runs/${input.runId}/attempts/1/jobs?per_page=100`).jobs;
  const artifacts=api(`actions/runs/${input.runId}/artifacts?per_page=100`).artifacts;
  const receipts=[];
  for(const [key,name]of Object.entries(JOBS)){
    const matches=jobs.filter(x=>x.name===name);
    if(matches.length!==1)fail('job membership');const job=matches[0];
    if(job.status!=='completed'||job.conclusion!=='success'||job.head_sha!==input.trustedPolicySha||job.run_id!==input.runId||job.run_attempt!==1)fail('job result');
    const prefix=`https://api.github.com/repos/${REPO}/check-runs/`;
    if(!job.check_run_url?.startsWith(prefix))fail('check URL');
    const id=Number(job.check_run_url.slice(prefix.length));if(!Number.isSafeInteger(id)||id<=0)fail('check ID');
    const check=api('check-runs/'+id);
    if(check.id!==id||check.name!==name||check.app?.slug!=='github-actions'||check.head_sha!==input.trustedPolicySha||check.check_suite?.id!==run.check_suite_id||check.status!=='completed'||check.conclusion!=='success')fail('check membership');
    const artifactName=`source-qualification-${input.runId}-1-${key}`;
    const found=artifacts.filter(x=>x.name===artifactName&&x.expired===false);
    if(found.length!==1||!Number.isSafeInteger(found[0].id)||found[0].id<=0||found[0].workflow_run?.id!==input.runId||found[0].workflow_run?.head_sha!==input.trustedPolicySha||!/^sha256:[0-9a-f]{64}$/.test(found[0].digest||''))fail('seal artifact membership');
    const archive=loadArchive(input.runId,found[0].id);
    if(!Buffer.isBuffer(archive)||archive.length>8*1024*1024||'sha256:'+hash(archive)!==found[0].digest)fail('downloaded artifact archive digest mismatch');
    const bytes=extract(archive);if(bytes.length>65536)fail('seal size');
    const seal=JSON.parse(bytes);validateSeal(c,seal,input,key,input.runId,registrySha);
    receipts.push({name,jobId:job.id,checkId:id,artifactId:found[0].id,artifactDigest:found[0].digest,artifactArchiveDigestVerified:true,sealSha256:hash(bytes),sourceSha:c.source_sha,contextSha:input.trustedPolicySha,origin:seal.context,...(c.test_context?{testContext:seal.testContext,testContextDigest:seal.testContextDigest}:{})});
  }
  return {schema:1,sourceSha:c.source_sha,sourceTree:c.source_tree,policySha:input.trustedPolicySha,runId:input.runId,attempt:1,workflow:c.workflow,receipts};
}
function recognized(c,input){return input.releaseRef===c.release_ref||input.sourceSha===c.source_sha;}
function args(argv){const out={};for(let n=0;n<argv.length;n++){const x=argv[n];if(['--qualification-only','--github-output','--post-checks','--admit-build','--resolve-contract','--install-test-context','--cleanup-test-context'].includes(x))out[x]=true;else{if(!x.startsWith('--')||n+1>=argv.length)fail('CLI');out[x]=argv[++n];}}return out;}
function main(argv){
  const a=args(argv),reg=registry();
  const input={repo:a['--repo'],sourceSha:a['--source-sha'],productionBaseSha:a['--production-base-sha'],releaseRef:a['--release-ref'],backendRevision:a['--backend-revision'],backendDigest:a['--backend-digest'],productionStorefrontDigest:a['--production-storefront-digest'],trustedPolicySha:a['--trusted-policy-sha']};
  const selected=selectContract(reg,input,a['--qualification-key']);
  if(a['--resolve-contract']){
    if(!selected)fail('unregistered workflow source');
    trustedContext(selected.contract,input.trustedPolicySha);
    fs.appendFileSync(a['--environment-output'],workflowEnvironment(selected.id,selected.contract));return;
  }
  if(a['--admit-build']&&!selected){
    fs.writeFileSync(a['--evidence-output'],JSON.stringify({status:'NOT_REGISTERED_EXISTING_GATES_UNCHANGED'})+'\n');return;
  }
  if(!selected||(!a['--admit-build']&&a['--qualification-key']!==selected.id))fail('qualification key');
  const c=selected.contract;
  requireInput(c,input);
  if(a['--cleanup-test-context']){
    if(a['--qualification-job']!=='storefront'||a['--admit-build']||a['--install-test-context'])fail('context cleanup mode');
    const cleaned=contextWorker(c,input.repo,'cleanup',true); // ownership cleanup precedes dirty-source reporting
    trustedContext(c,input.trustedPolicySha);sourceFacts(c,input.repo,false,'storefront');console.log(JSON.stringify({testContextCleanup:cleaned,sourceClean:true}));return;
  }
  trustedContext(c,input.trustedPolicySha);
  if(a['--install-test-context']){
    if(a['--qualification-job']!=='storefront'||a['--admit-build'])fail('context install mode');
    sourceFacts(c,input.repo,false,'storefront');const installed=contextWorker(c,input.repo,'install',true);testContextFacts(c,input.repo,true,'storefront');console.log(JSON.stringify({testContextInstalled:installed}));return;
  }
  const registrySha=hash(fs.readFileSync(path.join(__dirname,'storefront-source-qualifications.json')));
  if(a['--admit-build']){
    sourceFacts(c,input.repo,false,'storefront');
    const api=suffix=>JSON.parse(execFileSync('gh',['api',`repos/${REPO}/${suffix}`],{encoding:'utf8',maxBuffer:2*1024*1024}));
    // Select by authenticated artifact ID, not a second name lookup. Verify ZIP bytes before extraction.
    const load=(_run,id)=>execFileSync('gh',['api',`repos/${REPO}/actions/artifacts/${id}/zip`],{maxBuffer:8*1024*1024,timeout:30000,stdio:['ignore','pipe','pipe']});
    const receipt=collectRun(c,{...input,runId:Number(a['--qualification-run-id'])},api,load,registrySha);
    fs.writeFileSync(a['--evidence-output'],JSON.stringify(receipt,null,2)+'\n');return;
  }
  const job=a['--qualification-job'],facts=sourceFacts(c,input.repo,!!a['--post-checks'],job);
  const attempt=Number(process.env.GITHUB_RUN_ATTEMPT),runId=Number(process.env.GITHUB_RUN_ID);
  if(attempt!==1||!Number.isSafeInteger(runId)||runId<=0)fail('workflow attempt');
  const seal={schema:1,...facts,policySha:input.trustedPolicySha,registrySha,job,runId,attempt,postChecks:!!a['--post-checks'],context:job==='release-governance'?'trusted-policy':job==='backend-fidelity'?'retained-backend-proof':'candidate-with-sealed-test-context'};
  if(job==='backend-fidelity')seal.retainedBackend=retainedBackend(c,input.trustedPolicySha);
  fs.writeFileSync(a['--evidence-output'],JSON.stringify(seal,null,2)+'\n');
  if(a['--github-output'])fs.appendFileSync(process.env.GITHUB_OUTPUT,`reused_gates=${job==='backend-fidelity'}\n`);
}
module.exports={retainedBackend,mainBackendIO,mainBackendDefinition,mainBackendSummary,collectMainBackend,requireInput,sourceFacts,validateSeal,collectRun,extractArchive,recognized,selectContract,sourcePaths,workflowEnvironment,testContextMap,testContextFacts,contextWorker,TEST_CONTEXT_FILE,JOBS};
if(require.main===module){try{main(process.argv.slice(2));}catch(error){process.stderr.write(error.message+'\n');process.exitCode=1;}}
