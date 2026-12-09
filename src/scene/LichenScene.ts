import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  LineSegments,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  Points,
  Ray,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { generateLichen, type LichenData } from './generate';
import { HyphaeSim } from './hyphae';
import { AdaptiveQuality, getTier, guessTier, refineTier, type Tier, type TierName } from './quality';
import {
  backgroundFragment,
  backgroundVertex,
  hyphaLineFragment,
  hyphaPointFragment,
  hyphaVertex,
  particleFragment,
  particleVertex,
  shadowFragment,
  shadowVertex,
} from './shaders';

export interface LichenSceneOptions {
  /** Conteneur dans lequel le canvas est inséré (il en prend toute la taille). */
  container: HTMLElement;
  reducedMotion: boolean;
  /** Couleurs du dégradé de fond (mêmes valeurs que le CSS), redessiné dans le canvas. */
  palette: { hi: string; paper: string; deep: string };
  /** Appelé si le contexte WebGL est perdu : la page bascule sur le repli. */
  onContextLost?: () => void;
  /** Force un niveau de rendu (tests, démonstration). */
  forceTier?: TierName;
  /** Démarre l'horloge à cet instant, en secondes (captures reproductibles). */
  startAt?: number;
  /** Hauteur réservée à la navigation en haut de l'écran, en pixels CSS : la sculpture n'y passe jamais. */
  topInset?: () => number;
}

const FOV = 28;
/**
 * Mouvement calqué sur la référence : une boucle de 6 s pendant laquelle la sculpture fait
 * un tour complet en basculant légèrement, flotte, et laisse s'échapper quelques grains.
 * Toutes les oscillations ont pour période LOOP_SECONDS (ou une fraction) : la boucle est sans raccord.
 */
const LOOP_SECONDS = 6;
const LOOP_SPEED = (Math.PI * 2) / LOOP_SECONDS; // rad/s
const INTRO_DURATION = 3.8; // s, avant que la forme soit entièrement assemblée
const BASE_POINT_SIZE = 0.029; // diamètre d'une particule, en unités monde, à densité maximale
const REFERENCE_COUNT = 60000;
const MOTIF_SCALE = 1.75; // taille de la sculpture à l'écran (1 = cadrage d'origine)
const BEAD_SPACING = 0.028; // écart entre deux cellules d'une hyphe (unités de la sculpture)
const HYPHA_SIZE = 0.012; // diamètre d'une cellule d'hyphe, en unités monde
const PICK_MOUSE = 14; // distance de saisie d'une hyphe, en pixels CSS
const PICK_TOUCH = 26;
const TOUCH_HOLD_MS = 240; // sur écran tactile : appui maintenu avant de saisir (un glissement rapide fait défiler la page)
const TOUCH_SLOP = 10; // px : au-delà, le doigt fait défiler la page
const MAX_PULL = 0.75; // distance maximale entre le point saisi et sa position d'origine

/**
 * Couleur CSS « #rrggbb » → valeurs sRGB brutes. Les shaders écrivent directement en sRGB :
 * on évite la conversion linéaire automatique de THREE.Color, qui assombrirait le fond.
 */
