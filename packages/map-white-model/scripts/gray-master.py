"""Blender background entry: --python gray-master.py -- --source file --sheet production.json --out new-directory.
The source stays editable in place. This command creates a new, neutral editable master and a bound runtime GLB."""
import argparse
import runpy
import hashlib
import json
import os
import shutil
import struct
import sys
import tempfile
import uuid
from pathlib import Path
import bpy

def digest(path):
    h=hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda:stream.read(1<<20),b''):
            h.update(block)
    return h.hexdigest()

def load_json(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))

def write_json(path, obj):
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=2)+'\n',encoding='utf-8')

def read_glb(path):
    data=path.read_bytes()
    magic,ver,total,length,tag=struct.unpack_from('<4sIII4s',data)
    if (magic,ver,total,tag)!=(b'glTF',2,len(data),b'JSON'):
        raise ValueError('Expected a complete GLB 2.0')
    return json.loads(data[20:20+length]),data[20+length:]

def write_glb(path,doc,tail):
    blob=json.dumps(doc,ensure_ascii=False,separators=(',',':')).encode()
    blob+=b' '*(-len(blob)%4)
    path.write_bytes(struct.pack('<4sIII4s',b'glTF',2,20+len(blob)+len(tail),len(blob),b'JSON')+blob+tail)

def unpack_primitives(src,tmp):
    doc,tail=read_glb(src)
    if doc.get('animations') or doc.get('skins'):
        raise ValueError('Gray master input must be a static architectural asset')
    meshes=doc.get('meshes',[])
    replacement=[]
    nodes=doc.get('nodes',[])
    def visit(index, inherited):
        node=nodes[index]
        meta={**inherited,**node.get('extras',{})}
        for child in node.get('children',[])[:]:
            visit(child,meta)
        if 'mesh' not in node:return
        mesh=meshes[node.pop('mesh')]
        for i,prim in enumerate(mesh['primitives']):
            material=doc.get('materials',[])[prim['material']] if 'material' in prim else {}
            merged={**meta,**mesh.get('extras',{}),**material.get('extras',{}),**prim.get('extras',{})}
            # Preserve original grouping and transform via child nodes; Blender has no primitive-extras UI.
            label=str(merged.get('partId') or merged.get('memberId') or node.get('name','part'))
            child={'name':f'{label}-{i}', 'mesh':len(replacement),'extras':merged}
            replacement.append({**mesh,'primitives':[prim]})
            node.setdefault('children',[]).append(len(nodes))
            nodes.append(child)
    for r in doc['scenes'][doc.get('scene',0)]['nodes']: visit(r,{})
    doc['meshes']=replacement
    write_glb(tmp,doc,tail)

def token(*items):
    return str(uuid.uuid5(uuid.NAMESPACE_URL,json.dumps(items,ensure_ascii=False)))

def matches(row,obj,material,slot):
    target=row['target']
    if not (target.get('object') or target.get('memberId') or target.get('partId')):return False
    pairs={'object':obj.name,'memberId':obj.get('memberId'),'partId':obj.get('partId'),
           'material':material.name if material else '', 'slot':slot}
    if any(k not in (*pairs,'faces') for k in target): raise ValueError('Unknown geometry selector')
    return all(target[k]==v for k,v in pairs.items() if k in target)

