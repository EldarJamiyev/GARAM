import * as THREE from 'three';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import knifeAnimData from './knife-animations.json';
import { AssetManager } from '../render/AssetManager.js';
import {
  resolveCs2goUrl,
  resolveCs2goWeaponMapping,
  resolveCs2goKnifeMapping,
  loadCs2goGloveCatalog,
  resolveCs2goAgentSleevesUrl,
  fetchCs2goAsset,
} from '../render/CS2GoAssetCatalog.js';
import { settingsStore } from '../core/SettingsStore.js';
import { SkinBaker } from '../render/SkinBaker.js';

type Team = 'Vanguard' | 'Syndicate';

type KnifeTiming = { duration: number; timeScale: number; inspectBlockedUntil?: number };
const KNIFE_TIMINGS = (knifeAnimData as { clips: Record<string, KnifeTiming> }).clips;
const RESTORED_CLIPS = new WeakSet<THREE.AnimationClip>();

function restoreKnifeTiming(clip: THREE.AnimationClip, timing?: KnifeTiming): THREE.AnimationClip {
  if (!timing || RESTORED_CLIPS.has(clip)) return clip;
  const seen = new Set<Float32Array | number[]>();
  for (const track of clip.tracks) {
    if (seen.has(track.times)) continue;
    seen.add(track.times);
    for (let i = 0; i < track.times.length; i++) track.times[i] *= timing.timeScale;
  }
  clip.duration = timing.duration;
  RESTORED_CLIPS.add(clip);
  return clip;
}

// Reconstruct forearm twist roll on native CS2 `arm_lower_L/R_twist` & `twist1` bones
type ForearmTwistBinding = {
  hand: THREE.Object3D;
  restInverse: THREE.Quaternion;
  helpers: { bone: THREE.Object3D; rest: THREE.Quaternion; weight: number }[];
};

const _twistDelta = new THREE.Quaternion();
const _twistRoll = new THREE.Quaternion();
const _twistAxis = new THREE.Vector3(1, 0, 0);

function bindForearmTwists(arms: THREE.Group): ForearmTwistBinding[] {
  const result: ForearmTwistBinding[] = [];
  for (const side of ['L', 'R'] as const) {
    const hand = arms.getObjectByName(`hand_${side}`);
    if (!hand) continue;
    const helpers: ForearmTwistBinding['helpers'] = [];
    const suffixes = ['twist', 'twist1'] as const;
    for (let i = 0; i < suffixes.length; i++) {
      const bone = arms.getObjectByName(`arm_lower_${side}_${suffixes[i]}`);
      if (bone) {
        helpers.push({ bone, rest: bone.quaternion.clone().normalize(), weight: (i + 1) / 3 });
      }
    }
    result.push({ hand, restInverse: hand.quaternion.clone().invert(), helpers });
  }
  return result;
}

function applyForearmTwists(bindings: ForearmTwistBinding[]): void {
  for (const { hand, restInverse, helpers } of bindings) {
    _twistDelta.copy(hand.quaternion).multiply(restInverse).normalize();
    if (_twistDelta.w < 0) _twistDelta.set(-_twistDelta.x, -_twistDelta.y, -_twistDelta.z, -_twistDelta.w);
    const angle = 2 * Math.atan2(_twistDelta.x, _twistDelta.w);
    for (const { bone, rest, weight } of helpers) {
      _twistRoll.setFromAxisAngle(_twistAxis, angle * weight);
      bone.quaternion.copy(_twistRoll).multiply(rest).normalize();
    }
  }
}

// Source viewmodel coordinates (X forward, Y left, Z up, inches) -> Three.js camera space (-Z fwd, +Y up, m)
const SOURCE_TO_CAMERA_BASIS = new THREE.Matrix4().set(
  0, -0.0254, 0, 0,
  0, 0, 0.0254, 0,
  -0.0254, 0, 0, 0,
  0, 0, 0, 1
);

// Convert viewer glove GLTFs (meters Y-up) into Source view-hands bone units (inches)
const GLOVE_SOURCE_BASIS = new THREE.Matrix4().set(
  0, 0, 1 / 0.0254, 0,
  1 / 0.0254, 0, 0, 0,
  0, 1 / 0.0254, 0, 0,
  0, 0, 0, 1
);
const GLOVE_INVERSE_BASIS = GLOVE_SOURCE_BASIS.clone().invert();
const GLOVE_INVERSE_UNITS = new THREE.Matrix4().makeScale(1 / 0.0254, 1 / 0.0254, 1 / 0.0254);

const _mWorld = new THREE.Matrix4();
const _mAttachment = new THREE.Matrix4();
const _mParentInv = new THREE.Matrix4();
const _mTmp = new THREE.Matrix4();

interface GlovePart {
  mesh: THREE.SkinnedMesh;
  geometry: THREE.BufferGeometry;
  usedJoints: ReadonlySet<number>;
  inverses: THREE.Matrix4[];
  role?: 'sleeves' | 'hands';
}

