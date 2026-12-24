from pathlib import Path
import json
manifest_path=Path('src/generated/route-manifest.json')
manifest=json.loads(manifest_path.read_text())
def add(method,path,controller,action,access='authenticated',body=False,status=200):
 dest=Path('src/app/api/v1')/path/'route.ts';dest.parent.mkdir(parents=True,exist_ok=True)
 if not dest.exists():dest.write_text(f'import {{route,options}} from "@/http/handler";\nimport * as controller from "@/controllers/{controller}.controller";\nexport const runtime="nodejs";\nexport const dynamic="force-dynamic";\nexport const OPTIONS=options;\n')
 s=dest.read_text()
 if f'export const {method}=' not in s and f'export const {method} =' not in s:
  opts={'access':access,'status':status}
  if body:opts['body']='json'
  s+=f'export const {method}=route({json.dumps(opts)},controller.{action});\n';dest.write_text(s)
 entry={'method':method,'path':path,'domain':controller,'name':action,'access':access,'body':body,'status':status,'limit':False}
 if not any(e['method']==method and e['path']==path for e in manifest):manifest.append(entry)
for method,path,action,access,body,status in [
 ('POST','auth/login','login','public',True,200),('POST','auth/logout','logout','public',False,200),('POST','auth/refresh','refresh','authenticated',False,200),('GET','auth/profile','profile','authenticated',False,200),('PUT','auth/password','password','authenticated',True,200),('GET','auth/sessions','sessions','authenticated',False,200),('DELETE','auth/sessions/[id]','revoke','authenticated',False,200),('GET','users','list','authenticated',False,200),('POST','users','create','authenticated',True,201),('GET','users/[id]','get','authenticated',False,200),('PATCH','users/[id]','update','authenticated',True,200),('PUT','users/[id]/roles','roles','authenticated',True,200),('PUT','users/[id]/password','reset','authenticated',True,200)]:add(method,path,'accounts',action,access,body,status)
groups=json.loads(Path('src/generated/business-entities.json').read_text())
for group,entities in groups.items():
 for entity in entities:
  prefix=f'admin/{group}/{entity}'
  for method,suffix,action,body,status in [('GET','','listEntity',False,200),('POST','','createEntity',True,201),('GET','/[id]','getEntity',False,200),('PATCH','/[id]','updateEntity',True,200)]:
   add(method,prefix+suffix,'business',f'entity("{group}","{entity}","{action}")',body=body,status=status)
for method,path,action,body,status in [('GET','projects','projects',False,200),('POST','projects','createProject',True,201),('GET','projects/[id]','project',False,200),('GET','project-versions/[id]','profile',False,200),('PATCH','project-versions/[id]','updateProfile',True,200),('GET','returns','returns',False,200),('POST','returns','createReturn',True,201),('GET','returns/[id]','getReturn',False,200),('PUT','returns/[id]/values','saveReturnValue',True,200),('POST','returns/[id]/validate','validateReturn',False,200),('GET','returns/[id]/history','returnHistory',False,200),('POST','returns/[id]/correct','returnCorrection',True,201),('POST','returns/[id]/release','returnRelease',True,200)]:add(method,path,'business',action,body=body,status=status)
for prefix,kind in [('project-versions','profile'),('returns','return'),('project-records','project')]:
 for method,suffix,action,body,status in [('GET','','sectionList',False,200),('POST','','sectionWrite',True,201),('PATCH','/[recordId]','sectionWrite',True,200),('DELETE','/[recordId]','sectionWrite',False,200)]:
  args=f'"{kind}"'+(',true' if method=='DELETE' else '')
  add(method,prefix+'/[id]/[section]'+suffix,'business',f'{action}({args})',body=body,status=status)
for action in ['submit','approve','return','reject']:add('POST','returns/[id]/'+action,'business',f'returnTransition("{action}")',body=True)
for action in ['submit','approve','return','reject','publish','revoke']:add('POST','project-versions/[id]/'+action,'business',f'profileTransition("{action}")',body=True)
for action in ['submit','approve','reject','publish','retire']:add('POST','admin/data/versions/[id]/'+action,'business',f'datasetTransition("{action}")',body=True)
add('GET','admin/data/datasets/[id]/versions','business','datasetVersions')
add('POST','admin/data/datasets/[id]/versions','business','createDatasetVersion',body=True,status=201)
for path,kind in [('admin/monitoring/forms','forms'),('admin/monitoring/indicator-versions','indicators'),('admin/planning/method-versions','methods')]:
 for action in ['approve','retire']:
  if kind=='indicators' and action=='retire':continue
  add('POST',path+'/[id]/'+action,'business',f'definitionTransition("{kind}","{action}")',body=True)
manifest_path.write_text(json.dumps(manifest,indent=2)+'\n')
print('Registered',len(manifest),'HTTP operations')