def main():
    parser=argparse.ArgumentParser()
    for name in ['source','sheet','out']: parser.add_argument('--'+name,required=True,type=Path)
    parser.add_argument('--entity')
    parser.add_argument('--geometry-style',type=Path)
    args=parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    src=args.source.resolve()
    sheet=load_json(args.sheet)
    from_cards='entities' in sheet
    if from_cards:
        matches_e=[e for e in sheet['entities'] if e['id']==args.entity]
        if len(matches_e)!=1:raise ValueError('Select entity with --entity')
        entry=matches_e[0];cfg=entry['injection']
        if src.suffix.lower()=='.glb':
            white=[o['sha256'] for c in entry['cards'] for o in c['outputs'] if o.get('kind')=='model']
            if digest(src) not in white:raise ValueError('GLB differs from the production card')
        sheet={**cfg,'assetId':entry['id'],'instanceId':'/'.join([str(sheet['mapId']),str(entry.get('parcelId',entry['id'])),entry['id']])}
    if sheet.get('sourceSha256') and (not from_cards or src.suffix.lower()=='.blend') and digest(src)!=sheet['sourceSha256']:raise ValueError('Source fingerprint mismatch')
    if src.suffix.lower()=='.blend' and not sheet.get('sourceSha256') and sheet.get('surfaces'):
        raise ValueError('A native face selector requires the corresponding sourceSha256')
    unresolved=[c for c in sheet.get('alignment',[]) if c['stage'] in ('white','detail') and c['status']!='resolved']
    if unresolved:raise ValueError('Unresolved facts and design '+str([(c['field'],c['scope']) for c in unresolved]))
    rows=sheet.get('surfaces',[])
    if any(not isinstance(r.get('target'),dict) or not all(r.get(k) for k in ('partId','surfaceId','materialIntent','role','source')) for r in rows):
        raise ValueError('Incomplete surface record or evidence')
    out=args.out.resolve()
    inputs={'source':digest(src),'sheet':digest(args.sheet),'entity':args.entity,'tool':digest(Path(__file__))}
    if args.geometry_style:
        inputs.update(geometryStyle=digest(args.geometry_style),styleTool=digest(Path(__file__).with_name('gray-style.py')),presets=digest(Path(__file__).with_name('geometry-presets.json')))
    if out.exists():
        previous=load_json(out/'manifest.json')
        if previous.get('inputs')!=inputs or any(digest(out/k)!=v for k,v in previous['files'].items()):
            raise ValueError('Output revision already exists; select a new directory')
        print('Reused verified gray master',out)
        return
    out.parent.mkdir(parents=True,exist_ok=True)
    tmp=Path(tempfile.mkdtemp(prefix='.gray-',dir=out.parent))
    try:
        if src.suffix.lower()=='.blend':bpy.ops.wm.open_mainfile(filepath=str(src),load_ui=False)
        elif src.suffix.lower()=='.glb':
            bpy.ops.wm.read_factory_settings(use_empty=True)
            incoming=tmp/'input.glb';unpack_primitives(src,incoming)
            bpy.ops.import_scene.gltf(filepath=str(incoming));incoming.unlink()
        else:raise ValueError('Use .blend or .glb')
        records={};seen=set();hits=[0]*len(rows);total=0
        selected=[o for o in bpy.context.scene.objects if o.type=='MESH' and not o.hide_render]
        for obj in selected:
            if obj.data.users>1:obj.data=obj.data.copy()
            mesh=obj.data
            if not len(mesh.polygons):continue
            old=list(mesh.materials)
            asset=str(obj.get('assetId') or sheet.get('assetId') or '')
            instance=str(obj.get('instanceId') or sheet.get('instanceId') or '')
            if not asset or not instance:raise ValueError('Missing assetId or instanceId '+obj.name)
            parent=str(obj.get('partId') or token(asset,obj.name))
            obj['assetId']=asset;obj['instanceId']=instance
            obj['partId']=parent
            declared={}
            for j,row in enumerate(rows):
                for slot,mat in enumerate(old or [None]):
                    if not matches(row,obj,mat,slot):continue
                    chosen=row['target'].get('faces')
                    faces=set(chosen) if chosen is not None else {f.index for f in mesh.polygons if f.material_index==slot}
                    for idx in faces:
                        if idx in declared or idx<0 or idx>=len(mesh.polygons) or mesh.polygons[idx].material_index!=slot:
                            raise ValueError('Ambiguous or invalid face selector '+obj.name)
                        declared[idx]=row
                    hits[j]+=len(faces)
            # Snapshot assignments BEFORE clearing the original slots.
            slots=[]
            for f in mesh.polygons:
                i=f.material_index;m=old[i] if i<len(old) else None
                retained=json.loads(m.get('semanticRecord','{}')) if m else {}
                rule=declared.get(f.index,{})
                srcmat=(retained.get('sourceMaterial') or (m.name if m else 'materialless'))
                part=str(rule.get('partId') or retained.get('partId') or parent)
                surface=str(rule.get('surfaceId') or retained.get('surfaceId') or (obj.get('surfaceId') if len(old)<=1 else None) or token(part,srcmat,i))
                sid=(instance,asset,part,surface)
                data={'instanceId':instance,'assetId':asset,'partId':part,'surfaceId':surface,
                      'entityId':str(obj.get('entityId') or retained.get('entityId') or sheet.get('entityId') or asset),
                      'memberId':str(obj.get('memberId') or retained.get('memberId') or part),
                      'role':rule.get('role') or retained.get('role') or obj.get('role','unclassified'),
                      'materialIntent':rule.get('materialIntent') or retained.get('materialIntent') or obj.get('materialIntent','neutral'),
                      'protected':bool(rule.get('protected') or retained.get('protected') or obj.get('protected')),
                      'sourceMaterial':srcmat,'evidence':rule.get('source') or retained.get('evidence') or ('authored' if obj.get('role') else 'needs-review')}
                for key in ('parcelId','connects'):
                    if key in obj: data[key]=list(obj[key]) if key=='connects' else str(obj[key])
                key='gray-'+token(*sid)
                if key in records and records[key]!=data:raise ValueError('Conflicting semantic surface '+str(sid))
                records[key]=data
                slots.append(key)
            keys=list(dict.fromkeys(slots))
            if seen.intersection(keys):raise ValueError('Duplicate authored surface across independent mesh objects '+obj.name)
            seen.update(keys)
            mesh.materials.clear()
            for k in keys:
                m=bpy.data.materials.new(k);m.use_nodes=True
                bs=m.node_tree.nodes.get('Principled BSDF')
                bs.inputs['Base Color'].default_value=(.52,.52,.52,1)
                bs.inputs['Metallic'].default_value=0;bs.inputs['Roughness'].default_value=.8
                m.diffuse_color=(.52,.52,.52,1)
                m['semanticRecord']=json.dumps(records[k],ensure_ascii=False)
                # Names may be suffixed when reopening an existing gray master.
                mesh.materials.append(m)
            indices={k:i for i,k in enumerate(keys)}
            attr=mesh.attributes.get('semantic_face_group')
            if not attr:attr=mesh.attributes.new('semantic_face_group','INT','FACE')
            if attr.domain!='FACE' or attr.data_type!='INT':raise ValueError('Unexpected semantic_face_group attribute')
            for f,k in zip(mesh.polygons,slots):
                f.material_index=indices[k];attr.data[f.index].value=indices[k]
            obj['semanticSlots']=json.dumps([records[k] for k in keys],ensure_ascii=False)
            total+=len(slots)
        if not total or any(v==0 for v in hits):raise ValueError('No geometry or unmatched authoring selectors '+str([i for i,n in enumerate(hits) if not n]))
        style=None
        if args.geometry_style:
            recipe=load_json(args.geometry_style)
            if recipe.get('sourceSha256')!=inputs['source']:raise ValueError('Geometry style source mismatch')
            style=runpy.run_path(str(Path(__file__).with_name('gray-style.py')))['style_objects'](selected,recipe)
        bpy.context.preferences.filepaths.save_version=0
        # Batch exports do not need a user thumbnail cache.
        bpy.context.preferences.filepaths.file_preview_type='NONE'
        bpy.ops.wm.save_as_mainfile(filepath=str(tmp/'gray.blend'),relative_remap=True,compress=True)
        bpy.ops.object.select_all(action='DESELECT')
        for obj in selected:obj.select_set(True)
        # glTF export_apply is global. Evaluate only the edited objects; otherwise
        # enabling a frame bevel also bakes modifiers on unrelated roof/glass.
        # Keep the saved master editable and make its next export reproduce this one.
        edited=[o for o in selected if o.get('geometryRecipeVersion')==2 or
                any(m.name.startswith('SemanticStyle/') for m in o.modifiers)]
        suspended=[]
        try:
            if edited:
                for obj in selected:
                    if obj in edited:continue
                    for mod in obj.modifiers:
                        suspended.append((mod,mod.show_viewport,mod.show_render))
                        mod.show_viewport=mod.show_render=False
                bpy.context.view_layer.update()
            bpy.ops.export_scene.gltf(filepath=str(tmp/'gray.glb'),export_format='GLB',use_selection=True,export_extras=True,
                export_apply=bool(edited),export_animations=False,export_vertex_color='NONE',export_yup=True,export_normals=True,export_texcoords=True)
        finally:
            for mod,show_viewport,show_render in suspended:
                mod.show_viewport=show_viewport
                mod.show_render=show_render
        doc,tail=read_glb(tmp/'gray.glb');emitted=set()
        for mesh in doc.get('meshes',[]):
            for primitive in mesh['primitives']:
                mat=doc['materials'][primitive['material']]
                record=json.loads(mat.get('extras',{}).get('semanticRecord','{}'))
                if not record:raise ValueError('Export lost neutral material identity')
                k='gray-'+token(*(record[f] for f in ('instanceId','assetId','partId','surfaceId')))
                if k in emitted:raise ValueError('Duplicate runtime surface '+k)
                emitted.add(k)
                primitive['extras']={**primitive.get('extras',{}),**record}
                mat['extras']={k:v for k,v in record.items() if k not in ('sourceMaterial','evidence')}
        if set(records)!=emitted:raise ValueError('Exported surface count mismatch')
        doc.setdefault('extras',{})['semanticSchema']='architectural-surfaces/1'
        write_glb(tmp/'gray.glb',doc,tail)
        write_json(tmp/'surfaces.json',{'schema':'architectural-surfaces/1','revision':sheet.get('revision'),'surfaces':list(records.values())})
        triangles=sum(doc['accessors'][p['indices']]['count']//3 for mesh in doc['meshes'] for p in mesh['primitives'])
        write_json(tmp/'manifest.json',{'inputs':inputs,'objects':len(selected),'faces':total,
             'editableFaces':sum(len(o.data.polygons) for o in selected),'runtimeTriangles':triangles,
             'surfaces':len(records),'selectorFaceCounts':hits,'geometryStyle':style,
             'files':{name:digest(tmp/name) for name in ('gray.blend','gray.glb','surfaces.json')}})
        tmp.rename(out)
        print('Gray master verified',out,len(records),total)
    finally:
        if tmp.exists():shutil.rmtree(tmp)
if __name__=='__main__':main()