interface GloveTemplate {
  parts: GlovePart[];
}

const gloveTemplateCache = new Map<string, Promise<GloveTemplate | null>>();
function loadGloveTemplate(url: string): Promise<GloveTemplate | null> {
  let req = gloveTemplateCache.get(url);
  if (!req) {
    req = AssetManager.getInstance()
      .loadRawGLTF(url)
      .then((asset) => {
        const parts: GlovePart[] = [];
        asset.scene.traverse((obj) => {
          if (!(obj instanceof THREE.SkinnedMesh)) return;
          const geometry = obj.geometry.clone().applyMatrix4(GLOVE_SOURCE_BASIS);
          const skinIndex = geometry.getAttribute('skinIndex');
          const skinWeight = geometry.getAttribute('skinWeight');
          const usedJoints = new Set<number>();
          for (let i = 0; i < skinIndex.count; i++) {
            for (let c = 0; c < 4; c++) {
              if (skinWeight.getComponent(i, c) > 1e-6) {
                usedJoints.add(skinIndex.getComponent(i, c));
              }
            }
          }
          geometry.deleteAttribute('tangent');
          let node: THREE.Object3D | null = obj;
          let role: GlovePart['role'];
          while (node && !role) {
            if (node.name.startsWith('agent_sleeves_')) role = 'sleeves';
            else if (node.name.startsWith('agent_hands_')) role = 'hands';
            node = node.parent;
          }
          parts.push({
            mesh: obj,
            geometry,
            usedJoints,
            inverses: obj.skeleton.boneInverses.map((inv) =>
              GLOVE_INVERSE_UNITS.clone().multiply(inv).multiply(GLOVE_INVERSE_BASIS)
            ),
            role,
          });
        });
        return parts.length > 0 ? { parts } : null;
      })
      .catch(() => null);
    gloveTemplateCache.set(url, req);
  }
  return req;
}

type WeaponMotionName = 'idle' | 'draw' | 'reload' | 'shoot1' | 'lookat01' | 'shoot2' | 'shoot_empty' | 'reload_empty';

interface WeaponTemplate {
  slug: string;
  model: THREE.Group;
  source: THREE.Group;
  clips: Map<WeaponMotionName, THREE.AnimationClip>;
}

interface KnifeTemplate {
  id: string;
  cs2goIndex: number;
  scene: THREE.Group;
  clips: Map<string, THREE.AnimationClip>;
}

interface ActiveWeaponInstance {
  kind: 'weapon';
  slug: string;
  garamId: string;
  group: THREE.Group;
  arms: THREE.Group;
  model: THREE.Group;
  source: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Map<WeaponMotionName, THREE.AnimationAction>;
  armsBindings: { target: THREE.Object3D; source: THREE.Object3D }[];
  weaponBindings: { target: THREE.Object3D; source: THREE.Object3D }[];
  twists: ForearmTwistBinding[];
  attachment: THREE.Object3D;
  muzzle?: THREE.Object3D;
  current?: WeaponMotionName;
  transitionStart: number;
  blend: {
    bone: THREE.Object3D;
    position: THREE.Vector3;
    quaternion: THREE.Quaternion;
    scale: THREE.Vector3;
    rawPosition: THREE.Vector3;
    rawQuaternion: THREE.Quaternion;
    rawScale: THREE.Vector3;
  }[];
  gloveKey: string;
}

interface ActiveKnifeInstance {
  kind: 'knife';
  knifeId: string;
  cs2goIndex: number;
  group: THREE.Group;
  arms: THREE.Group;
  model: THREE.Group;
  source: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Map<string, THREE.AnimationAction>;
  armsBindings: { target: THREE.Object3D; source: THREE.Object3D }[];
  weaponBindings: { target: THREE.Object3D; source: THREE.Object3D }[];
  twists: ForearmTwistBinding[];
  bayonetWeaponNode?: THREE.Object3D;
  bayonetSecondaryNode?: THREE.Object3D;
  bayonetMeshToSource?: THREE.Matrix4;
  inspectsModelBasis?: THREE.Matrix4;
  current?: string;
  gloveKey: string;
}

export interface Cs2goPoseInput {
  weaponId: string;
  knifeId: string;
  faction: Team;
  agentId?: string;
  gloveId?: string;
  suppressed?: boolean;
  clock: number;
  drawProgress: number; // 0 -> 1 (drawn)
  isReloading: boolean;
  reloadProgress: number; // 0 -> 1
  isEmptyReload: boolean;
  isInspecting: boolean;
  inspectProgress: number; // 0 -> 1
  shotActive: boolean;
  shotProgress: number; // 0 -> 1
  knifeAttackActive: boolean;
  knifeStab: boolean;
  knifeAttackProgress: number;
  bobY: number;
  swayX: number;
}

