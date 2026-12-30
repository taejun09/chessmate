import * as THREE from 'three';

const VERT = 'varying vec2 uv0; void main(){ uv0=uv; gl_Position=vec4(position.xy,0.,1.); }';
const DEPTH = `uniform sampler2D tDepth; uniform vec2 clip;
float eye(vec2 p){ float d=texture2D(tDepth,p).x; return clip.x*clip.y/(clip.y-d*(clip.y-clip.x)); }`;
const HASH = 'float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }';

export const NEUTRAL = { exposure: 1, tint: [1, 1, 1], shadow: [0, 0, 0], light: [0, 0, 0], contrast: 1, saturation: 1, vignette: 0.3, grain: 0.018, fringe: 0.4, bloom: 0.1, streak: 0, shafts: 0, ao: 0.8, focus: 0, blur: 0 };
export const LOOKS = {
  board: { exposure: 1.08, tint: [1.05, 1, 0.94], shadow: [-0.012, 0.006, 0.03], light: [0.035, 0.012, -0.03], contrast: 1.1, saturation: 1.06, vignette: 0.42, grain: 0.013, fringe: 0.25, bloom: 0.1, shafts: 0.25, ao: 0.75 },
  ops: { exposure: 1.3, tint: [0.97, 1, 1.05], shadow: [-0.02, 0.008, 0.034], light: [0.045, 0.018, -0.035], contrast: 1.17, saturation: 1.0, vignette: 0.6, grain: 0.025, fringe: 0.7, bloom: 0.15, streak: 0.3, ao: 1.1 },
  face: { exposure: 1.1, tint: [1.02, 1, 0.98], shadow: [-0.022, 0.006, 0.036], light: [0.05, 0.02, -0.03], contrast: 1.17, saturation: 1.02, vignette: 0.66, grain: 0.025, fringe: 0.6, bloom: 0.13, streak: 0.22, ao: 1 },
  jet: { exposure: 1.02, tint: [1.08, 0.99, 0.88], shadow: [-0.012, 0.012, 0.036], light: [0.07, 0.022, -0.06], contrast: 1.2, saturation: 1.1, vignette: 0.5, grain: 0.022, fringe: 0.8, bloom: 0.15, streak: 0.5, shafts: 0.6, ao: 0.7 },
  blast: { exposure: 0.84, tint: [1.09, 0.98, 0.87], shadow: [-0.01, 0.012, 0.04], light: [0.08, 0.018, -0.07], contrast: 1.24, saturation: 1.1, vignette: 0.6, grain: 0.030, fringe: 0.7, bloom: 0.17, streak: 0.55, shafts: 0.45, ao: 0.9 },
};
const TIERS = [{ scale: 0.6, samples: 0, ao: 0, dof: 0 }, { scale: 0.75, samples: 2, ao: 0, dof: 12 }, { scale: 0.88, samples: 4, ao: 8, dof: 20 }, { scale: 1, samples: 4, ao: 12, dof: 32 }];

