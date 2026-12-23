import {createHash} from 'node:crypto';
import {cp,mkdir,readdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';

// Every frontend release gets a new URL path, not just a query string.
// Relative lazy imports (QR scanner/export) stay inside the same release.
export async function versionFrontend(sourceDir='public',outputDir='pages-dist'){
 const entries=(await readdir(sourceDir,{withFileTypes:true}))
  .filter(entry=>entry.isFile()&&/\.(js|css)$/.test(entry.name)&&entry.name!=='sw.js')
  .map(entry=>entry.name).sort();
 const vendorDir=join(sourceDir,'vendor');
 const vendorFiles=(await readdir(vendorDir,{recursive:true,withFileTypes:true}))
  .filter(entry=>entry.isFile())
  .map(entry=>join(entry.parentPath||entry.path,entry.name)).sort();
 const hash=createHash('sha256');
 for(const name of entries)hash.update(name).update(await readFile(join(sourceDir,name)));
 for(const path of vendorFiles)hash.update(path.slice(vendorDir.length)).update(await readFile(path));
 const revision=hash.digest('hex').slice(0,16);
 const prefix='/release/'+revision;
 const dest=join(outputDir,'release',revision);
 await mkdir(dest,{recursive:true});
 for(const name of entries)await cp(join(sourceDir,name),join(dest,name));
 await cp(vendorDir,join(dest,'vendor'),{recursive:true});
 const html=await readFile(join(sourceDir,'index.html'),'utf8');
 const versioned=html.replace(/(href|src)="\/([^"?#]+)(?:\?[^"]*)?"/g,(match,attr,name)=>
  entries.includes(name)?attr+'="'+prefix+'/'+name+'"':match
 );
 await writeFile(join(outputDir,'index.html'),versioned);
 return revision;
}