const rawGltfCache = new Map<string, Promise<GLTF | null>>();
function loadCachedRaw(url: string): Promise<GLTF | null> {
  let req = rawGltfCache.get(url);
  if (!req) {
    req = AssetManager.getInstance()
      .loadRawGLTF(url)
      .catch(() => null);
    rawGltfCache.set(url, req);
  }
  return req;
}

/**
 * Native Source 2 Viewmodel Rig using `packages/assets/public/` directly:
 * - Hands: `/models/agents/view-hands.glb` + 64 `/models/gloves/agents/*.glb` sleeves + 10 `/models/gloves/*.glb`
 * - Firearms (all 34): `/models/viewmodels/<slug>-hd.glb` + native `<slug>/{idle,draw,reload,shoot1,lookat01}.glb`
 * - Knives (all 22): `/models/animations/bayonet/*.glb` & `/models/animations/knives/<icon>.glb`
 */
export class Cs2goViewmodelRig {
  public readonly container = new THREE.Group();
  public readonly muzzleWorldPos = new THREE.Vector3();

  private viewHandsTemplate: THREE.Group | null = null;
  private viewHandsPromise: Promise<THREE.Group | null> | null = null;
  private weaponTemplates = new Map<string, Promise<WeaponTemplate | null>>();
  private readyWeaponTemplates = new Map<string, WeaponTemplate>();
  private knifeTemplates = new Map<string, Promise<KnifeTemplate | null>>();
  private readyKnifeTemplates = new Map<string, KnifeTemplate>();

  private activeWeapons = new Map<string, ActiveWeaponInstance>();
  private activeKnives = new Map<string, ActiveKnifeInstance>();
  private bayonetTemplateCache: { scene: THREE.Group; skeleton: THREE.Group; clips: Map<string, THREE.AnimationClip> } | null = null;
  private bayonetPromise: Promise<boolean> | null = null;

  constructor() {
    this.container.name = 'cs2go-native-viewmodel-root';
    this.container.visible = false;
  }

  public preloadViewHands(): Promise<THREE.Group | null> {
    if (typeof window === 'undefined' || typeof fetch !== 'function') return Promise.resolve(null);
    if (!this.viewHandsPromise) {
      this.viewHandsPromise = loadCachedRaw(resolveCs2goUrl('/models/agents/view-hands.glb')).then((gltf) => {
        if (gltf) this.viewHandsTemplate = gltf.scene;
        return this.viewHandsTemplate;
      });
    }
    return this.viewHandsPromise;
  }

  public requestWeapon(garamWeaponId: string): void {
    if (typeof window === 'undefined' || typeof fetch !== 'function') return;
    if (garamWeaponId === 'garam-karambit' || garamWeaponId === 'knife') {
      this.requestKnife(settingsStore.settings.preferredKnifeId || 'karambit');
      return;
    }
    const mapping = resolveCs2goWeaponMapping(garamWeaponId);
    if (!mapping || this.weaponTemplates.has(mapping.slug)) return;
    const req = this.loadWeaponTemplate(mapping.slug).then((tpl) => {
      if (tpl) this.readyWeaponTemplates.set(mapping.slug, tpl);
      return tpl;
    });
    this.weaponTemplates.set(mapping.slug, req);
  }

  public requestKnife(knifeId: string): void {
    if (typeof window === 'undefined' || typeof fetch !== 'function') return;
    const spec = resolveCs2goKnifeMapping(knifeId);
    if (this.knifeTemplates.has(spec.id)) return;
    const req = this.loadKnifeTemplate(spec.id, spec.icon, spec.cs2goIndex).then((tpl) => {
      if (tpl) this.readyKnifeTemplates.set(spec.id, tpl);
      return tpl;
    });
    this.knifeTemplates.set(spec.id, req);
  }

