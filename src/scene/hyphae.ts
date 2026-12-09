/**
 * Hyphes : réseau de filaments à l'intérieur de la sculpture, organisé comme une poutre en treillis.
 * Douze stations le long de la colonne vertébrale, chacune un anneau de 4 nœuds tourné de 45° par
 * rapport au précédent ; les anneaux sont reliés en triangles (comme les montants et diagonales
 * d'un pont), et quelques filaments libres montent vers la surface.
 *
 * - buildHyphae : construit le réseau (il ne dépend que de la graine) et lie chaque particule aux
 *   4 nœuds les plus proches, avec des poids continus : la déformation de la matière reste lisse.
 * - HyphaeSim : simulation légère (Verlet + contraintes de longueur). Quand on tire une hyphe, le
 *   réseau suit et la forme garde peu à peu l'empreinte du geste (plasticité), puis se reforme lentement.
 */

/** Nombre maximal de nœuds (taille du tableau de déplacements envoyé au shader). */
export const MAX_NODES = 96;

export interface HyphaeData {
  nodeCount: number;
  /** Positions d'origine des nœuds (xyz). */
  nodes: Float32Array;
  /** Paires de nœuds reliés. */
  edges: Uint16Array;
  /** Pour chaque particule : indices des 4 nœuds qui la portent. */
  bind: Float32Array;
  /** Pour chaque particule : poids de ces 4 nœuds (somme 1). */
  weights: Float32Array;
}

type V3 = [number, number, number];
/** Point du corps de la sculpture : t le long de la colonne, phi autour, shell = fraction du rayon. */
type Sampler = (t: number, phi: number, shell: number) => V3;

const STATIONS = 12;
const RING = 4;

export function buildHyphae(sample: Sampler, rng: () => number, positions: Float32Array, count: number): HyphaeData {
  const nodes: number[] = [];
  const edges: number[] = [];
  const meta: { t: number; phi: number }[] = [];
  const addNode = (p: V3, t: number, phi: number) => {
    nodes.push(p[0], p[1], p[2]);
    meta.push({ t, phi });
    return meta.length - 1;
  };
  const link = (a: number, b: number) => edges.push(a, b);

  // Treillis : anneaux de 4 nœuds, décalés de 45° d'une station à l'autre.
  const rings: number[][] = [];
  for (let s = 0; s < STATIONS; s++) {
    const t = 0.05 + (s / (STATIONS - 1)) * 0.9;
    const turn = (s % 2) * (Math.PI / RING);
    const row: number[] = [];
    for (let k = 0; k < RING; k++) {
      const phi = turn + (k * 2 * Math.PI) / RING + (rng() - 0.5) * 0.3;
      const tt = t + (rng() - 0.5) * 0.012;
      row.push(addNode(sample(tt, phi, 0.4 + rng() * 0.18), tt, phi));
    }
    rings.push(row);
  }
  for (let s = 0; s < STATIONS; s++) {
    const row = rings[s];
    for (let k = 0; k < RING; k++) link(row[k], row[(k + 1) % RING]);
    if (s % 3 === 1) link(row[0], row[2]); // croisillon dans l'anneau
    if (s + 1 < STATIONS) {
      const next = rings[s + 1];
      // Chaque nœud rejoint les deux nœuds voisins de l'anneau suivant : des triangles, comme un pont en treillis.
      const offset = s % 2 === 0 ? RING - 1 : 1;
      for (let k = 0; k < RING; k++) {
        link(row[k], next[k]);
        link(row[k], next[(k + offset) % RING]);
      }
    }
  }

  // Filaments libres : un nœud sur trois environ lance une hyphe en deux segments vers la surface.
  const trussCount = meta.length;
  for (let i = 0; i < trussCount && meta.length + 2 <= MAX_NODES; i++) {
    if (rng() > 0.34) continue;
    const { t, phi } = meta[i];
    const drift = (rng() - 0.5) * 0.5;
    const tm = t + (rng() - 0.5) * 0.03;
    const mid = addNode(sample(tm, phi + drift * 0.5, 0.7 + rng() * 0.08), tm, phi);
    const tt = t + (rng() - 0.5) * 0.05;
    const tip = addNode(sample(tt, phi + drift, 0.92 + rng() * 0.12), tt, phi);
    link(i, mid);
    link(mid, tip);
  }

  const nodeCount = meta.length;
  const nodeArray = new Float32Array(nodes);

  // Liaison des particules : 4 nœuds les plus proches. Le poids s'annule à la distance du 5e :
  // quand un nœud entre ou sort de la sélection, son poids est nul, donc aucune couture visible.
  const bind = new Float32Array(count * 4);
  const weights = new Float32Array(count * 4);
  const bestD = new Float64Array(5);
  const bestI = new Int32Array(5);
  for (let i = 0; i < count; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    bestD.fill(Infinity);
    bestI.fill(0);
    for (let j = 0; j < nodeCount; j++) {
      const dx = nodeArray[j * 3] - x;
      const dy = nodeArray[j * 3 + 1] - y;
      const dz = nodeArray[j * 3 + 2] - z;
      const d = dx * dx + dy * dy + dz * dz;
      if (d >= bestD[4]) continue;
      let k = 4;
      while (k > 0 && bestD[k - 1] > d) {
        bestD[k] = bestD[k - 1];
        bestI[k] = bestI[k - 1];
        k--;
      }
      bestD[k] = d;
      bestI[k] = j;
    }
    const reach = Math.sqrt(bestD[4]) * 1.0001 + 1e-6;
    let sum = 0;
    for (let k = 0; k < 4; k++) {
      const w = (1 - Math.sqrt(bestD[k]) / reach) ** 2;
      bind[i * 4 + k] = bestI[k];
      weights[i * 4 + k] = w;
      sum += w;
    }
    for (let k = 0; k < 4; k++) weights[i * 4 + k] = sum > 1e-9 ? weights[i * 4 + k] / sum : 0.25;
  }

  return { nodeCount, nodes: nodeArray, edges: new Uint16Array(edges), bind, weights };
}

