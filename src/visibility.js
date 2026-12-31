import * as THREE from 'three';

// These batches are built in world space. Keep the draw count fixed and
// compact the visible parts only when a cell enters or leaves either eye.
// The remaining indices/instances are still available to the shadow pass.
export class ViewBatches {
  constructor(scene) {
    this.batches = new Map();
    this.frusta = [new THREE.Frustum(),new THREE.Frustum()];
    this.matrix = new THREE.Matrix4();
    // Three supplies the actual XR sub-cameras here after updating the rig.
    scene.onBeforeRender = (renderer,scene,camera) => this.prepare(camera);
  }

  prepare(camera) {
    const views = camera.isArrayCamera ? camera.cameras : null;
    const count = views ? views.length : 1;
    for (let i=0;i<count;i++) {
      const eye = views ? views[i] : camera;
      const frustum = this.frusta[i] ??= new THREE.Frustum();
      frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(eye.projectionMatrix,eye.matrixWorldInverse));
    }
    for (const batch of this.batches.values()) {
      let changed = false;
      for (const cell of batch.cells) {
        let visible = count===0;
        for (let i=0;i<count && !visible;i++) visible = this.frusta[i].intersectsBox(cell.box);
        if (cell.visible!==visible) changed = true;
        cell.visible = visible;
      }
      if (!changed) continue;
      let first=0, last=batch.length;
      for (const cell of batch.cells) {
        if (!cell.visible) last-=cell.length;
        batch.copy(cell,cell.visible ? first : last);
        if (cell.visible) first+=cell.length;
      }
      batch.commit(first);
    }
  }

  // Static merged meshes can span both sides of the arena. Index triangles
  // by center but test their full extents, including any overhanging edges.
  surface(mesh, size) {
    const geo=mesh.geometry, pos=geo.attributes.position;
    const index=geo.index?.array;
    const tiles=new Map(), p=new THREE.Vector3();
    const length=index ? index.length : pos.count;
    for (let i=0;i<length;i+=3) {
      const a=index ? index[i] : i, b=index ? index[i+1] : i+1, c=index ? index[i+2] : i+2;
      const x=Math.floor((pos.getX(a)+pos.getX(b)+pos.getX(c))/(3*size));
      const z=Math.floor((pos.getZ(a)+pos.getZ(b)+pos.getZ(c))/(3*size));
      const key=x+','+z;
      let tile=tiles.get(key);
      if (!tile) {
        tile={box:new THREE.Box3(),indices:[]};
        tiles.set(key,tile);
      }
      tile.indices.push(a,b,c);
      tile.box.expandByPoint(p.fromBufferAttribute(pos,a));
      tile.box.expandByPoint(p.fromBufferAttribute(pos,b));
      tile.box.expandByPoint(p.fromBufferAttribute(pos,c));
    }
    const Type=pos.count>65535 ? Uint32Array : Uint16Array;
    const cells=Array.from(tiles.values(), t=>({
      box:t.box.expandByScalar(.20), indices:new Type(t.indices), length:t.indices.length,
    }));
    const buffer=new THREE.BufferAttribute(new Type(length),1).setUsage(THREE.DynamicDrawUsage);
    // Keep a valid full mesh even before the first camera update.
    if (index) buffer.array.set(index);
    else for (let i=0;i<length;i++) buffer.array[i]=i;
    geo.setIndex(buffer);
    let visible=length;
    mesh.onBeforeShadow=()=>geo.setDrawRange(0,length);
    mesh.onAfterShadow=()=>geo.setDrawRange(0,visible);
    this.batches.set(mesh,{
      cells,length,
      copy:(cell,offset)=>buffer.array.set(cell.indices,offset),
      commit:n=>{
        visible=n;
        geo.setDrawRange(0,n);
        buffer.needsUpdate=true;
      },
    });
    return mesh;
  }

  // Group adjacent matrices (e.g. all the leaves of a tree). Always copy
  // attributes from the initial order so colours stay paired with positions.
  instances(mesh, chunk=1, margin=.2, extra=[]) {
    const length=mesh.count;
    const buffers=[mesh.instanceMatrix,mesh.instanceColor,...extra].filter(Boolean);
    const cells=[], transform=new THREE.Matrix4(), bounds=new THREE.Box3();
    mesh.geometry.computeBoundingBox();
    mesh.computeBoundingSphere();
    mesh.boundingSphere.radius+=margin;
    for (const buffer of buffers) buffer.setUsage(THREE.DynamicDrawUsage);
    for(let i=0;i<length;i+=chunk) {
      const end=Math.min(length,i+chunk);
      const box=new THREE.Box3();
      for(let j=i;j<end;j++) {
        mesh.getMatrixAt(j,transform);
        box.union(bounds.copy(mesh.geometry.boundingBox).applyMatrix4(transform));
      }
      const data=buffers.map(b=>b.array.slice(i*b.itemSize,end*b.itemSize));
      cells.push({box:box.expandByScalar(margin),length:end-i,data});
    }
    let visible=length;
    mesh.onBeforeShadow=()=>{mesh.count=length;};
    mesh.onAfterShadow=()=>{mesh.count=visible;};
    this.batches.set(mesh,{
      cells,length,
      copy:(cell,offset)=>{
        for(let i=0;i<buffers.length;i++) buffers[i].array.set(cell.data[i],offset*buffers[i].itemSize);
      },
      commit:n=>{
        mesh.count=visible=n;
        for(const buffer of buffers) buffer.needsUpdate=true;
      },
    });
    return mesh;
  }
}