  private async loadWeaponTemplate(slug: string): Promise<WeaponTemplate | null> {
    const [hands, hd] = await Promise.all([
      this.preloadViewHands(),
      loadCachedRaw(resolveCs2goUrl(`/models/viewmodels/${slug}-hd.glb`)),
    ]);
    if (!hands || !hd) return null;

    const motions: WeaponMotionName[] = ['idle', 'draw', 'reload', 'shoot1', 'lookat01'];
    if (slug === 'deagle') motions.push('shoot_empty', 'reload_empty');
    if (slug === 'elite' || slug === 'revolver') motions.push('shoot2');

    const animResults = await Promise.all(
      motions.map((m) => loadCachedRaw(resolveCs2goUrl(`/models/viewmodels/${slug}/${m}.glb`)))
    );
    const idleIdx = 0;
    const idleGltf = animResults[idleIdx];
    if (!idleGltf) return null;

    const clips = new Map<WeaponMotionName, THREE.AnimationClip>();
    for (let i = 0; i < motions.length; i++) {
      const a = animResults[i];
      if (!a || !a.animations.length) continue;
      const tracks = a.animations.flatMap((c) => c.tracks);
      const clip = new THREE.AnimationClip(motions[i], a.animations[0].duration, tracks);
      clip.optimize();
      clips.set(motions[i], clip);
    }

    hd.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = false;
        obj.receiveShadow = false;
        obj.frustumCulled = false;
      }
    });

    return { slug, model: hd.scene, source: idleGltf.scene, clips };
  }

  private async ensureBayonetBase(): Promise<boolean> {
    if (this.bayonetTemplateCache) return true;
    if (!this.bayonetPromise) {
      const motionNames = ['idle1', 'idle2', 'draw', 'light_miss1', 'light_miss2', 'heavy_miss1', 'lookat01'];
      this.bayonetPromise = Promise.all([
        this.preloadViewHands(),
        loadCachedRaw(resolveCs2goUrl('/models/bayonet.glb')),
        ...motionNames.map((n) => loadCachedRaw(resolveCs2goUrl(`/models/animations/bayonet/${n}.glb`))),
      ]).then(([hands, model, ...motions]) => {
        if (!hands || !model || !motions[0]) return false;
        const clips = new Map<string, THREE.AnimationClip>();
        motions.forEach((m, i) => {
          if (!m || !m.animations.length) return;
          const clip = new THREE.AnimationClip(
            motionNames[i],
            m.animations[0].duration,
            m.animations.flatMap((c) => c.tracks)
          );
          clip.optimize();
          clips.set(motionNames[i], restoreKnifeTiming(clip, KNIFE_TIMINGS[`4/${motionNames[i]}`]));
        });
        this.bayonetTemplateCache = { scene: model.scene, skeleton: motions[0].scene, clips };
        return true;
      });
    }
    return this.bayonetPromise;
  }

  private async loadKnifeTemplate(id: string, icon: string, cs2goIndex: number): Promise<KnifeTemplate | null> {
    const hands = await this.preloadViewHands();
    if (!hands) return null;

    if (cs2goIndex === 4) {
      const ok = await this.ensureBayonetBase();
      if (!ok || !this.bayonetTemplateCache) return null;
      return {
        id,
        cs2goIndex: 4,
        scene: this.bayonetTemplateCache.scene,
        clips: this.bayonetTemplateCache.clips,
      };
    }

    const asset = await loadCachedRaw(resolveCs2goUrl(`/models/animations/knives/${icon}.glb`));
    if (!asset) return null;
    const clips = new Map<string, THREE.AnimationClip>();
    for (const clip of asset.animations) {
      if (!clip.name.includes('/')) continue;
      const short = clip.name.split('/').at(-1)!;
      const match = /^(idle\d*|draw\d*|lookat\d+(?:_draw)?|(?:light|heavy)_(?:hit|miss)\d+)(?:_|$)/.exec(short)?.[1];
      if (!match) continue;
      const norm = match === 'idle' ? 'idle1' : match;
      clips.set(norm, restoreKnifeTiming(clip, KNIFE_TIMINGS[`${cs2goIndex}/${norm}`]));
    }
    if (!clips.has('idle1') && clips.has('idle')) clips.set('idle1', clips.get('idle')!);
    return { id, cs2goIndex, scene: asset.scene, clips };
  }

  private cloneRenderRoot(src: THREE.Object3D): THREE.Group {
    const cloned = cloneSkeleton(src) as THREE.Group;
    cloned.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.frustumCulled = false;
        o.castShadow = false;
        o.material = Array.isArray(o.material)
          ? o.material.map((m) => m.clone())
          : o.material.clone();
      }
    });
    return cloned;
  }

  private ensureWeaponInstance(garamId: string, tpl: WeaponTemplate): ActiveWeaponInstance | null {
    const existing = this.activeWeapons.get(garamId);
    if (existing) return existing;
    if (!this.viewHandsTemplate) return null;

    const group = new THREE.Group();
    group.name = `cs2go-wpn-${tpl.slug}`;
    const arms = this.cloneRenderRoot(this.viewHandsTemplate);
    arms.name = 'agent-view-arms';
    const model = this.cloneRenderRoot(tpl.model);
    model.name = 'weapon-model';
    const source = tpl.source.clone(true);
    group.add(arms, model);
    this.container.add(group);

    const mixer = new THREE.AnimationMixer(source);
    const actions = new Map<WeaponMotionName, THREE.AnimationAction>();
    for (const [name, clip] of tpl.clips) {
      const act = mixer.clipAction(clip);
      act.setLoop(THREE.LoopOnce, 1);
      act.clampWhenFinished = true;
      actions.set(name, act);
    }

    const bindBones = (root: THREE.Group, filter: (name: string) => boolean) => {
      const out: { target: THREE.Object3D; source: THREE.Object3D }[] = [];
      root.traverse((target) => {
        if (!(target instanceof THREE.Bone) || !filter(target.name)) return;
        const srcBone = source.getObjectByName(target.name);
        if (srcBone) out.push({ target, source: srcBone });
      });
      return out;
    };

    const blend: ActiveWeaponInstance['blend'] = [];
    source.traverse((bone) => {
      blend.push({
        bone,
        position: bone.position.clone(),
        quaternion: bone.quaternion.clone(),
        scale: bone.scale.clone(),
        rawPosition: bone.position.clone(),
        rawQuaternion: bone.quaternion.clone(),
        rawScale: bone.scale.clone(),
      });
    });

    const attachment = source.getObjectByName('wpn') ?? source;
    const muzzle = source.getObjectByName('muzzle') ?? source.getObjectByName('muzzle_l');
    const inst: ActiveWeaponInstance = {
      kind: 'weapon',
      slug: tpl.slug,
      garamId,
      group,
      arms,
      model,
      source,
      mixer,
      actions,
      armsBindings: bindBones(arms, (n) => /^(arm_upper_|arm_lower_|hand_|finger_)/.test(n)),
      weaponBindings: bindBones(model, () => true),
      twists: bindForearmTwists(arms),
      attachment,
      muzzle: muzzle ?? undefined,
      transitionStart: -Infinity,
      blend,
      gloveKey: '',
    };
    this.activeWeapons.set(garamId, inst);
    return inst;
  }

  private ensureKnifeInstance(knifeId: string, tpl: KnifeTemplate): ActiveKnifeInstance | null {
    const existing = this.activeKnives.get(knifeId);
    if (existing) return existing;
    if (!this.viewHandsTemplate) return null;

    const group = new THREE.Group();
    group.name = `cs2go-knife-${tpl.id}`;
    const arms = this.cloneRenderRoot(this.viewHandsTemplate);
    arms.name = 'agent-view-arms';
    const model = this.cloneRenderRoot(tpl.scene);
    model.name = 'weapon-model';
    const isBayonet = tpl.cs2goIndex === 4 && this.bayonetTemplateCache;
    const source = (isBayonet ? this.bayonetTemplateCache!.skeleton : tpl.scene).clone(true);
    group.add(arms, model);
    this.container.add(group);

    const armsBindings: { target: THREE.Object3D; source: THREE.Object3D }[] = [];
    arms.traverse((target) => {
      if (!(target instanceof THREE.Bone) || !/^(arm_upper_|arm_lower_|hand_|finger_)/.test(target.name)) return;
      const srcName = isBayonet ? target.name : `vmrig_${target.name}`;
      const srcBone = source.getObjectByName(srcName);
      if (srcBone) armsBindings.push({ target, source: srcBone });
    });

    const weaponBindings: { target: THREE.Object3D; source: THREE.Object3D }[] = [];
    model.traverse((target) => {
      if (target instanceof THREE.Bone && !target.name.startsWith('vmrig_')) {
        const srcBone = source.getObjectByName(target.name);
        if (srcBone) weaponBindings.push({ target, source: srcBone });
      }
    });

    source.updateMatrixWorld(true);
    const weaponNode = source.getObjectByName('weapon');
    const inspectsModelBasis = !isBayonet && weaponNode ? weaponNode.matrixWorld.clone().invert() : undefined;
    const bayonetObj = isBayonet ? model.getObjectByName('bayonet') : undefined;
    const bayonetMeshToSource =
      bayonetObj && Array.isArray(bayonetObj.userData.meshToSource)
        ? new THREE.Matrix4().fromArray(bayonetObj.userData.meshToSource)
        : undefined;

    const mixer = new THREE.AnimationMixer(source);
    const actions = new Map<string, THREE.AnimationAction>();
    for (const [name, clip] of tpl.clips) {
      const act = mixer.clipAction(clip);
      act.setLoop(THREE.LoopOnce, 1);
      act.clampWhenFinished = true;
      actions.set(name, act);
    }

    const inst: ActiveKnifeInstance = {
      kind: 'knife',
      knifeId,
      cs2goIndex: tpl.cs2goIndex,
      group,
      arms,
      model,
      source,
      mixer,
      actions,
      armsBindings,
      weaponBindings,
      twists: bindForearmTwists(arms),
      bayonetWeaponNode: isBayonet ? source.getObjectByName('wpn') ?? undefined : undefined,
      bayonetSecondaryNode: isBayonet ? source.getObjectByName('weapon_offset') ?? undefined : undefined,
      bayonetMeshToSource,
      inspectsModelBasis,
      gloveKey: '',
    };
    this.activeKnives.set(knifeId, inst);
    return inst;
  }

  private async syncGlovesAndSleeves(
    inst: ActiveWeaponInstance | ActiveKnifeInstance,
    faction: Team,
    agentId: string,
    gloveId: string
  ): Promise<void> {
    const key = `${faction}:${agentId}:${gloveId}`;
    if (inst.gloveKey === key) return;
    inst.gloveKey = key;

    const gloveCatalog = gloveId ? await loadCs2goGloveCatalog() : [];
    const gloveDef = gloveCatalog.find((g) => g.id === gloveId);
    const gloveModelUrl = gloveDef ? resolveCs2goUrl(gloveDef.model) : null;
    const agentSleevesUrl = await resolveCs2goAgentSleevesUrl(agentId);

    if (inst.gloveKey !== key) return;
    const [gloveTpl, sleeveTpl, paintData] = await Promise.all([
      gloveModelUrl ? loadGloveTemplate(gloveModelUrl) : Promise.resolve(null),
      agentSleevesUrl ? loadGloveTemplate(agentSleevesUrl) : Promise.resolve(null),
      gloveDef && gloveDef.paint
        ? fetchCs2goAsset(`/skins/gloves/paints/${gloveDef.id}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null)
        : Promise.resolve(null),
    ]);
    if (inst.gloveKey !== key) return;
    if (!gloveTpl && !sleeveTpl) return;

    const prev = inst.arms.getObjectByName('equipped-gloves');
    if (prev) prev.removeFromParent();

    const bones = new Map<string, THREE.Bone>();
    inst.arms.traverse((obj) => {
      if (obj instanceof THREE.Bone && !bones.has(obj.name.toLowerCase())) {
        bones.set(obj.name.toLowerCase(), obj);
      }
    });
    if (!bones.has('hand_l') || !bones.has('finger_index_meta_l')) return;

    const gloveGroup = new THREE.Group();
    gloveGroup.name = 'equipped-gloves';

    const attachTemplate = (src: GloveTemplate, roleFilter?: 'sleeves' | 'hands' | 'all') => {
      for (const part of src.parts) {
        if (roleFilter === 'sleeves' && part.role !== 'sleeves') continue;
        if (roleFilter === 'hands' && !part.mesh.name.includes('viewmodel')) continue;
        const targetBone = (bone: THREE.Bone): THREE.Bone | undefined => {
          let tgt = bones.get(bone.name.toLowerCase());
          if (tgt) return tgt;
          const parent = bone.parent instanceof THREE.Bone ? targetBone(bone.parent) : undefined;
          if (!parent) return undefined;
          tgt = new THREE.Bone();
          tgt.name = `glove-helper-${bone.name}`;
          tgt.position.copy(bone.position).multiplyScalar(1 / 0.0254);
          tgt.quaternion.copy(bone.quaternion);
          tgt.scale.copy(bone.scale);
          parent.add(tgt);
          bones.set(bone.name.toLowerCase(), tgt);
          return tgt;
        };

        const joints: THREE.Bone[] = [];
        let ok = true;
        for (const [idx, b] of part.mesh.skeleton.bones.entries()) {
          const j = part.usedJoints.has(idx) ? targetBone(b) : (bones.get(b.name.toLowerCase()) ?? bones.get('hand_l'));
          if (!j) {
            ok = false;
            break;
          }
          joints.push(j);
        }
        if (!ok) continue;

        const origMats = Array.isArray(part.mesh.material) ? part.mesh.material : [part.mesh.material];
        const clonedMats = origMats.map((m) => {
          const mat = m.clone();
          if (mat instanceof THREE.MeshStandardMaterial && paintData && !/bare_arm/.test(m.name)) {
            const cArr = (paintData as Record<string, unknown>)['g_vColorTint'] as number[] | undefined;
            if (Array.isArray(cArr) && cArr.length >= 3) {
              mat.color.setRGB(cArr[0], cArr[1], cArr[2]);
            }
          }
          return mat;
        });
        const skinned = new THREE.SkinnedMesh(
          part.geometry,
          clonedMats.length === 1 ? clonedMats[0] : clonedMats
        );
        skinned.name = `glove-${part.mesh.name}`;
        skinned.frustumCulled = false;
        skinned.castShadow = false;
        skinned.bind(new THREE.Skeleton(joints, part.inverses.map((m) => m.clone())), new THREE.Matrix4());
        gloveGroup.add(skinned);
      }
    };

    if (sleeveTpl) attachTemplate(sleeveTpl, gloveTpl ? 'sleeves' : 'all');
    if (gloveTpl) attachTemplate(gloveTpl, 'hands');

    if (gloveGroup.children.length > 0) {
      inst.arms.add(gloveGroup);
      inst.arms.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        let p: THREE.Object3D | null = obj;
        while (p && p !== gloveGroup) p = p.parent;
        if (p) return;
        obj.visible = false;
      });
    }
  }

  public isActiveWeaponReady(weaponId: string, knifeId: string): boolean {
    if (weaponId === 'garam-karambit' || weaponId === 'knife') {
      const spec = resolveCs2goKnifeMapping(knifeId);
      return this.readyKnifeTemplates.has(spec.id);
    }
    const mapping = resolveCs2goWeaponMapping(weaponId);
    return !!(mapping && this.readyWeaponTemplates.has(mapping.slug));
  }

  public async applySkinFinish(weaponId: string, finish: import('../render/SkinBaker.js').BakedSkinResult | null): Promise<void> {
    const inst = this.activeWeapons.get(weaponId);
    if (inst) SkinBaker.getInstance().applyFinishToObject3D(inst.model, finish);
  }

  public update(pose: Cs2goPoseInput): boolean {
    const isKnife = pose.weaponId === 'garam-karambit' || pose.weaponId === 'knife';
    let activeInst: ActiveWeaponInstance | ActiveKnifeInstance | null = null;

    if (isKnife) {
      const spec = resolveCs2goKnifeMapping(pose.knifeId);
      const tpl = this.readyKnifeTemplates.get(spec.id);
      if (!tpl) {
        this.requestKnife(pose.knifeId);
        this.container.visible = false;
        return false;
      }
      activeInst = this.ensureKnifeInstance(spec.id, tpl);
    } else {
      const mapping = resolveCs2goWeaponMapping(pose.weaponId);
      const tpl = mapping ? this.readyWeaponTemplates.get(mapping.slug) : undefined;
      if (!tpl) {
        if (mapping) this.requestWeapon(pose.weaponId);
        this.container.visible = false;
        return false;
      }
      activeInst = this.ensureWeaponInstance(pose.weaponId, tpl);
    }

    if (!activeInst) {
      this.container.visible = false;
      return false;
    }

    this.container.visible = true;
    for (const w of this.activeWeapons.values()) w.group.visible = w === activeInst;
    for (const k of this.activeKnives.values()) k.group.visible = k === activeInst;

    const agentId =
      pose.agentId ??
      (pose.faction === 'Vanguard'
        ? settingsStore.settings.preferredAgentVanguard
        : settingsStore.settings.preferredAgentSyndicate);
    const gloveId = pose.gloveId ?? settingsStore.settings.preferredGloveId ?? '';
    void this.syncGlovesAndSleeves(activeInst, pose.faction, agentId, gloveId);

    if (activeInst.kind === 'weapon') {
      this.animateWeapon(activeInst, pose);
    } else {
      this.animateKnife(activeInst, pose);
    }
    return true;
  }

  private animateWeapon(rig: ActiveWeaponInstance, pose: Cs2goPoseInput): void {
    let name: WeaponMotionName = 'idle';
    let progress = 0;
    if (pose.isReloading) {
      name = pose.isEmptyReload && rig.actions.has('reload_empty') ? 'reload_empty' : 'reload';
      progress = pose.reloadProgress;
    } else if (pose.drawProgress < 1.0) {
      name = 'draw';
      progress = pose.drawProgress;
    } else if (pose.shotActive && rig.actions.has('shoot1')) {
      name = 'shoot1';
      progress = pose.shotProgress;
    } else if (pose.isInspecting && rig.actions.has('lookat01')) {
      name = 'lookat01';
      progress = pose.inspectProgress;
    }

    const action = rig.actions.get(name) ?? rig.actions.get('idle');
    if (!action) return;

    if (rig.current !== name) {
      rig.transitionStart = rig.current && name !== 'draw' && name !== 'shoot1' ? pose.clock : -Infinity;
      for (const state of rig.blend) {
        state.position.copy(state.bone.position);
        state.quaternion.copy(state.bone.quaternion);
        state.scale.copy(state.bone.scale);
      }
      rig.mixer.stopAllAction();
      action.reset().play();
      rig.current = name;
    }

    action.paused = true;
    action.time = THREE.MathUtils.clamp(progress, 0, 1) * action.getClip().duration;
    const blendAlpha = THREE.MathUtils.clamp((pose.clock - rig.transitionStart) / 0.08, 0, 1);

    for (const s of rig.blend) {
      s.bone.position.copy(s.rawPosition);
      s.bone.quaternion.copy(s.rawQuaternion);
      s.bone.scale.copy(s.rawScale);
    }
    rig.mixer.update(0);
    for (const s of rig.blend) {
      s.rawPosition.copy(s.bone.position);
      s.rawQuaternion.copy(s.bone.quaternion);
      s.rawScale.copy(s.bone.scale);
    }
    if (blendAlpha < 1) {
      for (const s of rig.blend) {
        s.bone.position.lerp(s.position, 1 - blendAlpha);
        s.bone.quaternion.slerp(s.quaternion, 1 - blendAlpha);
        s.bone.scale.lerp(s.scale, 1 - blendAlpha);
      }
    }
    rig.source.updateMatrixWorld(true);

    rig.group.position.set(0.05 + pose.swayX, -0.025 + pose.bobY, -0.025);
    rig.group.rotation.set(0, 0, 0);
    rig.group.updateWorldMatrix(true, true);

    _mWorld.multiplyMatrices(rig.group.matrixWorld, SOURCE_TO_CAMERA_BASIS);
    _mAttachment.copy(_mWorld).multiply(rig.attachment.matrixWorld);

    for (const { target, source } of rig.armsBindings) {
      if (!target.parent) continue;
      _mParentInv.copy(target.parent.matrixWorld).invert().multiply(_mWorld).multiply(source.matrixWorld);
      _mParentInv.decompose(target.position, target.quaternion, target.scale);
      target.updateWorldMatrix(false, false);
    }
    applyForearmTwists(rig.twists);
    rig.arms.updateMatrixWorld(true);

    for (const { target, source } of rig.weaponBindings) {
      if (!target.parent) continue;
      _mParentInv.copy(target.parent.matrixWorld).invert().multiply(_mAttachment).multiply(source.matrixWorld);
      _mParentInv.decompose(target.position, target.quaternion, target.scale);
      target.updateWorldMatrix(false, false);
    }
    if (pose.suppressed === false) {
      for (const { target } of rig.weaponBindings) {
        if (target.name === 'silencer') target.scale.setScalar(0.00001);
      }
    }
    rig.model.updateMatrixWorld(true);

    if (rig.muzzle) {
      _mTmp.copy(SOURCE_TO_CAMERA_BASIS).multiply(rig.attachment.matrixWorld).multiply(rig.muzzle.matrixWorld);
      this.muzzleWorldPos.setFromMatrixPosition(_mTmp);
    } else {
      this.muzzleWorldPos.set(0.1, -0.1, -0.5);
    }
  }

  private animateKnife(rig: ActiveKnifeInstance, pose: Cs2goPoseInput): void {
    let name = 'idle1';
    let progress = 0;
    if (pose.drawProgress < 1.0 && rig.actions.has('draw')) {
      name = 'draw';
      progress = pose.drawProgress;
    } else if (pose.knifeAttackActive) {
      name = pose.knifeStab && rig.actions.has('heavy_miss1') ? 'heavy_miss1' : 'light_miss1';
      progress = pose.knifeAttackProgress;
    } else if (pose.isInspecting && rig.actions.has('lookat01')) {
      name = 'lookat01';
      progress = pose.inspectProgress;
    } else if (rig.actions.has('idle1')) {
      name = 'idle1';
      const dur = Math.max(0.1, rig.actions.get('idle1')!.getClip().duration);
      progress = (pose.clock % dur) / dur;
    }

    const action = rig.actions.get(name) ?? rig.actions.get('idle1') ?? rig.actions.values().next().value;
    if (!action) return;
    if (rig.current !== name) {
      rig.mixer.stopAllAction();
      action.reset().play();
      rig.current = name;
    }
    action.paused = true;
    action.time = THREE.MathUtils.clamp(progress, 0, 1) * action.getClip().duration;
    rig.mixer.update(0);
    rig.source.updateMatrixWorld(true);

    rig.group.position.set(0.05 + pose.swayX, -0.025 + pose.bobY, -0.025);
    rig.group.rotation.set(0, 0, 0);
    rig.group.updateWorldMatrix(true, true);

    _mWorld.multiplyMatrices(rig.group.matrixWorld, SOURCE_TO_CAMERA_BASIS);
    for (const { target, source } of rig.armsBindings) {
      if (!target.parent) continue;
      _mParentInv.copy(target.parent.matrixWorld).invert().multiply(_mWorld).multiply(source.matrixWorld);
      _mParentInv.decompose(target.position, target.quaternion, target.scale);
      target.updateWorldMatrix(false, false);
    }
    applyForearmTwists(rig.twists);
    rig.arms.updateMatrixWorld(true);

    if (rig.cs2goIndex === 4 && rig.bayonetWeaponNode && rig.bayonetSecondaryNode && rig.bayonetMeshToSource) {
      _mTmp
        .copy(SOURCE_TO_CAMERA_BASIS)
        .multiply(rig.bayonetWeaponNode.matrixWorld)
        .multiply(rig.bayonetSecondaryNode.matrixWorld)
        .multiply(rig.bayonetMeshToSource);
      _mTmp.decompose(rig.model.position, rig.model.quaternion, rig.model.scale);
    } else {
      const basisMatrix = _mWorld.clone().multiply(rig.inspectsModelBasis ?? _mAttachment.identity());
      for (const { target, source } of rig.weaponBindings) {
        if (!target.parent) continue;
        _mParentInv.copy(target.parent.matrixWorld).invert().multiply(basisMatrix).multiply(source.matrixWorld);
        _mParentInv.decompose(target.position, target.quaternion, target.scale);
        target.updateWorldMatrix(false, false);
      }
      rig.model.updateMatrixWorld(true);
    }
  }

  public dispose(): void {
    for (const inst of this.activeWeapons.values()) {
      inst.mixer.stopAllAction();
      AssetManager.disposeObject3D(inst.group, true);
    }
    for (const inst of this.activeKnives.values()) {
      inst.mixer.stopAllAction();
      AssetManager.disposeObject3D(inst.group, true);
    }
    this.activeWeapons.clear();
    this.activeKnives.clear();
  }
}
