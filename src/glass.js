import * as THREE from 'three';

// All lenses are one instanced draw under the menu's print layer. The optical
// surface uses the existing HDR sky, never a copy of either eye's framebuffer.
const vertexShader = /* glsl */`
attribute vec4 rect;       // centre, half extents (canvas pixels)
attribute vec3 lens;       // corner radius, finish, current hover intensity
attribute vec3 tint;
varying vec2 vLocal;
varying vec2 vPixel;
varying vec2 vHalf;
varying vec3 vLens;
varying vec3 vTint;
varying vec3 vEye;
void main(){
  vHalf = rect.zw;
  vLocal = position.xy * (vHalf + 2.);
  vPixel = rect.xy + vLocal;
  vLens = lens;
  vTint = tint;
  vec4 world = modelMatrix * vec4(vPixel,0.,1.);
  vEye = cameraPosition - world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const fragmentShader = /* glsl */`
uniform samplerCube sky;
uniform mat3 orientation;
uniform vec2 focus;
uniform float motion;
varying vec2 vLocal;
varying vec2 vPixel;
varying vec2 vHalf;
varying vec3 vLens;
varying vec3 vTint;
varying vec3 vEye;
void main(){
  float radius = vLens.x;
  vec2 q = abs(vLocal) - vHalf + radius;
  float d = radius - length(max(q,0.)) - min(max(q.x,q.y),0.);
  float aa = max(fwidth(d),.9);
  float mask = smoothstep(-.55*aa,.55*aa,d);
  if(mask < .001) discard;
  // Analytic normal of a rounded rectangle. The rolled edge bends the
  // transmitted sky differently from the flatter centre of each lens.
  vec2 axis = q.x > q.y ? vec2(1.,0.) : vec2(0.,1.);
  vec2 outward = sign(vLocal) * normalize(max(q,0.) + axis*.001);
  float pane = 1.-step(.5,vLens.y);
  float pearl = step(1.5,vLens.y) * (1.-step(2.5,vLens.y));
  float muted = step(2.5,vLens.y);
  float hover = vLens.z;
  float roll = 1.-smoothstep(0.,min(24.,radius*.47),d);
  vec2 st = vLocal / vHalf;
  vec3 normal = normalize(orientation * vec3(outward * roll * .76 + st*.064,1.));
  vec3 eye = normalize(mix(orientation[2],normalize(vEye),motion));
  vec3 bend = refract(-eye,normal,.71);
  vec3 scene = textureCube(sky,bend).rgb;
  scene /= vec3(1.) + scene;
  // Thin, opposing glints on the lip follow the viewer. Keep the centre
  // dark enough for light type, even in front of the sun.
  vec2 light = normalize(vec2(-.59,.81) + vec2(dot(eye,orientation[0]),dot(eye,orientation[1]))*.58);
  float shine = dot(outward,light);
  float lip = 1.-smoothstep(.85,1.6+aa,d);
  float contour = .16 + .84*pow(abs(shine),3.);
  float glint = smoothstep(.83,1.,abs(shine)) * (.68+.32*abs(st.y));
  // Shallow prisms at the rounded lip separate cool and warm light.
  vec3 fringe = mix(vec3(.24,.62,1.),vec3(1.,.51,.34),smoothstep(-.8,.8,shine));
  float upper = smoothstep(-.88,1.,st.y-.32*st.x);
  float lensLight = pow(max(0.,1.-length(st-vec2(-.74,.94))*.56),2.);
  float nearPointer = max(0.,1.-length(vPixel-focus)/265.);
  nearPointer *= nearPointer * motion * hover;
  vec3 frost = vec3(.004,.012,.038) + upper*vec3(.009,.021,.048);
  frost += scene * vec3(.79,.81,1.)*mix(.066,.041,pane);
  frost += vTint * (.022 + .19*lensLight) * (1.-pane);
  frost += vec3(.018,.021,.033)*upper*(1.-pane);
  frost += vec3(.015,.031,.064)*hover + vec3(.055,.105,.15)*nearPointer;
  frost = mix(frost,frost*.46,muted);
  frost = mix(frost,vec3(.60,.84,.97)+vec3(.26,.13,.04)*upper+.18*hover,pearl);
  vec3 reflected = vec3(.72,.88,1.) * contour;
  float opacity = mix(.77,.96,pearl);
  opacity = mix(opacity,.905,pane);
  opacity = mix(.98,opacity,motion);
  vec3 color = frost + roll*(.007+reflected*.06);
  color += (.08+.08*glint)*roll*roll*fringe;
  color += vec3(.68,.87,1.)*lip*glint;
  color += vec3(.076,.13,.19)*lensLight*pane;
  color += (.45+.44*hover)*lip*reflected;
  color += vec3(.39,.73,1.)*hover*(lip+.29*roll);
  color += roll*scene*.095;
  color = mix(color,color*.75,muted);
  gl_FragColor = vec4(color, mask*min(1.,opacity+.15*lip+.12*hover));
  #include <colorspace_fragment>
}`;

// Instanced attributes are allocated once. Only a few scalar values change
// as controller or hand rays cross a button. Text stays in its own texture.
export class Glass {
  constructor(parent, sky) {
    const geometry = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(2,2));
    const buffer = (name, width) => {
      const attr = new THREE.InstancedBufferAttribute(new Float32Array(24*width),width);
      geometry.setAttribute(name,attr);
      return attr;
    };
    this.rect = buffer('rect',4);
    this.lens = buffer('lens',3).setUsage(THREE.DynamicDrawUsage);
    this.tint = buffer('tint',3);
    this.u = {
      sky: {value: sky},
      orientation: {value: new THREE.Matrix3()},
      focus: {value: new THREE.Vector2(-5000,0)},
      motion: {value: 1},
    };
    const material = new THREE.ShaderMaterial({
      vertexShader, fragmentShader, uniforms:this.u,
      transparent:true, depthWrite:false, depthTest:false, toneMapped:false,
    });
    this.mesh = new THREE.Mesh(geometry,material);
    this.mesh.renderOrder = parent.renderOrder-1;
    this.mesh.frustumCulled = false;
    this.mesh.raycast = () => {};
    // The parent is an unscaled, world-aligned ray target. Its orientation
    // also determines which part of the cubemap is visible in each lens.
    this.mesh.onBeforeRender = () => this.u.orientation.value.setFromMatrix4(parent.matrixWorld);
    parent.add(this.mesh);
  }

  layout(menu, frame) {
    const {width:w, height:h} = menu.canvas;
    const count = menu.regions.length+1;
    if (count > this.rect.count) throw new RangeError('Too many glass surfaces');
    this.mesh.scale.setScalar(menu.width/w);
    this.mesh.geometry.instanceCount = count;
    for (let i=0;i<count;i++) {
      const b = i ? menu.regions[i-1] : frame;
      const {x,y,w:bw,h:bh,r} = b;
      this.rect.setXYZW(i,x+(bw-w)/2,(h-bh)/2-y,bw/2,bh/2);
      this.lens.setXYZ(i,Math.min(r,bh/2,bw/2),i ? b.finish || 1 : 0,0);
      this.tint.setXYZ(i,...(b.tint || [.34,.65,.95]));
    }
    this.rect.needsUpdate = this.lens.needsUpdate = this.tint.needsUpdate = true;
    this.u.focus.value.set(-5000,0);
  }

  update(menu, dt, reduced) {
    this.u.motion.value = reduced ? 0 : 1;
    const hot = menu.hover;
    const blend = reduced ? 1 : 1-Math.exp(-dt*25);
    let dirty = false;
    for (let i=0;i<menu.regions.length;i++) {
      const target = hot===i ? 1 : 0;
      const value = this.lens.getZ(i+1);
      if (value===target) continue;
      const next = value + (target-value)*blend;
      this.lens.setZ(i+1,Math.abs(next-target)<.002 ? target : next);
      dirty = true;
    }
    if (dirty) this.lens.needsUpdate = true;
  }
}