// ---------------------------------------------------------------------------

/** Prise de l'utilisateur : un point de l'hyphe (paramètre s entre ses deux nœuds) suit la cible. */
export interface Grab {
  edge: number;
  s: number;
  target: [number, number, number];
}

const SUBSTEP = 1 / 120;
const VELOCITY_KEEP = 0.94; // amortissement : la matière ondule un peu au relâchement, sans rebondir longtemps
const ANCHOR_RATE = 9; // /s, rappel de chaque nœud vers sa position de repos
const EDGE_STIFFNESS = 0.1; // par itération : la déformation se propage sur quelques mailles
const ITERATIONS = 5;
const PLASTIC_RATE = 0.85; // /s, vitesse à laquelle la forme garde l'empreinte du geste
const HEAL_RATE = 0.03; // /s, retour très lent à la forme d'origine quand on ne touche plus
const MAX_PLASTIC = 0.5; // déplacement durable maximal d'un nœud (unités de la sculpture)

export class HyphaeSim {
  readonly n: number;
  readonly edges: Uint16Array;
  readonly origin: Float32Array;
  /** Positions courantes des nœuds. */
  readonly x: Float32Array;
  /** Déplacement de chaque nœud par rapport à l'origine, au format attendu par le shader (MAX_NODES × xyz). */
  readonly disp = new Float32Array(MAX_NODES * 3);
  grab: Grab | null = null;

  private prev: Float32Array;
  private rest: Float32Array;
  private acc = 0;

  constructor(data: HyphaeData) {
    this.n = data.nodeCount;
    this.edges = data.edges;
    this.origin = data.nodes.slice();
    this.x = data.nodes.slice();
    this.prev = data.nodes.slice();
    this.rest = data.nodes.slice();
  }

