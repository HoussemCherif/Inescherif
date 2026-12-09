/**
 * Shaders GLSL des particules.
 *
 * Chaque particule est un sprite (gl.POINTS) dessiné comme une petite sphère :
 * le fragment shader reconstruit la normale de la sphère pour un ombrage réel,
 * ce qui évite d'instancier des dizaines de milliers de maillages.
 * Toute l'animation (assemblage, frémissement, réaction au curseur) se fait sur le GPU.
 * Les hyphes déforment la matière : chaque particule suit les 4 nœuds du réseau qui la portent.
 */
import { MAX_NODES } from './hyphae';


/**
 * Fond de page recalculé sur le GPU (noir presque uni, variables --paper-* du CSS).
 * Le canvas devient opaque : bords des sphères antialiasés sans halo, et brume
 * de profondeur qui se fond exactement dans le fond réellement visible derrière.
 */
const backgroundChunk = /* glsl */ `
uniform vec2 uResolution;
uniform vec3 uBgHi;
uniform vec3 uBgPaper;
uniform vec3 uBgDeep;

vec3 pageBackground(vec2 frag) {
  vec2 uv = vec2(frag.x / uResolution.x, 1.0 - frag.y / uResolution.y);
  // radial-gradient(120% 85% at 50% 40%, hi 0%, paper 46%, deep 100%)
  float t = length((uv - vec2(0.5, 0.4)) / vec2(1.2, 0.85));
  vec3 col = t < 0.46
    ? mix(uBgHi, uBgPaper, t / 0.46)
    : mix(uBgPaper, uBgDeep, clamp((t - 0.46) / 0.54, 0.0, 1.0));
  return col;
}
`;

export const particleVertex = /* glsl */ `
uniform float uTime;
uniform float uIntro;
uniform float uMotion;
uniform float uPointScale;
uniform float uSize;
uniform float uDof;
uniform float uFocus;
uniform float uHazeAmount;
uniform vec3 uRayOrigin;
uniform vec3 uRayDir;
uniform float uHover;
uniform vec3 uNodeDisp[${MAX_NODES}];

attribute vec3 aStart;
attribute vec3 aNormal;
attribute vec3 aColor;
attribute vec4 aParams;
attribute vec4 aBind;
attribute vec4 aWeight;

varying vec3 vColor;
varying float vLight;
varying float vSoft;
varying float vAlpha;
varying float vHaze;

const vec3 LIGHT = vec3(-0.48, 0.74, 0.47);

vec3 rotY(vec3 p, float a) {
  float c = cos(a);
  float s = sin(a);
  return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
}

void main() {
  float phase = aParams.x * 6.2831853;

  // Assemblage : chaque particule part de sa poussière initiale avec un léger retard.
  float t = clamp((uIntro - aParams.y * 1.5) / 2.1, 0.0, 1.0);
  float e = 1.0 - pow(1.0 - t, 3.0);

  // Hyphes tirées par l'utilisateur : la particule suit le déplacement pondéré de ses 4 nœuds.
  vec3 skin = uNodeDisp[int(aBind.x + 0.5)] * aWeight.x
            + uNodeDisp[int(aBind.y + 0.5)] * aWeight.y
            + uNodeDisp[int(aBind.z + 0.5)] * aWeight.z
            + uNodeDisp[int(aBind.w + 0.5)] * aWeight.w;

  // Matière vivante : frémissement des bords de lobes, respiration d'ensemble.
  vec3 target = position + skin;
  float flutter = aParams.w * uMotion * 0.6;
  float w1 = sin(uTime * 0.85 + phase + position.x * 1.7);
  float w2 = sin(uTime * 0.53 + phase * 1.7 + position.y * 2.3);
  target += aNormal * (w1 * flutter);
  target += vec3(w2, sin(uTime * 0.61 + phase * 2.3), cos(uTime * 0.47 + phase * 1.3)) * flutter * 0.35;
  target *= 1.0 + 0.007 * sin(uTime * 0.42) * uMotion;

  // Grains qui s'échappent : environ 1 particule sur 70 se détache de la surface, dérive vers
  // l'extérieur en rapetissant, puis reprend sa place quand elle est devenue invisible.
  // Un cycle par boucle de 6 s (décalé pour chaque grain) : le mouvement reste sans raccord.
  float shedPick = step(0.986, fract(aParams.x * 97.13));
  float shedCycle = fract(uTime / 6.0 + aParams.x * 13.7);
  float shedOut = shedPick * uMotion * e * smoothstep(0.05, 1.0, shedCycle);
  vec3 shedDir = normalize(aNormal + vec3(0.35, 0.15, 0.0));
  target += shedDir * shedOut * (0.35 + aParams.w * 6.0) * 0.8;
  float shedFade = 1.0 - shedPick * uMotion * smoothstep(0.55, 0.98, shedCycle);

  // Présence du curseur : la matière se soulève doucement vers l'observateur
  // et s'entrouvre à peine autour du rayon, comme un thalle effleuré.
  vec3 toP = target - uRayOrigin;
  vec3 away = toP - uRayDir * dot(toP, uRayDir);
  float d2 = dot(away, away);
  float infl = exp(-d2 / 0.06) * uHover;
  target += away * inversesqrt(d2 + 1e-4) * infl * 0.028 - uRayDir * infl * 0.06 + aNormal * infl * 0.02;

  vec3 start = rotY(aStart, (1.0 - e) * 1.8);
  vec3 p = mix(start, target, e);

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float depth = -mv.z;

  // Éclairage à grande échelle d'après l'orientation de la surface du lobe.
  vec3 n = normalize(normalMatrix * aNormal);
  vec3 L = normalize(LIGHT);
  // Contraste marqué entre faces éclairées et faces à l'ombre : le relief de chaque lobe se lit.
  float wrap = dot(n, L) * 0.5 + 0.5;
  vLight = 0.5 + 0.7 * wrap * wrap + pow(1.0 - abs(n.z), 3.0) * 0.08;

  float pulse = 1.0 + 0.06 * sin(uTime * 1.1 + phase * 3.0) * uMotion;
  vColor = aColor * pulse * (1.0 + infl * 0.12);

  float blur = clamp(abs(depth - uFocus) * 0.25 - 0.12, 0.0, 1.0) * uDof;
  vSoft = blur;
  float appear = smoothstep(0.0, 0.5, t);
  // Les grains détachés ne partent qu'une fois la forme assemblée.
  shedFade = mix(1.0, shedFade, e);
  vAlpha = appear * step(0.02, shedFade);
  vHaze = clamp((depth - uFocus) * uHazeAmount + 0.03, 0.0, 0.35);

  float size = uSize * aParams.z * (1.0 + blur * 0.6) * mix(0.3, 1.0, appear) * mix(0.35, 1.0, shedFade);
  gl_PointSize = max(size * uPointScale / depth, 1.0);
  gl_Position = projectionMatrix * mv;
}
`;