export function createFilm(renderer) {
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), stage = new THREE.Scene().add(quad), lens = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quad.frustumCulled = false;
  const pass = (fragmentShader, uniforms, extra) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: `varying vec2 uv0; ${fragmentShader}`, uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])), depthTest: false, depthWrite: false, toneMapped: false, ...extra });
  const v2 = () => new THREE.Vector2(), v3 = () => new THREE.Vector3();
  const target = (type = THREE.HalfFloatType) => new THREE.WebGLRenderTarget(4, 4, { type, depthBuffer: false });

  let tier = 3, W = 4, H = 4, shot;
  const LEVELS = 6, mips = Array.from({ length: LEVELS }, () => target()), soft = target(), shade = target(THREE.UnsignedByteType), shade2 = target(THREE.UnsignedByteType), rays = target(), line = target(), plate = target(), near = target();

  const down = pass(`uniform sampler2D t; uniform vec2 px; uniform float first;
    vec3 s(vec2 o){ vec3 c=min(texture2D(t,uv0+o*px).rgb,vec3(24.)); return first>.5?c/(1.+max(c.r,max(c.g,c.b))*.25):c; }
    void main(){ vec3 c=s(vec2(0))*.25+(s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*.125+(s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,-2))+s(vec2(0,2)))*.0625;
      if(first>.5){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.55,1.7,l); } gl_FragColor=vec4(c,1.); }`, { t: null, px: v2(), first: 0 });
  const up = pass(`uniform sampler2D t; uniform vec2 px;
    void main(){ vec3 c=texture2D(t,uv0).rgb*.25; for(int i=0;i<4;i++){ vec2 o=vec2(i<2?-1.:1.,mod(float(i),2.)*2.-1.); c+=texture2D(t,uv0+o*px).rgb*.0625+texture2D(t,uv0+vec2(o.x*step(1.5,abs(float(i)-1.5)+1.),0.)*px).rgb*.0625+texture2D(t,uv0+vec2(0.,o.y)*px).rgb*.0625; } gl_FragColor=vec4(c,1.); }`,
  { t: null, px: v2() }, { blending: THREE.AdditiveBlending, transparent: true });
  const ao = pass(`${DEPTH} ${HASH} uniform mat4 inv; uniform vec2 px; uniform float reach;
    vec3 at(vec2 p){ float z=eye(p); vec4 a=inv*vec4(p*2.-1.,0.,1.); a.xyz/=a.w; return a.xyz*(z/-a.z); }
    void main(){ vec3 p=at(uv0); if(-p.z>90.){ gl_FragColor=vec4(1.); return; }
      vec3 r=at(uv0+vec2(px.x,0.))-p, l=p-at(uv0-vec2(px.x,0.)), t=at(uv0+vec2(0.,px.y))-p, b=p-at(uv0-vec2(0.,px.y));
      vec3 n=normalize(cross(abs(r.z)<abs(l.z)?r:l, abs(t.z)<abs(b.z)?t:b));
      float a=hash(gl_FragCoord.xy)*6.283, sum=0., R=reach*-p.z*.05+reach*.35;
      vec4 e=inverse(inv)*vec4(p+vec3(R,0.,0.),1.); float rad=min(abs(e.x/e.w*.5+.5-uv0.x),.12);
      for(int i=0;i<AO;i++){ float k=(float(i)+.5)/float(AO); a+=2.39996; vec2 o=vec2(cos(a),sin(a))*rad*k; o.y*=px.y/px.x; vec3 d=at(uv0+o)-p; float q=dot(d,d); sum+=max(0.,dot(n,d)/sqrt(q+1e-6)-.12)*smoothstep(R*R*2.2,0.,q); }
      gl_FragColor=vec4(vec3(clamp(1.-sum*2.1/float(AO),0.,1.)),1.); }`, { tDepth: null, clip: v2(), inv: new THREE.Matrix4(), px: v2(), reach: 0.5 }, { defines: { AO: 12 } });
  const aoBlur = pass(`${DEPTH} uniform sampler2D t; uniform vec2 px;
    void main(){ float z=eye(uv0), s=0., w=0.; for(int y=-2;y<=1;y++) for(int x=-2;x<=1;x++){ vec2 q=uv0+(vec2(x,y)+.5)*px; float k=smoothstep(.06,0.,abs(eye(q)-z)/z)+.001; s+=texture2D(t,q).r*k; w+=k; } gl_FragColor=vec4(vec3(s/w),1.); }`, { tDepth: null, clip: v2(), t: null, px: v2() });
  near.texture.minFilter = near.texture.magFilter = THREE.NearestFilter;
  const lensIn = pass(`${DEPTH} uniform sampler2D t; uniform float focus, blur;
    void main(){ float z=eye(uv0); gl_FragColor=vec4(min(texture2D(t,uv0).rgb,vec3(3.5)),clamp((z-focus)/z*blur,-1.,1.)); }`, { tDepth: null, clip: v2(), t: null, focus: 1, blur: 0 });
  const dof = pass(`uniform sampler2D t; uniform float aspect;
    void main(){ vec4 here=texture2D(t,uv0); float c=here.a, big=abs(c); vec3 s=here.rgb; float w=1., near=max(-c,0.), turn=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2832;
      for(int i=0;i<TAPS;i++){ float k=sqrt((float(i)+.5)/float(TAPS)), a=float(i)*2.39996+turn; vec4 there=texture2D(t,uv0+vec2(cos(a),sin(a)*aspect)*k*.017); float q=there.a, m=smoothstep(k-.25,k+.05,q>c+.04?min(abs(q),max(big,0.)):abs(q)); vec3 b=there.rgb; m/=1.+max(0.,dot(b,vec3(.2126,.7152,.0722))-1.)*1.6; s+=b*m; w+=m; near=max(near,max(-q,0.)*m); }
      gl_FragColor=vec4(s/w,max(big,near)); }`, { t: null, aspect: 1 }, { defines: { TAPS: 32 } });
  const shaft = pass(`${DEPTH} ${HASH} uniform sampler2D t; uniform vec2 sun;
    void main(){ vec2 d=(sun-uv0)/26.*.8; vec2 p=uv0+d*hash(gl_FragCoord.xy); vec3 s=vec3(0.); float w=1.;
      for(int i=0;i<26;i++){ if(p.x>0.&&p.x<1.&&p.y>0.&&p.y<1.&&texture2D(tDepth,p).x>.9995) s+=min(texture2D(t,p).rgb,vec3(3.))*w; w*=.94; p+=d; } gl_FragColor=vec4(s/26.,1.); }`, { tDepth: null, clip: v2(), t: null, sun: v2() });
  const streak = pass(`uniform sampler2D t; uniform float px; void main(){ vec3 s=vec3(0.); for(int i=-14;i<=14;i++){ float k=float(i)/14.; s+=max(texture2D(t,uv0+vec2(float(i)*px*2.6,0.)).rgb-.35,0.)*exp(-k*k*3.); } gl_FragColor=vec4(s/11.,1.); }`, { t: null, px: 0 });

  const grade = pass(`${HASH}
    uniform sampler2D t,tSoft,tBloom,tShade,tRays,tLine; uniform vec3 tint,shadow,light,sunColor; uniform vec2 size;
    uniform float exposure,contrast,saturation,vignette,grain,fringe,bloom,streak,shafts,ao,useSoft,seed;
    vec3 film(vec3 c){ c=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*c; c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081); return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.,1.); }
    vec3 look(vec2 p){ vec3 c=max(texture2D(t,p).rgb,0.); if(useSoft>.5){ vec4 s=texture2D(tSoft,p); c=mix(c,s.rgb,smoothstep(.06,.3,s.a)); } return c; }
    void main(){ vec2 c0=uv0-.5; float r2=dot(c0,c0); vec2 o=c0*r2*fringe*.011;
      vec3 c=look(uv0); if(fringe>0.){ c.r=look(uv0+o).r; c.b=look(uv0-o).b; }
      c*=mix(1.,texture2D(tShade,uv0).r,clamp(ao,0.,1.));
      vec3 b=texture2D(tBloom,uv0).rgb; c=c+b*bloom*vec3(1.08,.98,.92)+texture2D(tLine,uv0).rgb*streak*vec3(.42,.68,1.)+texture2D(tRays,uv0).rgb*sunColor*shafts;
      c*=exposure*tint/.6; c*=1.-vignette*smoothstep(.08,.62,r2*mix(1.,1.5,abs(c0.x)));
      c=film(c); float l=dot(c,vec3(.2126,.7152,.0722));
      c+=shadow*(1.-smoothstep(0.,.55,l))+light*smoothstep(.3,.95,l)*(1.-l*.45);
      c=mix(vec3(l),c,saturation); c=clamp(c,0.,1.);
      vec3 g=mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c));
      vec3 e=g*g*(3.-2.*g); g=mix(g,e,clamp((contrast-1.)*1.6,0.,1.));
      float n=hash(gl_FragCoord.xy+seed*vec2(61.7,113.3))+hash(gl_FragCoord.yx*1.7+seed*vec2(17.1,43.9))-1.;
      g+=n*grain*(1.-.6*abs(l*2.-1.)); gl_FragColor=vec4(g,1.); }`,
  { t: null, tSoft: null, tBloom: null, tShade: null, tRays: null, tLine: null, tint: v3(), shadow: v3(), light: v3(), sunColor: v3().set(1, 0.72, 0.45), size: v2(), exposure: 1, contrast: 1, saturation: 1, vignette: 0, grain: 0, fringe: 0, bloom: 0, streak: 0, shafts: 0, ao: 0, useSoft: 0, seed: 0 });

  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1), none = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  white.needsUpdate = none.needsUpdate = true;
  function run(m, to, set, keep) {
    for (const k in set) { const u = m.uniforms[k]; if (u.value?.isVector2 && Array.isArray(set[k])) u.value.set(...set[k]); else if (u.value?.isVector3 && Array.isArray(set[k])) u.value.set(...set[k]); else u.value = set[k]; }
    quad.material = m; renderer.setRenderTarget(to); renderer.autoClear = !keep; renderer.render(stage, lens); renderer.autoClear = true;
  }

  function build() {
    const q = TIERS[tier], w = Math.max(2, Math.round(W * q.scale)), h = Math.max(2, Math.round(H * q.scale));
    if (shot && shot.samples !== q.samples) { shot.depthTexture.dispose(); shot.dispose(); shot = null; }
    shot ??= new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: q.samples, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) });
    shot.setSize(w, h);
    const half = [Math.ceil(w / 2), Math.ceil(h / 2)];
    soft.setSize(...half); near.setSize(...half); plate.setSize(...half); shade.setSize(...half); shade2.setSize(...half); rays.setSize(Math.ceil(w / 4), Math.ceil(h / 4)); line.setSize(Math.ceil(w / 4), Math.ceil(h / 8));
    mips.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
    for (const [m, k, v] of [[ao, 'AO', q.ao], [dof, 'TAPS', q.dof]]) if (v && m.defines[k] !== v) { m.defines[k] = v; m.needsUpdate = true; }
  }

  const sunAt = v3(), dir = v3();
  return {
    LOOKS,
    get tier() { return tier; },
    set tier(v) { const n = Math.min(TIERS.length - 1, Math.max(0, v)); if (n !== tier) { tier = n; build(); } },
    setSize(w, h) { if (w !== W || h !== H) { W = w; H = h; build(); } },
    async compile(scene, camera) { renderer.setRenderTarget(shot); const p = renderer.compileAsync(scene, camera); renderer.setRenderTarget(null); await p; },
    plate: plate.texture,
    async warm(scene, camera, backdrop) {
      const passes = new THREE.Scene(), last = new THREE.Scene().add(new THREE.Mesh(quad.geometry, grade)), jobs = [];
      for (const m of [down, up, ao, aoBlur, lensIn, dof, shaft]) passes.add(new THREE.Mesh(quad.geometry, m));
      for (const [to, what, eye] of [[plate, backdrop, camera], [shot, scene, camera], [mips[0], passes, lens], [null, last, lens]]) {
        renderer.setRenderTarget(to); jobs.push(renderer.compileAsync(what, eye));
      }
      renderer.setRenderTarget(null);
      await Promise.all(jobs);
    },
    render(scene, camera, look = NEUTRAL, sun, backdrop) {
      const l = { ...NEUTRAL, ...look }, q = TIERS[tier], { width: w, height: h } = shot, clip = [camera.near, camera.far], tDepth = shot.depthTexture;
      const shadows = renderer.shadowMap.autoUpdate;
      if (backdrop) { renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(plate); renderer.render(backdrop, camera); renderer.shadowMap.autoUpdate = shadows; }
      renderer.setRenderTarget(shot); renderer.render(scene, camera);
      renderer.shadowMap.autoUpdate = false;
      let tShade = white, useSoft = 0, amount = 0;
      if (q.ao && l.ao) {
        run(ao, shade, { tDepth, clip, inv: camera.projectionMatrixInverse, px: [2 / w, 2 / h] });
        run(aoBlur, shade2, { tDepth, clip, t: shade.texture, px: [2 / w, 2 / h] }); tShade = shade2.texture;
      }
      if (q.dof && l.blur && l.focus) { run(lensIn, near, { tDepth, clip, t: shot.texture, focus: l.focus, blur: l.blur }); run(dof, soft, { t: near.texture, aspect: w / h }); useSoft = 1; }
      mips.forEach((m, i) => { const from = i ? mips[i - 1] : shot; run(down, m, { t: from.texture, px: [1 / from.width, 1 / from.height], first: i ? 0 : 1 }); });
      if (l.streak) run(streak, line, { t: mips[2].texture, px: 1 / mips[2].width });
      for (let i = LEVELS - 1; i > 0; i--) run(up, mips[i - 1], { t: mips[i].texture, px: [1 / mips[i].width, 1 / mips[i].height] }, true);
      if (l.shafts && sun) {
        camera.getWorldDirection(dir); const facing = dir.dot(sun);
        if (facing > 0.05) { sunAt.copy(camera.position).addScaledVector(sun, 100).project(camera); amount = l.shafts * Math.min(1, (facing - 0.05) * 2.5); run(shaft, rays, { tDepth, clip, t: mips[0].texture, sun: [sunAt.x * 0.5 + 0.5, sunAt.y * 0.5 + 0.5] }); }
      }
      run(grade, null, { t: shot.texture, tSoft: soft.texture, tBloom: mips[0].texture, tShade, tRays: amount ? rays.texture : none, tLine: l.streak ? line.texture : none, tint: l.tint, shadow: l.shadow, light: l.light, exposure: l.exposure, contrast: l.contrast, saturation: l.saturation, vignette: l.vignette, grain: l.grain, fringe: q.dof ? l.fringe : 0, bloom: l.bloom, streak: l.streak, shafts: amount, ao: l.ao, useSoft, seed: Math.floor(performance.now() / 42) % 97 });
      renderer.shadowMap.autoUpdate = shadows;
    },
  };
}