const srgb = (hex: string) => {
  const n = parseInt(hex.replace('#', ''), 16);
  return new Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

const damp = (current: number, target: number, lambda: number, dt: number) =>
  current + (target - current) * (1 - Math.exp(-lambda * dt));

export class LichenScene {
  readonly canvas: HTMLCanvasElement;
  readonly tier: Tier;

  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(FOV, 1, 0.1, 60);
  private root = new Group();
  private points: Points;
  private geometry: BufferGeometry;
  private material: ShaderMaterial;
  private shadow: Mesh<PlaneGeometry, ShaderMaterial> | null = null;
  private background: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly bufferSize = new Vector2(1, 1);
  private data: LichenData;
  private quality: AdaptiveQuality;
  private resizeObserver: ResizeObserver;

  private reducedMotion: boolean;
  private raf = 0;
  private running = false;
  private lastNow = 0;
  private time = 0;
  private intro = 0;
  private motion = 1;
  private disposed = false;

  private lookY = 0;

  // Hyphes : simulation, chapelets de cellules et filaments (chacun en deux passes : visible et « rayons X »).
  private hyphae: HyphaeSim;
  private beadGeometry: BufferGeometry;
  private lineGeometry: BufferGeometry;
  private beadEdge: Uint16Array;
  private beadU: Float32Array;
  private hyphaMaterials: ShaderMaterial[] = [];
  private hyphaAlpha = { value: 0 };
  private hoverEdge = { value: -1 };
  private grabEdge = { value: -1 };
  private hyphaDirty = true;
  /** Rotation propre de la sculpture : ralentit au survol d'une hyphe, s'arrête pendant qu'on la tire. */
  private spin = 0;
  private spinRate = 1;
  private drag: { pointerId: number; world: Vector3; anchor: Vector3 } | null = null;
  private pendingTouch: { x: number; y: number; timer: number } | null = null;
  private screenX = new Float32Array(0);
  private screenY = new Float32Array(0);
  private readonly plane = new Plane();
  private readonly ray = new Ray();
  private readonly tmpVec = new Vector3();
  private readonly tmpPoint: [number, number, number] = [0, 0, 0];

  // Curseur : position normalisée [-1, 1], suivi amorti.
  private pointer = { x: 0, y: 0, tx: 0, ty: 0, active: false, hover: 0 };
  private readonly tmpInv = new Matrix4();
  private readonly tmpOrigin = new Vector3();
  private readonly tmpDir = new Vector3();

  constructor(private readonly options: LichenSceneOptions) {
    this.reducedMotion = options.reducedMotion;
    this.time = this.intro = Math.max(0, options.startAt ?? 0);
    this.spin = this.time * LOOP_SPEED;
    const preliminary = options.forceTier ? getTier(options.forceTier) : guessTier();

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'stage__canvas';
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute(
      'aria-label',
      document.documentElement.lang.startsWith('fr')
      ? "Sculpture numérique de lichen : des milliers de particules vert-de-gris, olive et ocre forment une masse foliacée qui flotte et tourne lentement."
      : "Digital lichen sculpture: thousands of verdigris, olive and ochre particles form a leafy mass that floats and slowly turns.",
    );

    // Lève une exception si WebGL est indisponible : l'appelant affiche alors le repli.
    this.renderer = new WebGLRenderer({
      canvas: this.canvas,
      antialias: preliminary.antialias,
      // Canvas opaque : le fond est redessiné à l'identique dans le shader.
      alpha: false,
      powerPreference: 'high-performance',
      failIfMajorPerformanceCaveat: false,
    });
    this.renderer.setClearColor(new Color(options.palette.paper), 1);

    this.tier = options.forceTier ? preliminary : refineTier(preliminary, this.renderer.getContext());
    this.data = generateLichen(this.tier.particles);

    this.geometry = new BufferGeometry();
    this.geometry.setAttribute('position', new BufferAttribute(this.data.positions, 3));
    this.geometry.setAttribute('aStart', new BufferAttribute(this.data.starts, 3));
    this.geometry.setAttribute('aNormal', new BufferAttribute(this.data.normals, 3));
    this.geometry.setAttribute('aColor', new BufferAttribute(this.data.colors, 3));
    this.geometry.setAttribute('aParams', new BufferAttribute(this.data.params, 4));
    this.geometry.setAttribute('aBind', new BufferAttribute(this.data.hyphae.bind, 4));
    this.geometry.setAttribute('aWeight', new BufferAttribute(this.data.hyphae.weights, 4));
    this.hyphae = new HyphaeSim(this.data.hyphae);

    this.material = new ShaderMaterial({
      vertexShader: particleVertex,
      fragmentShader: particleFragment,
      uniforms: {
        uTime: { value: 0 },
        uIntro: { value: this.reducedMotion ? 100 : 0 },
        uMotion: { value: this.reducedMotion ? 0 : 1 },
        uPointScale: { value: 1 },
        uSize: { value: this.pointSizeFor(this.data.count) },
        uDof: { value: this.tier.dof ? 1 : 0 },
        uFocus: { value: 8 },
        uHazeAmount: { value: 0.12 },
        uHardEdge: { value: 0 },
        ...this.backgroundUniforms(options.palette),
        uRayOrigin: { value: new Vector3(0, 0, 100) },
        uRayDir: { value: new Vector3(0, 0, -1) },
        uHover: { value: 0 },
        uNodeDisp: { value: this.hyphae.disp },
      },
      transparent: false,
      depthWrite: true,
      depthTest: true,
    });
    // Bords des sphères antialiasés sans tri de profondeur (nécessite le MSAA).
    this.material.alphaToCoverage = this.tier.antialias;
    this.material.uniforms.uHardEdge.value = this.tier.antialias ? 0 : 1;

    // Fond plein écran, dessiné en premier ; partage ses uniformes avec les particules.
    this.background = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        vertexShader: backgroundVertex,
        fragmentShader: backgroundFragment,
        uniforms: {
          uResolution: this.material.uniforms.uResolution,
          uBgHi: this.material.uniforms.uBgHi,
          uBgPaper: this.material.uniforms.uBgPaper,
          uBgDeep: this.material.uniforms.uBgDeep,
        },
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.background.frustumCulled = false;
    this.background.renderOrder = -10;
    this.scene.add(this.background);

    this.points = new Points(this.geometry, this.material);
    // Les positions réelles sont calculées dans le shader : pas de test de visibilité côté CPU.
    this.points.frustumCulled = false;

    // Pose initiale : la face longue vers l'observateur, comme la référence.
    this.points.rotation.set(0.08, -0.32, 0.04);
    this.root.add(this.points);
    this.scene.add(this.root);

    // Hyphes : enfants de la sculpture (même rotation, même flottement).
    const hy = this.buildHyphaGeometry();
    this.beadGeometry = hy.beads;
    this.lineGeometry = hy.lines;
    this.beadEdge = hy.beadEdge;
    this.beadU = hy.beadU;
    const shared = {
      uTime: this.material.uniforms.uTime,
      uPointScale: this.material.uniforms.uPointScale,
      uSize: { value: HYPHA_SIZE },
      uAlpha: this.hyphaAlpha,
      uHoverEdge: this.hoverEdge,
      uGrabEdge: this.grabEdge,
      uColor: { value: srgb('#efe9d2') },
    };
    const hyphaMaterial = (fragment: string, xray: boolean, opacity: number) => {
      const m = new ShaderMaterial({
        vertexShader: hyphaVertex,
        fragmentShader: fragment,
        uniforms: { ...shared, uXray: { value: xray ? 1 : 0 }, uOpacity: { value: opacity } },
        transparent: true,
        depthWrite: false,
        depthTest: !xray,
        blending: AdditiveBlending,
      });
      this.hyphaMaterials.push(m);
      return m;
    };
    const layers = [
      new LineSegments(this.lineGeometry, hyphaMaterial(hyphaLineFragment, false, 0.32)),
      new Points(this.beadGeometry, hyphaMaterial(hyphaPointFragment, false, 0.85)),
      // Passe « rayons X » : le réseau se devine à travers la matière.
      new LineSegments(this.lineGeometry, hyphaMaterial(hyphaLineFragment, true, 0.08)),
      new Points(this.beadGeometry, hyphaMaterial(hyphaPointFragment, true, 0.17)),
    ];
    layers.forEach((layer, i) => {
      layer.frustumCulled = false;
      layer.renderOrder = 1 + i;
      this.points.add(layer);
    });

    if (this.tier.shadow) {
      const shadowMaterial = new ShaderMaterial({
        vertexShader: shadowVertex,
        fragmentShader: shadowFragment,
        uniforms: { uOpacity: { value: 0 }, uColor: { value: srgb('#000000') } },
        transparent: true,
        depthWrite: false,
      });
      this.shadow = new Mesh(new PlaneGeometry(1, 1), shadowMaterial);
      this.shadow.renderOrder = -1;
      this.scene.add(this.shadow);
    }

    this.quality = new AdaptiveQuality(this.tier, this.data.count, window.devicePixelRatio || 1, (count, dpr) => {
      this.geometry.setDrawRange(0, count);
      this.material.uniforms.uSize.value = this.pointSizeFor(count);
      if (Math.abs(this.renderer.getPixelRatio() - dpr) > 0.01) {
        this.renderer.setPixelRatio(dpr);
        this.resize();
      }
    });
    this.renderer.setPixelRatio(this.quality.pixelRatio);

    options.container.appendChild(this.canvas);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(options.container);
    this.resize();

    window.addEventListener('pointermove', this.onPointerMove, { passive: true });
    window.addEventListener('pointerdown', this.onPointerMove, { passive: true });
    window.addEventListener('pointerup', this.onPointerEnd, { passive: true });
    window.addEventListener('pointercancel', this.onPointerEnd, { passive: true });
    document.documentElement.addEventListener('pointerleave', this.onPointerEnd);
    window.addEventListener('blur', this.onPointerEnd);
    // Saisie des hyphes (souris, stylet, doigt). Non passif : on empêche la sélection de texte et le défilement.
    window.addEventListener('pointerdown', this.onGrabDown, { passive: false });
    window.addEventListener('pointermove', this.onGrabMove, { passive: true });
    window.addEventListener('pointerup', this.onGrabUp, { passive: true });
    window.addEventListener('pointercancel', this.onGrabUp, { passive: true });
    window.addEventListener('touchstart', this.onTouchStart, { passive: false });
    window.addEventListener('touchmove', this.onTouchMove, { passive: false });
    window.addEventListener('touchend', this.onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', this.onTouchEnd, { passive: true });
    this.canvas.addEventListener('webglcontextlost', this.onContextLost, false);
  }

  /** Lance la boucle d'animation (ou un rendu unique si le mouvement est réduit). */
  start(): void {
    if (this.disposed) return;
    if (this.reducedMotion) {
      this.renderStatic();
      return;
    }
    if (this.running) return;
    this.running = true;
    this.lastNow = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  setReducedMotion(reduced: boolean): void {
    if (reduced === this.reducedMotion) return;
    this.reducedMotion = reduced;
    if (reduced) {
      this.endDrag();
      this.setHover(-1);
      this.stop();
      this.material.uniforms.uIntro.value = 100;
      this.material.uniforms.uMotion.value = 0;
      this.material.uniforms.uHover.value = 0;
      this.renderStatic();
    } else {
      this.intro = INTRO_DURATION; // déjà assemblée : pas de second assemblage
      this.start();
    }
  }

  /** Libère toutes les ressources GPU et les écouteurs. */
  destroy(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stop();
    this.resizeObserver.disconnect();
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerdown', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerEnd);
    window.removeEventListener('pointercancel', this.onPointerEnd);
    document.documentElement.removeEventListener('pointerleave', this.onPointerEnd);
    window.removeEventListener('blur', this.onPointerEnd);
    window.removeEventListener('pointerdown', this.onGrabDown);
    window.removeEventListener('pointermove', this.onGrabMove);
    window.removeEventListener('pointerup', this.onGrabUp);
    window.removeEventListener('pointercancel', this.onGrabUp);
    window.removeEventListener('touchstart', this.onTouchStart);
    window.removeEventListener('touchmove', this.onTouchMove);
    window.removeEventListener('touchend', this.onTouchEnd);
    window.removeEventListener('touchcancel', this.onTouchEnd);
    this.cancelPendingTouch();
    this.endDrag();
    this.setHover(-1);
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.geometry.dispose();
    this.material.dispose();
    this.beadGeometry.dispose();
    this.lineGeometry.dispose();
    this.hyphaMaterials.forEach((m) => m.dispose());
    this.background.geometry.dispose();
    this.background.material.dispose();
    if (this.shadow) {
      this.shadow.geometry.dispose();
      this.shadow.material.dispose();
    }
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }

  // -------------------------------------------------------------------------

  private resize = (): void => {
    if (this.disposed) return;
    const { clientWidth: w, clientHeight: h } = this.options.container;
    if (w === 0 || h === 0) return;
    const aspect = w / h;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = aspect;

    // Cadrage : la sculpture occupe environ la moitié de la largeur sur grand écran,
    // davantage sur un écran étroit, en conservant beaucoup de vide autour.
    const tanHalf = Math.tan((FOV * Math.PI) / 360);
    const ext = this.data.extent;
    const reach = Math.hypot(ext.x, ext.z * 0.6) + 0.12;
    const widthShare = Math.min(1.2, (aspect < 0.8 ? 0.9 : aspect < 1.2 ? 0.72 : 0.58) * MOTIF_SCALE);
    const heightShare = Math.min(1.0, (aspect < 0.8 ? 0.38 : 0.5) * MOTIF_SCALE);
    const byWidth = reach / widthShare / (tanHalf * aspect);
    const byHeight = (ext.y + 0.25) / heightShare / tanHalf;
    let distance = Math.max(byWidth, byHeight);

    // Le centre visuel est placé un peu au-dessus du milieu de la fenêtre (en coordonnées écran -1…1).
    // Sur un écran bas (téléphone en paysage), la sculpture descend puis recule si besoin
    // pour rester dans l'écran. Sur fond noir l'ombre est invisible : seule la matière compte,
    // et la sculpture peut glisser derrière le trait de la navigation, comme sur la maquette.
    let halfHeight = distance * tanHalf;
    let center = aspect < 0.8 ? 0.1 : 0.0;
    const above = ext.y + 0.1 + ext.z * 0.3; // inclinaisons et flottement compris
    const below = ext.y + 0.15;
    const ceiling = 1 - (this.options.topInset?.() ?? 0) / h;
    const floor = -0.99;
    if (center + above / halfHeight > ceiling) {
      center = Math.max(ceiling - above / halfHeight, floor + below / halfHeight);
      if (center + above / halfHeight > ceiling) {
        halfHeight = (above + below) / (ceiling - floor);
        center = ceiling - above / halfHeight;
        distance = halfHeight / tanHalf;
      }
    }

    this.camera.position.set(0, distance * 0.075, distance);
    this.lookY = -halfHeight * center;
    this.camera.lookAt(0, this.lookY, 0);
    this.camera.updateProjectionMatrix();

    this.renderer.getDrawingBufferSize(this.bufferSize);
    this.material.uniforms.uResolution.value.copy(this.bufferSize);
    this.material.uniforms.uPointScale.value = this.bufferSize.y / (2 * tanHalf);
    this.material.uniforms.uFocus.value = distance;

    if (this.shadow) {
      this.shadow.scale.set(ext.x * 2.3, ext.x * 0.34, 1);
      this.shadow.position.set(0, -ext.y - 0.48, -0.4);
      this.shadow.quaternion.copy(this.camera.quaternion);
    }

    // Redimensionner vide le tampon : on redessine aussitôt pour éviter tout clignotement.
    // Avant l'animation d'entrée, les particules sont invisibles : seul le fond apparaît.
    if (this.reducedMotion) this.renderStatic();
    else this.renderer.render(this.scene, this.camera);
  };

  private backgroundUniforms(palette: LichenSceneOptions['palette']) {
    return {
      uResolution: { value: new Vector2(1, 1) },
      uBgHi: { value: srgb(palette.hi) },
      uBgPaper: { value: srgb(palette.paper) },
      uBgDeep: { value: srgb(palette.deep) },
    };
  }

  private onPointerMove = (event: PointerEvent): void => {
    if (this.reducedMotion || this.drag) return;
    // Sur écran tactile, la sculpture ne réagit que pendant le contact.
    if (event.pointerType === 'touch' && event.type === 'pointermove' && event.buttons === 0) return;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0) return;
    this.pointer.tx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.ty = -(((event.clientY - rect.top) / rect.height) * 2 - 1);
    this.pointer.active = true;
  };

  private onPointerEnd = (event?: Event): void => {
    if (event instanceof PointerEvent && event.pointerType === 'mouse' && event.type === 'pointerup') return;
    if (event?.type === 'blur') this.endDrag();
    if (!this.drag) this.setHover(-1);
    this.pointer.active = false;
    this.pointer.tx = 0;
    this.pointer.ty = 0;
  };

  private onContextLost = (event: Event): void => {
    event.preventDefault();
    this.stop();
    this.options.onContextLost?.();
  };

  private tick = (now: number): void => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.tick);
    const rawDt = (now - this.lastNow) / 1000;
    this.lastNow = now;
    const dt = Math.min(rawDt, 1 / 20); // pas de saut après un onglet en arrière-plan

    this.time += dt;
    this.intro += dt;
    this.update(dt);
    this.renderer.render(this.scene, this.camera);

    if (this.intro > INTRO_DURATION + 1) this.quality.sample(rawDt);
  };

  private update(dt: number): void {
    const t = this.time;
    const u = this.material.uniforms;
    u.uTime.value = t;
    u.uIntro.value = this.intro;
    this.motion = damp(this.motion, 1, 2, dt);
    u.uMotion.value = this.motion;

    // Suivi amorti du curseur : orientation subtile vers l'utilisateur.
    const p = this.pointer;
    p.x = damp(p.x, p.tx, 2.2, dt);
    p.y = damp(p.y, p.ty, 2.2, dt);
    const introEase = Math.min(1, this.intro / INTRO_DURATION);
    p.hover = damp(p.hover, p.active && this.tier.hover ? introEase : 0, 3, dt);

    // Un tour complet par boucle autour d'un axe un peu incliné : la sculpture culbute doucement,
    // montrant tour à tour son dessus et ses flancs, comme l'objet de la référence.
    // Elle ralentit quand le curseur est sur une hyphe et s'immobilise pendant qu'on la tire.
    const spinTarget = this.drag ? 0 : this.hoverEdge.value >= 0 ? 0.2 : 1;
    this.spinRate = damp(this.spinRate, spinTarget, this.drag ? 8 : 2.5, dt);
    this.spin += dt * LOOP_SPEED * this.spinRate;
    const spin = this.spin;
    const yaw = -0.32 + spin;
    this.points.rotation.order = 'ZXY';
    this.points.rotation.y = yaw;
    this.points.rotation.x = 0.1 + Math.sin(spin + 0.6) * 0.32;
    this.points.rotation.z = 0.05 + Math.sin(spin * 2 + 1.1) * 0.09;

    this.root.rotation.order = 'YXZ';
    this.root.rotation.y = p.x * 0.34;
    this.root.rotation.x = -p.y * 0.2;

    // Flottement sur la même boucle : une montée-descente par tour, plus une petite respiration.
    const float = Math.sin(spin) * 0.05 + Math.sin(spin * 2 + 1.3) * 0.015;
    this.root.position.set(p.x * 0.06, float, 0);

    if (this.shadow) {
      // L'ombre s'élargit et pâlit quand la sculpture monte.
      const lift = (float + 0.1) / 0.2;
      this.shadow.material.uniforms.uOpacity.value = (0.13 - lift * 0.035) * introEase * introEase;
      // Largeur projetée de la sculpture selon son orientation : l'ombre la suit.
      const ext = this.data.extent;
      const span = Math.abs(Math.cos(yaw)) * ext.x + Math.abs(Math.sin(yaw)) * ext.z;
      this.shadow.scale.x = span * (2.3 + lift * 0.2);
    }

    // Rayon du curseur exprimé dans le repère de la sculpture.
    if (p.hover > 0.001) {
      this.root.updateMatrixWorld();
      this.tmpOrigin.set(p.x, p.y, 0.5).unproject(this.camera);
      this.tmpDir.copy(this.tmpOrigin).sub(this.camera.position).normalize();
      this.tmpOrigin.copy(this.camera.position);
      this.tmpInv.copy(this.points.matrixWorld).invert();
      this.tmpOrigin.applyMatrix4(this.tmpInv);
      this.tmpDir.transformDirection(this.tmpInv);
      u.uRayOrigin.value.copy(this.tmpOrigin);
      u.uRayDir.value.copy(this.tmpDir);
    }
    u.uHover.value = p.hover;

    // Hyphes : apparition après l'assemblage, puis simulation et déformation de la matière.
    this.hyphaAlpha.value = Math.min(1, Math.max(0, (this.intro - INTRO_DURATION * 0.75) / 1.4));
    if (this.drag && this.hyphae.grab) {
      this.root.updateMatrixWorld();
      this.tmpInv.copy(this.points.matrixWorld).invert();
      const local = this.tmpVec.copy(this.drag.world).applyMatrix4(this.tmpInv);
      // On ne peut pas arracher l'hyphe : la traction est limitée autour du point de départ.
      const pull = local.sub(this.drag.anchor);
      if (pull.length() > MAX_PULL) pull.setLength(MAX_PULL);
      local.add(this.drag.anchor);
      this.hyphae.grab.target[0] = local.x;
      this.hyphae.grab.target[1] = local.y;
      this.hyphae.grab.target[2] = local.z;
    }
    if (this.hyphaDirty || this.hyphae.deformed) {
      this.hyphae.step(dt);
      this.syncHyphaGeometry();
      this.hyphaDirty = this.hyphae.deformed;
    }
    this.grabEdge.value = this.drag && this.hyphae.grab ? this.hyphae.grab.edge : -1;
  }

  // ---- Hyphes ---------------------------------------------------------------

  /** Chapelets de cellules le long de chaque hyphe, et filaments (deux sommets par hyphe). */
  private buildHyphaGeometry() {
    const { edges, origin } = this.hyphae;
    const edgeCount = edges.length / 2;
    const beadEdge: number[] = [];
    const beadU: number[] = [];
    const beadAlong: number[] = [];
    const lineEdge = new Float32Array(edgeCount * 2);
    const lineAlong = new Float32Array(edgeCount * 2);
    for (let e = 0; e < edgeCount; e++) {
      const a = edges[e * 2] * 3;
      const b = edges[e * 2 + 1] * 3;
      const length = Math.hypot(origin[b] - origin[a], origin[b + 1] - origin[a + 1], origin[b + 2] - origin[a + 2]);
      const beads = Math.max(2, Math.ceil(length / BEAD_SPACING));
      const phase = (e * 0.618) % 1;
      for (let j = 0; j <= beads; j++) {
        beadEdge.push(e);
        beadU.push(j / beads);
        beadAlong.push(phase + (j / beads) * length);
      }
      lineEdge[e * 2] = lineEdge[e * 2 + 1] = e;
      lineAlong[e * 2] = phase;
      lineAlong[e * 2 + 1] = phase + length;
    }
    const beads = new BufferGeometry();
    beads.setAttribute('position', new BufferAttribute(new Float32Array(beadEdge.length * 3), 3));
    beads.setAttribute('aEdge', new BufferAttribute(new Float32Array(beadEdge), 1));
    beads.setAttribute('aAlong', new BufferAttribute(new Float32Array(beadAlong), 1));
    const lines = new BufferGeometry();
    lines.setAttribute('position', new BufferAttribute(new Float32Array(edgeCount * 6), 3));
    lines.setAttribute('aEdge', new BufferAttribute(lineEdge, 1));
    lines.setAttribute('aAlong', new BufferAttribute(lineAlong, 1));
    this.screenX = new Float32Array(this.hyphae.n);
    this.screenY = new Float32Array(this.hyphae.n);
    return { beads, lines, beadEdge: new Uint16Array(beadEdge), beadU: new Float32Array(beadU) };
  }

  /** Recopie les positions courantes des nœuds dans les géométries des hyphes. */
  private syncHyphaGeometry(): void {
    const { edges, x } = this.hyphae;
    const beadPos = this.beadGeometry.getAttribute('position') as BufferAttribute;
    const bp = beadPos.array as Float32Array;
    for (let i = 0; i < this.beadEdge.length; i++) {
      const e = this.beadEdge[i];
      const a = edges[e * 2] * 3;
      const b = edges[e * 2 + 1] * 3;
      const u = this.beadU[i];
      bp[i * 3] = x[a] + (x[b] - x[a]) * u;
      bp[i * 3 + 1] = x[a + 1] + (x[b + 1] - x[a + 1]) * u;
      bp[i * 3 + 2] = x[a + 2] + (x[b + 2] - x[a + 2]) * u;
    }
    beadPos.needsUpdate = true;
    const linePos = this.lineGeometry.getAttribute('position') as BufferAttribute;
    const lp = linePos.array as Float32Array;
    for (let e = 0; e < edges.length / 2; e++) {
      const a = edges[e * 2] * 3;
      const b = edges[e * 2 + 1] * 3;
      for (let c = 0; c < 3; c++) {
        lp[e * 6 + c] = x[a + c];
        lp[e * 6 + 3 + c] = x[b + c];
      }
    }
    linePos.needsUpdate = true;
  }

  private canGrab(target: EventTarget | null): boolean {
    if (this.reducedMotion || !this.running || this.intro < INTRO_DURATION * 0.8) return false;
    // Seulement sur le premier écran, jamais sur un lien, un bouton ou la navigation.
    if (!(target instanceof Element) || !target.closest('.hero')) return false;
    return !target.closest('a, button, input, select, textarea, label, .site-header, dialog');
  }

  /** Hyphe la plus proche du point (coordonnées écran), dans un rayon donné en pixels CSS. */
  private pick(clientX: number, clientY: number, radius: number): { edge: number; s: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || clientY < rect.top || clientY > rect.bottom) return null;
    const { x, n, edges } = this.hyphae;
    const m = this.points.matrixWorld;
    for (let i = 0; i < n; i++) {
      const v = this.tmpVec.set(x[i * 3], x[i * 3 + 1], x[i * 3 + 2]).applyMatrix4(m).project(this.camera);
      this.screenX[i] = rect.left + (v.x * 0.5 + 0.5) * rect.width;
      this.screenY[i] = rect.top + (0.5 - v.y * 0.5) * rect.height;
    }
    let best = radius * radius;
    let hit: { edge: number; s: number } | null = null;
    for (let e = 0; e < edges.length / 2; e++) {
      const a = edges[e * 2];
      const b = edges[e * 2 + 1];
      const ax = this.screenX[a];
      const ay = this.screenY[a];
      const dx = this.screenX[b] - ax;
      const dy = this.screenY[b] - ay;
      const l2 = dx * dx + dy * dy;
      const s = l2 > 1e-6 ? Math.min(1, Math.max(0, ((clientX - ax) * dx + (clientY - ay) * dy) / l2)) : 0;
      const px = ax + dx * s - clientX;
      const py = ay + dy * s - clientY;
      const d2 = px * px + py * py;
      if (d2 < best) {
        best = d2;
        hit = { edge: e, s };
      }
    }
    return hit;
  }

  private startDrag(hit: { edge: number; s: number }, pointerId: number): void {
    this.hyphae.pointOn(hit.edge, hit.s, this.tmpPoint);
    const anchor = new Vector3(...this.tmpPoint);
    const world = anchor.clone().applyMatrix4(this.points.matrixWorld);
    this.plane.setFromNormalAndCoplanarPoint(this.camera.getWorldDirection(this.tmpVec), world);
    this.drag = { pointerId, world, anchor };
    this.hyphae.grab = { edge: hit.edge, s: hit.s, target: [...this.tmpPoint] };
    this.spinRate = 0;
    this.hyphaDirty = true;
    document.documentElement.dataset.hyphaDrag = '';
    this.setHover(hit.edge);
  }

  private moveDrag(clientX: number, clientY: number): void {
    if (!this.drag) return;
    const rect = this.canvas.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);
    this.ray.origin.setFromMatrixPosition(this.camera.matrixWorld);
    this.ray.direction.set(nx, ny, 0.5).unproject(this.camera).sub(this.ray.origin).normalize();
    if (this.ray.intersectPlane(this.plane, this.tmpVec)) this.drag.world.copy(this.tmpVec);
  }

  private endDrag(): void {
    if (!this.drag) return;
    this.drag = null;
    this.hyphae.grab = null;
    this.hyphaDirty = true;
    delete document.documentElement.dataset.hyphaDrag;
    this.setHover(-1);
  }

  private setHover(edge: number): void {
    this.hoverEdge.value = edge;
    const hero = this.options.container.parentElement;
    if (hero) hero.style.cursor = this.drag ? 'grabbing' : edge >= 0 ? 'grab' : '';
  }

  private onGrabDown = (event: PointerEvent): void => {
    // Au doigt, la saisie passe par l'appui maintenu (onTouchStart) : un simple glissement fait défiler la page.
    if (event.pointerType === 'touch') return;
    if (this.drag || !event.isPrimary || event.button !== 0 || !this.canGrab(event.target)) return;
    const hit = this.pick(event.clientX, event.clientY, PICK_MOUSE);
    if (!hit) return;
    event.preventDefault(); // pas de sélection de texte pendant qu'on tire
    this.startDrag(hit, event.pointerId);
  };

  private onGrabMove = (event: PointerEvent): void => {
    if (this.drag) {
      if (this.drag.pointerId === event.pointerId) this.moveDrag(event.clientX, event.clientY);
      return;
    }
    if (event.pointerType !== 'mouse') return;
    const hit = this.canGrab(event.target) ? this.pick(event.clientX, event.clientY, PICK_MOUSE) : null;
    if ((hit?.edge ?? -1) !== this.hoverEdge.value) this.setHover(hit?.edge ?? -1);
  };

  private onGrabUp = (event: PointerEvent): void => {
    if (this.drag && event.pointerId === this.drag.pointerId) this.endDrag();
  };

  /** Doigt posé et maintenu sur une hyphe : on la saisit et on bloque le défilement de la page. */
  private onTouchStart = (event: TouchEvent): void => {
    if (this.drag) {
      if (event.cancelable) event.preventDefault();
      return;
    }
    this.cancelPendingTouch();
    if (event.touches.length !== 1 || !this.canGrab(event.target)) return;
    const { clientX: x, clientY: y } = event.touches[0];
    if (!this.pick(x, y, PICK_TOUCH)) return;
    const timer = window.setTimeout(() => {
      const pending = this.pendingTouch;
      this.pendingTouch = null;
      if (!pending) return;
      const hit = this.pick(pending.x, pending.y, PICK_TOUCH);
      if (hit) this.startDrag(hit, -1);
    }, TOUCH_HOLD_MS);
    this.pendingTouch = { x, y, timer };
  };

  private onTouchMove = (event: TouchEvent): void => {
    const touch = event.touches[0];
    const pending = this.pendingTouch;
    if (pending && touch && Math.hypot(touch.clientX - pending.x, touch.clientY - pending.y) > TOUCH_SLOP) {
      this.cancelPendingTouch(); // le doigt glisse : c'est un défilement
    }
    if (!this.drag) return;
    if (event.cancelable) event.preventDefault();
    if (touch) this.moveDrag(touch.clientX, touch.clientY);
  };

  private onTouchEnd = (event: TouchEvent): void => {
    this.cancelPendingTouch();
    if (this.drag && this.drag.pointerId < 0 && event.touches.length === 0) this.endDrag();
  };

  private cancelPendingTouch(): void {
    if (!this.pendingTouch) return;
    clearTimeout(this.pendingTouch.timer);
    this.pendingTouch = null;
  }

  /** Moins de particules → particules un peu plus grosses, pour garder une matière couvrante. */
  private pointSizeFor(count: number): number {
    return BASE_POINT_SIZE * Math.pow(REFERENCE_COUNT / Math.max(1, count), 0.4);
  }

  private renderStatic(): void {
    if (this.disposed) return;
    const u = this.material.uniforms;
    u.uIntro.value = 100;
    u.uMotion.value = 0;
    u.uHover.value = 0;
    this.hyphaAlpha.value = 1;
    this.hoverEdge.value = -1;
    this.grabEdge.value = -1;
    if (this.hyphaDirty) {
      this.syncHyphaGeometry();
      this.hyphaDirty = false;
    }
    this.points.rotation.order = 'XYZ';
    this.points.rotation.set(0.12, -0.18, 0.05);
    this.root.rotation.set(0, 0, 0);
    this.root.position.set(0, 0, 0);
    if (this.shadow) this.shadow.material.uniforms.uOpacity.value = 0.11;
    this.renderer.render(this.scene, this.camera);
  }
}