export const particleFragment = /* glsl */ `
uniform float uHardEdge;
${backgroundChunk}

varying vec3 vColor;
varying float vLight;
varying float vSoft;
varying float vAlpha;
varying float vHaze;

const vec3 LIGHT = vec3(-0.48, 0.74, 0.47);

void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(c, c);
  if (r2 > 1.0) discard;

  // Sphère reconstruite : petite brillance qui fait lire chaque particule comme une perle.
  vec3 N = vec3(c.x, -c.y, sqrt(1.0 - r2));
  vec3 L = normalize(LIGHT);
  // Modelé discret : c'est l'éclairage d'ensemble des lobes, pas chaque perle, qui dessine la forme.
  float sph = 0.88 + 0.16 * max(dot(N, L), 0.0);
  float spec = pow(max(dot(N, normalize(L + vec3(0.0, 0.0, 1.0))), 0.0), 28.0) * 0.06;

  vec3 col = vColor * vLight * sph + spec;
  col = mix(col, pageBackground(gl_FragCoord.xy), vHaze);

  float fw = fwidth(r2);
  float alpha = (1.0 - smoothstep(1.0 - fw * 1.5 - vSoft * 0.7, 1.0, r2)) * vAlpha;
  // Sans MSAA (appareils modestes) : bord net plutôt que couverture partielle.
  if (uHardEdge > 0.5) {
    if (alpha < 0.5) discard;
    alpha = 1.0;
  }
  gl_FragColor = vec4(col, alpha);
}
`;

export const shadowVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const shadowFragment = /* glsl */ `
uniform float uOpacity;
uniform vec3 uColor;
varying vec2 vUv;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float d = length(p);
  float a = pow(1.0 - smoothstep(0.0, 1.0, d), 2.2);
  gl_FragColor = vec4(uColor, a * uOpacity);
}
`;

export const backgroundVertex = /* glsl */ `
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const backgroundFragment = /* glsl */ `
${backgroundChunk}
float hash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}
void main() {
  vec3 col = pageBackground(gl_FragCoord.xy);
  // Tramage léger : évite les paliers visibles dans un dégradé aussi doux.
  col += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}
`;

/**
 * Hyphes : filaments pâles, en chapelets de petites cellules (comme les cloisons d'une hyphe),
 * parcourus d'une lente pulsation. Deux passes : l'une masquée par la matière, l'autre en
 * transparence (« rayons X ») pour deviner le réseau à l'intérieur.
 */
const hyphaVertexChunk = /* glsl */ `
uniform float uTime;
uniform float uPointScale;
uniform float uSize;
uniform float uAlpha;
uniform float uHoverEdge;
uniform float uGrabEdge;
uniform float uXray;

attribute float aEdge;
attribute float aAlong;

varying float vGlow;
varying float vAlpha;

void hypha(vec4 mv) {
  float hot = max(1.0 - step(0.5, abs(aEdge - uHoverEdge)), 1.0 - step(0.5, abs(aEdge - uGrabEdge)));
  float flow = pow(0.5 + 0.5 * sin(aAlong * 22.0 - uTime * 2.4), 4.0);
  vGlow = 0.5 + 0.5 * flow + hot * 0.9;
  vAlpha = uAlpha * (1.0 + hot * uXray * 2.6);
  gl_PointSize = max(uSize * (1.0 + hot * 0.7) * uPointScale / -mv.z, 1.0);
}
`;

export const hyphaVertex = /* glsl */ `
${hyphaVertexChunk}
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  hypha(mv);
  gl_Position = projectionMatrix * mv;
}
`;

export const hyphaPointFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying float vGlow;
varying float vAlpha;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(c, c);
  if (r2 > 1.0) discard;
  float a = 1.0 - smoothstep(0.35, 1.0, r2);
  gl_FragColor = vec4(uColor * vGlow, a * vAlpha * uOpacity);
}
`;

export const hyphaLineFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying float vGlow;
varying float vAlpha;
void main() {
  gl_FragColor = vec4(uColor * vGlow, vAlpha * uOpacity);
}
`;
