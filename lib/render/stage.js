// Scène, lumière naturelle douce, profondeur de champ et étalonnage « Conseil de vie ».
// Tout est piloté par le temps (pas d'horloge interne) pour un rendu image par image déterministe.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { BokehPass } from "three/addons/postprocessing/BokehPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

export const WIDTH = 1080;
export const HEIGHT = 1920;

/** Ambiances de lumière prêtes à l'emploi (toutes douces, jamais de lumière dure). */
export const LIGHTS = {
  // extérieur, ciel légèrement voilé, fin de matinée
  exterieur: { sky: "#dfe8f0", ground: "#8c8a70", hemi: 1.15, sun: "#fff0d8", sunI: 2.8, sunPos: [6, 9, 5], bg: "#cfdbe4", fog: [20, 70], exposure: 1.0, ciel: ["#9db7cc", "#e4e6e2"] },
  // intérieur, lumière de fenêtre
  interieur: { sky: "#f3eee6", ground: "#d2c6b6", hemi: 1.3, sun: "#fff0dc", sunI: 1.7, sunPos: [-4, 6, 4], bg: "#d9d2c8", fog: null, exposure: 1.05 },
  // soirée / chambre, plus chaud et plus bas
  soir: { sky: "#e9dccb", ground: "#b3a291", hemi: 1.0, sun: "#ffd9b0", sunI: 1.3, sunPos: [-5, 4, 3], bg: "#b9aa98", fog: null, exposure: 1.0 },
};

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    saturation: { value: 0.84 },   // couleurs légèrement désaturées
    contrast: { value: 1.04 },
    warmth: { value: 0.025 },
    vignette: { value: 0.22 },
    grain: { value: 0.018 },
    seed: { value: 0.0 },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float saturation, contrast, warmth, vignette, grain, seed; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + seed) * 43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      c.rgb = mix(vec3(l), c.rgb, saturation);
      c.rgb = (c.rgb - 0.5) * contrast + 0.5;
      c.rgb += vec3(warmth, warmth * 0.4, -warmth);
      vec2 d = vUv - 0.5; d.x *= 0.5625;
      c.rgb *= 1.0 - vignette * smoothstep(0.25, 0.85, length(d) * 1.6);
      c.rgb += (hash(vUv * 1000.0) - 0.5) * grain;
      gl_FragColor = c;
    }`,
};

export function createStage({ light = "exterieur", dof = true } = {}) {
  const L = LIGHTS[light];
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(WIDTH, HEIGHT);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = L.exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;   // ombres douces (flou VSM)
  document.body.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(L.bg);
  if (L.fog) scene.fog = new THREE.Fog(L.bg, L.fog[0], L.fog[1]);
  if (L.ciel) {   // ciel en dégradé (haut bleu pâle → horizon blanc chaud)
    const sky = new THREE.Mesh(new THREE.SphereGeometry(90, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(L.ciel[0]) }, bottom: { value: new THREE.Color(L.ciel[1]) } },
      vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: "uniform vec3 top, bottom; varying vec3 vP; void main(){ float h = smoothstep(-0.02, 0.45, vP.y); gl_FragColor = vec4(mix(bottom, top, h), 1.0); }",
    }));
    scene.add(sky);
  }

  const hemi = new THREE.HemisphereLight(L.sky, L.ground, L.hemi);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(L.sun, L.sunI);
  sun.position.set(...L.sunPos);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 0.5, far: 40 });
  sun.shadow.radius = 10;
  sun.shadow.blurSamples = 20;
  sun.shadow.bias = -0.0004;
  scene.add(sun, sun.target);
  // lumière de remplissage sans ombre (rebond)
  const bounce = new THREE.DirectionalLight("#dfe6ee", 0.35);
  bounce.position.set(-L.sunPos[0], 2, -L.sunPos[2] * 0.3 + 4);
  scene.add(bounce);

  const camera = new THREE.PerspectiveCamera(32, WIDTH / HEIGHT, 0.05, 120);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bokeh = new BokehPass(scene, camera, { focus: 4, aperture: 0.0025, maxblur: 0.012 });
  bokeh.enabled = dof;
  composer.addPass(bokeh);
  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);
  composer.addPass(new OutputPass());

  return {
    THREE, renderer, scene, camera, composer, sun, hemi, bokeh, grade,
    /** Mise au point (distance en mètres depuis la caméra) et ouverture. */
    setFocus(distance, aperture = 0.0025) {
      bokeh.uniforms.focus.value = distance;
      bokeh.uniforms.aperture.value = aperture;
    },
    /** Centre la zone d'ombres du soleil sur un point (pour garder des ombres nettes là où l'on filme). */
    aimSun(x, z) {
      sun.target.position.set(x, 0, z);
      sun.position.set(x + L.sunPos[0], L.sunPos[1], z + L.sunPos[2]);
    },
    render(frameIndex = 0) {
      grade.uniforms.seed.value = (frameIndex % 97) * 1.37;
      composer.render();
    },
  };
}