  /** Avance la simulation (pas fixes, indépendants de la fréquence d'affichage). */
  step(dt: number): void {
    this.acc = Math.min(this.acc + dt, 0.1);
    while (this.acc >= SUBSTEP) {
      this.substep(SUBSTEP);
      this.acc -= SUBSTEP;
    }
    const { x, origin, disp } = this;
    for (let i = 0; i < this.n * 3; i++) disp[i] = x[i] - origin[i];
  }

  /** Vrai tant que la forme n'est pas revenue à l'origine (inutile de recalculer sinon). */
  get deformed(): boolean {
    const { x, origin } = this;
    for (let i = 0; i < this.n * 3; i++) if (Math.abs(x[i] - origin[i]) > 1e-4) return true;
    return this.grab !== null;
  }

  /** Point courant d'une hyphe, au paramètre s. */
  pointOn(edge: number, s: number, out: [number, number, number]): void {
    const a = this.edges[edge * 2] * 3;
    const b = this.edges[edge * 2 + 1] * 3;
    for (let c = 0; c < 3; c++) out[c] = this.x[a + c] * (1 - s) + this.x[b + c] * s;
  }

  private substep(h: number): void {
    const { x, prev, rest, origin, edges, n } = this;
    const anchor = 1 - Math.exp(-ANCHOR_RATE * h);

    for (let i = 0; i < n * 3; i++) {
      const v = (x[i] - prev[i]) * VELOCITY_KEEP;
      prev[i] = x[i];
      x[i] += v + (rest[i] - x[i]) * anchor;
    }

    const edgeCount = edges.length / 2;
    for (let it = 0; it < ITERATIONS; it++) {
      for (let e = 0; e < edgeCount; e++) {
        const a = edges[e * 2] * 3;
        const b = edges[e * 2 + 1] * 3;
        const dx = x[b] - x[a];
        const dy = x[b + 1] - x[a + 1];
        const dz = x[b + 2] - x[a + 2];
        const length = Math.hypot(dx, dy, dz);
        if (length < 1e-6) continue;
        const restLength = Math.hypot(rest[b] - rest[a], rest[b + 1] - rest[a + 1], rest[b + 2] - rest[a + 2]);
        const k = ((length - restLength) / length) * 0.5 * EDGE_STIFFNESS;
        x[a] += dx * k;
        x[a + 1] += dy * k;
        x[a + 2] += dz * k;
        x[b] -= dx * k;
        x[b + 1] -= dy * k;
        x[b + 2] -= dz * k;
      }
      const g = this.grab;
      if (g) {
        // Le point saisi rejoint la cible ; la correction se répartit entre les deux nœuds selon s.
        const a = edges[g.edge * 2] * 3;
        const b = edges[g.edge * 2 + 1] * 3;
        const wa = 1 - g.s;
        const wb = g.s;
        const den = wa * wa + wb * wb;
        for (let c = 0; c < 3; c++) {
          const d = g.target[c] - (x[a + c] * wa + x[b + c] * wb);
          x[a + c] += (d * wa) / den;
          x[b + c] += (d * wb) / den;
        }
      }
    }

    if (this.grab) {
      // Plasticité : pendant qu'on tire, la forme de repos glisse vers la forme actuelle.
      const kp = 1 - Math.exp(-PLASTIC_RATE * h);
      for (let i = 0; i < n; i++) {
        let ox = 0;
        let len2 = 0;
        for (let c = 0; c < 3; c++) {
          const j = i * 3 + c;
          rest[j] += (x[j] - rest[j]) * kp;
          ox = rest[j] - origin[j];
          len2 += ox * ox;
        }
        if (len2 > MAX_PLASTIC * MAX_PLASTIC) {
          const f = MAX_PLASTIC / Math.sqrt(len2);
          for (let c = 0; c < 3; c++) {
            const j = i * 3 + c;
            rest[j] = origin[j] + (rest[j] - origin[j]) * f;
          }
        }
      }
    } else {
      const kh = 1 - Math.exp(-HEAL_RATE * h);
      for (let i = 0; i < n * 3; i++) rest[i] += (origin[i] - rest[i]) * kh;
    }
  }
}
