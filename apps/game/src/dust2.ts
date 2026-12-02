import { nativeMapSamplerReservation } from "./native-map-sampler-budget";
import { bindNativeMaterialAliases } from "./native-material-aliases";
import {
  loadNativeMapParallax,
  applyNativeMapParallax,
  assertNativeParallaxSamplerBudget,
} from "./native-map-parallax";
import { applyNativeStaticOverlays, type NativeStaticOverlay } from "./native-static-overlay";
import { assetFetch, assetUrl } from "./asset-url";
import type { MapId } from "@cs2go/protocol";
import { MAPS } from "@cs2go/protocol";
import {
  loadNativeMapLighting,
  applyNativeMapLighting,
  type NativeMapLightingPaths,
} from "./native-map-lighting";
import {
  loadNativeMapGrade,
  gradeNativeMapColors,
  type NativeMapPostprocess,
} from "./native-map-color";
import { WorldBall } from "./world-ball";
import { MapResources } from "./map-resources";
import { loadNativeMapEnvironment, applyNativeMapEnvironment } from "./native-map-environment";
import { disposeActorLighting } from "./actor-lighting";
import { applySourceMapLighting, loadSourceMapLighting } from "./source-map-lighting";
import { loadBombDamage } from "./bomb-damage";
import { loadSourceSky, bindSourceSky } from "./source-sky";
import { addSourceDynamicSun, applySourceSunShadows, fitSourceSunShadow } from "./source-sun";
import * as T from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { loadGzipped, loadModel } from "./gltf";
import { MapCollision } from "@cs2go/simulation/map-collision";
import { dustCollision } from "@cs2go/simulation/dust-map";
import { Navigation } from "./navigation";
import { loadNativeMapSky } from "./native-map-sky";
import { applySourceSelfIllumination, type SourceSelfIllumination } from "./source-self-illum";
import { loadNativeMapProbes, applyNativeMapProbes } from "./native-map-probes";
import { loadSourceReflections } from "./source-reflections";
import { loadNativeMapLayers, applyNativeMapLayers } from "./native-map-layers";
import { BreakableWorld, bindBreakablePhysics } from "@cs2go/simulation/breakables";
import { NativeMapBreakableView, type NativeBreakableManifest } from "./map-breakable-view";
import type { MapNavigation } from "./navigation";
import type { Wall } from "./physics";
import type { NativePlaces } from "./map-callouts";
import type { RadarOverview } from "./radar-overview";
import { bindDoorPhysics, DoorWorld, type NativeDoorManifest } from "@cs2go/simulation/doors";
import { NativeMapDoorView } from "./map-door-view";
import { loadNativeMapEffects } from "./native-map-effects";
import { prepareNativeMapReflections } from "./native-map-reflections";
import { loadNativeMapWater, applyNativeMapWater } from "./native-map-water";
import { loadNativeMapComplex, applyNativeMapComplex } from "./native-map-complex";
import { loadNativeMapFog, applyNativeMapFog } from "./native-map-fog";
import { NativeWorldFrameComposite } from "./native-world-frame-composite";
import {
  loadNativeMapLightmapped,
  applyNativeMapLightmapped,
  selectNativeLightmappedMaterial,
} from "./native-map-lightmapped";
import { loadNativeMapLegacy, applyNativeMapLegacy } from "./native-map-legacy";
import { loadNativeMapGlass, applyNativeMapGlass } from "./native-map-glass";
import { installSourceShadowDepth } from "./source-depth";
import { loadNativeCableView } from "./native-map-cables";
import { loadNativeClutterView } from "./native-clutter-view";
import { loadNativeFoliageView } from "./native-foliage-view";
import { bindNativeFoliageVisibility } from "./native-foliage-visibility";
import { assertNativeEnvironmentBudget } from "./native-environment-budget";
import { combineNativeCoverage, ownNativeCoverage } from "./native-coverage";
import { loadNativeComplexPaint } from "./native-complex-paint";
import { loadNativeMapLocalLights, applyNativeMapLocalLights } from "./native-map-local-lights";
import { retainImportedSceneryMatrices } from "./imported-scenery-matrices";
import { bindSourceProbeField } from "./source-probe-field";
import { NativeEnvironmentParameterField } from "./native-environment-parameter-field";
import { loadMapVisibility, MapVisibility } from "./map-visibility";
export type NativeMapConfig = {
  model?: string;
  sun: { pitch: number; yaw: number; color: number; intensity: number };
  fog?: { color: number; near: number; far: number };
  backgroundIntensity?: number;
  environmentIntensity?: number;
  ambient?: { skyColor: number; groundColor: number; intensity: number };
  teamCamera?: { position: number[]; target: number[] };
  radar?: RadarOverview;
  reflections?: { volumes?: number; maxGpuBytes?: number };
  lighting?: NativeMapLightingPaths;
  postprocess?: NativeMapPostprocess;
  skyWorld?: string;
  doors?: string;
  /** Native environment bundle directory or its explicit source.json path. */
  environmentMaterials?: string;
  parallaxMaterials?: string;
  effectsWorld?: string;
  waterMaterials?: string;
  complexMaterials?: string;
  complexSpecialMaterials?: string;
  legacyMaterials?: string;
  lightmappedMaterials?: string;
  glassMaterials?: string;
  foliageMaterials?: string;
  clutterWorld?: string;
  cablesWorld?: string;
  nativeFog?: string;
  localLights?: string;
  frameComposition?: "linear-hdr";
};
const dustConfig: NativeMapConfig = {
  sun: { pitch: 50, yaw: 43, color: 0xffdebd, intensity: 2.5 * Math.PI },
  fog: { color: 0xc7d6df, near: 100, far: 240 },
  backgroundIntensity: 2 ** 0.765,
  environmentIntensity: 0.35,
  teamCamera: { position: [-31.5, 4.65, 16], target: [-28.5, 4.1, 7] },
};
export function loadDust2(scene: T.Scene, renderer: T.WebGLRenderer) {
  return loadNativeMap(scene, renderer, "dust2");
}
/** Native world exports already contain their authored positions and metre conversion. */
export async function loadNativeMap(scene: T.Scene, renderer: T.WebGLRenderer, id: MapId) {
  const resources = new MapResources();
  try {
    return await (id === "assault" || id === "italy" || id === "office"
      ? buildImportedGlbMap(scene, renderer, id, resources)
      : buildNativeMap(scene, renderer, id, resources));
  } catch (error) {
    resources.dispose();
    throw error;
  }
}
async function buildNativeMap(
  scene: T.Scene,
  renderer: T.WebGLRenderer,
  id: MapId,
  resources: MapResources,
) {
  const physicsResources = new MapResources();
  resources.onDispose(() => physicsResources.dispose());
  const ownModel = async (pending: ReturnType<typeof loadGzipped>) => {
    const asset = await pending;
    // Keep late material capture without retaining the GLTF parser and source buffers.
    const root = asset.scene;
    resources.capture(root);
    resources.onDispose(() => resources.capture(root));
    return asset;
  };
  const ownTextures = <Value extends { textures: T.Texture[] }>(value: Value) => {
    for (const texture of value.textures) resources.texture(texture);
    return value;
  };
  const sourceLighting = id === "dust2";
  const visibilityLoad = loadMapVisibility(id);
  // Retain map-specific lighting and reflections: global sky lighting makes
  // indoor props blue. Save background cost without changing those colors.
  const performanceMap = ["vertigo", "nuke", "inferno", "cache"].includes(id);
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const config: NativeMapConfig = sourceLighting
    ? {
        ...dustConfig,
        radar: await assetFetch("/models/maps/dust2-overview.json").then(async (response) => {
          if (!response.ok) throw new Error("Dust II native radar metadata unavailable");
          return response.json() as Promise<NonNullable<NativeMapConfig["radar"]>>;
        }),
      }
    : await assetFetch(`/models/maps/${id}-config.json`).then(async (response) => {
        if (!response.ok) throw new Error(`${id} native environment configuration unavailable`);
        return response.json();
      });
  const skyLoad = new HDRLoader().loadAsync(assetUrl(`/models/maps/${id}-sky.hdr`)).then((sky) => {
    resources.texture(sky);
    return sky;
  });
  const fogLoad = config.nativeFog
    ? loadNativeMapFog(renderer, config.nativeFog).then((fog) => {
        if (fog.cube) resources.texture(fog.cube);
        return fog;
      })
    : Promise.resolve(undefined);
  const [
    asset,
    response,
    physics,
    sky,
    bombDamage,
    lighting,
    skybox,
    cables,
    nativeLighting,
    grade,
    nativeSky,
    nativeMaterials,
    nativeProbes,
    nativeReflections,
    nativeLayers,
    breakableData,
    places,
    doorData,
    environmentMaterials,
    parallaxMaterials,
    nativeEffects,
    waterMaterials,
    complexMaterials,
    nativeFog,
    legacyMaterials,
    glassMaterials,
    nativeFoliage,
    specialComplexMaterials,
    nativeLocalLights,
    cableAsset,
    lightmappedMaterials,
  ] = await Promise.all([
    ownModel(loadGzipped(config.model ?? `/models/maps/${id}.glb.gz`, 1)),
    assetFetch(`/models/maps/${id}-nav.json`),
    loadGzipped(`/models/maps/${id}-physics.glb.gz`, 1).then((asset) => {
      physicsResources.capture(asset.scene);
      return asset;
    }),
    skyLoad,
    loadBombDamage(id),
    sourceLighting ? loadSourceMapLighting(renderer) : undefined,
    sourceLighting ? loadSourceSky(renderer) : undefined,
    sourceLighting ? ownModel(loadGzipped("/models/maps/dust2-cables.glb.gz", 1)) : undefined,
    config.lighting
      ? loadNativeMapLighting(config.lighting, renderer).then((lighting) => {
          for (const texture of Object.values(lighting)) resources.texture(texture);
          return lighting;
        })
      : undefined,
    config.postprocess
      ? loadNativeMapGrade(config.postprocess).then((grade) => {
          resources.texture(grade.texture);
          return grade;
        })
      : undefined,
    config.skyWorld && !performanceMap
      ? fogLoad
          .then((fog) => loadNativeMapSky(renderer, config.skyWorld!, skyLoad, config.sun, fog))
          .then((sky) => {
            resources.onDispose(() => sky.dispose());
            return sky;
          })
      : undefined,
    sourceLighting
      ? undefined
      : assetFetch(`/models/maps/${id}-materials.json`).then(async (r) => {
          if (!r.ok) throw new Error(`${id} native material configuration unavailable`);
          return r.json() as Promise<{
            materials: {
              name: string;
              selfIllumination?: SourceSelfIllumination;
              staticOverlay?: NativeStaticOverlay;
            }[];
          }>;
        }),
    sourceLighting
      ? undefined
      : loadNativeMapProbes(
          renderer,
          `/models/maps/${id}-lighting/gpu-probes/`,
          performanceMap,
        ).then((probes) => {
          if (probes?.uniformsGroup) resources.onDispose(() => probes.uniformsGroup!.dispose());
          return probes ? ownTextures(probes) : undefined;
        }),
    sourceLighting
      ? undefined
      : loadSourceReflections(renderer, true, {
          directory: `/models/maps/${id}-lighting/reflections/`,
          manifest: "source.json",
          ...config.reflections,
        }).then((reflections) => (reflections ? ownTextures(reflections) : undefined)),
    sourceLighting
      ? undefined
      : loadNativeMapLayers(renderer, id).then((layers) => {
          for (const texture of layers.textures.values()) resources.texture(texture);
          // The shared native BRDF lookup is deliberately not map-owned.
          return layers;
        }),
    !sourceLighting
      ? assetFetch(`/models/maps/${id}-breakables.json`).then(async (r) => {
          if (!r.ok) throw new Error(`${id} native breakable configuration unavailable`);
          return r.json() as Promise<NativeBreakableManifest>;
        })
      : ({ version: 1, mapId: id, breakables: [] } as NativeBreakableManifest),
    assetFetch(`/models/maps/${id}-places.json`).then(async (response) => {
      if (!response.ok) throw new Error(`${id} native callout volumes unavailable`);
      return response.json() as Promise<NativePlaces>;
    }),
    config.doors
      ? assetFetch(config.doors).then(async (response) => {
          if (!response.ok) throw new Error(`${id} native door metadata unavailable`);
          const manifest = (await response.json()) as NativeDoorManifest;
          if (manifest.version !== 1 || manifest.mapId !== id || !Array.isArray(manifest.doors))
            throw new Error(`${id} native door metadata does not match the map`);
          return manifest;
        })
      : ({ version: 1, mapId: id, doors: [] } as NativeDoorManifest),
    config.environmentMaterials
      ? loadNativeMapEnvironment(renderer, config.environmentMaterials).then((bundle) => {
          for (const texture of bundle.textures.values()) resources.texture(texture);
          // Shared native BRDF lookup remains owned by the lighting system.
          return bundle;
        })
      : undefined,
    config.parallaxMaterials
      ? loadNativeMapParallax(renderer, config.parallaxMaterials).then((bundle) => {
          for (const texture of [...bundle.textures.values(), ...bundle.cubes.values()])
            resources.texture(texture);
          return bundle;
        })
      : undefined,

    config.effectsWorld && !performanceMap
      ? loadNativeMapEffects(renderer, config.effectsWorld, resources)
      : undefined,
    config.waterMaterials
      ? loadNativeMapWater(renderer, config.waterMaterials).then((bundle) => {
          for (const texture of [...bundle.textures.values(), ...bundle.banks.arrays])
            resources.texture(texture);
          return bundle;
        })
      : undefined,
    config.complexMaterials
      ? loadNativeMapComplex(renderer, config.complexMaterials).then((bundle) => {
          for (const texture of bundle.textures.values()) resources.texture(texture);
          return bundle;
        })
      : undefined,
    fogLoad,
    config.legacyMaterials
      ? loadNativeMapLegacy(renderer, config.legacyMaterials).then((bundle) => {
          for (const texture of bundle.textures.values()) resources.texture(texture);
          return bundle;
        })
      : undefined,
    config.glassMaterials
      ? loadNativeMapGlass(renderer, config.glassMaterials).then((bundle) => {
          for (const texture of bundle.textures.values()) resources.texture(texture);
          return bundle;
        })
      : undefined,
    config.foliageMaterials
      ? loadNativeFoliageView(renderer, config.foliageMaterials, resources, "main", !performanceMap)
      : undefined,
    config.complexSpecialMaterials
      ? loadNativeMapComplex(renderer, config.complexSpecialMaterials).then((bundle) => {
          for (const texture of bundle.textures.values()) resources.texture(texture);
          return bundle;
        })
      : undefined,
    config.localLights && !performanceMap
      ? loadNativeMapLocalLights(config.localLights).then((view) => {
          resources.onDispose(() => view.dispose());
          return view;
        })
      : undefined,
    config.cablesWorld ? ownModel(loadGzipped(config.cablesWorld, 1)) : undefined,
    config.lightmappedMaterials
      ? loadNativeMapLightmapped(renderer, config.lightmappedMaterials).then((bundle) => {
          for (const texture of bundle.textures.values()) resources.texture(texture);
          resources.external(bundle.lookup);
          return bundle;
        })
      : undefined,
  ]);
  const nativeParallaxSamplerBudget = parallaxMaterials
    ? (() => {
        const reservation = nativeMapSamplerReservation({
          lighting: nativeLighting,
          probes: nativeProbes,
          reflections: nativeReflections?.volumes.some((volume) => volume.worldToLocal)
            ? nativeReflections
            : undefined,
          fog: nativeFog,
          stockEnvironmentFallback: true,
          grade: grade ? "active" : "none",
          sourceSunShadows: 2,
        });
        return {
          reservation,
          materials: assertNativeParallaxSamplerBudget(
            renderer,
            parallaxMaterials,
            reservation.samplers,
          ),
        };
      })()
    : undefined;
  if (environmentMaterials)
    assertNativeEnvironmentBudget(renderer, environmentMaterials, {
      reflections: nativeReflections,
      probes: nativeProbes,
      fog: nativeFog,
      lightingSamplers: nativeLighting?.directional ? 3 : 2,
    });
  // Parser slots are local to this GLTF. Snapshot before adding any model
  // sidecars, whose material indices restart at zero.
  const originalMainObjects: T.Object3D[] = [];
  asset.scene.traverse((object) => originalMainObjects.push(object));
  const complexPaint = await loadNativeComplexPaint(specialComplexMaterials, resources);
  if (complexPaint) {
    bindNativeFoliageVisibility(originalMainObjects, complexPaint.root, {
      originalMainMaterialIndices: complexPaint.originalMainMaterialIndices,
    });
    asset.scene.add(complexPaint.root);
  }
  if (nativeFoliage) asset.scene.add(nativeFoliage.root);
  const nativeClutter = config.clutterWorld
    ? await loadNativeClutterView(
        renderer,
        config.clutterWorld,
        resources,
        nativeReflections,
        undefined,
        !performanceMap,
      )
    : undefined;
  if (nativeClutter) asset.scene.add(nativeClutter.root);
  const foliageVisibility = nativeFoliage
    ? bindNativeFoliageVisibility(
        originalMainObjects,
        nativeFoliage.root,
        {
          originalMainMaterialIndices: nativeFoliage.source.originalMainMaterialIndices ?? [],
          visibilityLinks: nativeFoliage.source.visibilityLinks,
        },
        breakableData,
      )
    : undefined;
  // Damage replacements retain exact native geometry in map-owned sidecars.
  // Bind their identities before collision flattening and material adaptation.
  await Promise.all([
    ...[...(doorData.renderModels ?? []), ...(breakableData.renderModels ?? [])].map(
      async (path) => {
        const extra = await ownModel(loadGzipped(path, 1));
        asset.scene.add(extra.scene);
      },
    ),
    ...(doorData.physicsModels ?? []).map(async (path) => {
      const extra = await loadGzipped(path, 1);
      physicsResources.capture(extra.scene);
      physics.scene.add(extra.scene);
    }),
  ]);
  if (nativeEffects) asset.scene.add(nativeEffects.root);
  // Native particle ropes are absent from the world export. Their settled tubes are baked offline and share static map lighting; native static_collision=false!
  if (cables) asset.scene.add(cables.scene);
  const nativeCables = cableAsset ? await loadNativeCableView(cableAsset.scene) : undefined;
  if (nativeCables) {
    resources.external(nativeCables.lookup);
    resources.onDispose(() => nativeCables.dispose());
    resources.capture(cableAsset!.scene);
    asset.scene.add(cableAsset!.scene);
  }
  sky.mapping = T.EquirectangularReflectionMapping;
  if (!response.ok) throw new Error(`${id} navigation could not load`);
  const data = (await response.json()) as MapNavigation;
  if (places.version !== 1 || places.mapId !== id)
    throw new Error(`${id} callout data does not match the map`);
  const navigation = new Navigation({ ...data, mapId: id, locations: places.locations });
  let mapSky: T.Object3D | undefined = skybox;
  if (!sourceLighting) {
    // A map-owned sphere lets the sky use its native VPOST too; Three's built-in
    // background shader would otherwise retain the Dust II CustomToneMapping.
    if (nativeSky) {
      mapSky = nativeSky.background;
      if (grade) gradeNativeMapColors(mapSky);
    } else {
      const skyMaterial = new T.MeshBasicMaterial({
        map: sky,
        side: T.BackSide,
        depthWrite: false,
        fog: false,
      });
      const sphere = new T.Mesh(new T.SphereGeometry(100, 48, 24), skyMaterial);
      sphere.name = `${id} native panorama sky`;
      sphere.rotation.y = Math.PI;
      sphere.frustumCulled = false;
      sphere.renderOrder = -1000;
      sphere.onBeforeRender = (_renderer, _scene, camera) => {
        sphere.position.setFromMatrixPosition(camera.matrixWorld);
        sphere.updateMatrixWorld(true);
      };
      if (grade) gradeNativeMapColors(sphere);
      mapSky = sphere;
    }
  }
  const root = new T.Group();
  root.name = `${MAPS[id]?.name ?? id} - CS2`;
  root.add(asset.scene);
  if (mapSky) root.add(mapSky);
  asset.scene.updateMatrixWorld(true);
  const emissiveMaterials = new Set<T.Material>();
  asset.scene.traverse((object) => {
    if (!(object instanceof T.Mesh)) return;
    const material = (
      Array.isArray(object.material) ? object.material[0] : object.material
    ) as T.MeshStandardMaterial;
    const name = material.name.toLowerCase();
    if (/wrongway|timer/.test(name)) {
      object.visible = false;
      return;
    }
    object.userData.bulletMaterial = /wood|crate|door|basket/.test(name)
      ? "wood"
      : /metal|car|iron|barrel/.test(name)
        ? "metal"
        : "concrete";
    object.castShadow = object.receiveShadow = true;
    // Preserve the native albedo. The shared scenery grade runs once, after lighting.
    for (const tex of [material.map, material.normalMap]) if (tex) tex.anisotropy = 8;
    for (const entry of Array.isArray(object.material) ? object.material : [object.material]) {
      if (!(entry instanceof T.MeshStandardMaterial) || emissiveMaterials.has(entry)) continue;
      emissiveMaterials.add(entry);
      const source = nativeMaterials?.materials.find(
        (m) => m.name === entry.name,
      )?.selfIllumination;
      if (
        source &&
        !parallaxMaterials?.materials[entry.name] &&
        !(
          lightmappedMaterials &&
          selectNativeLightmappedMaterial(entry, lightmappedMaterials.materials)
        )
      )
        applySourceSelfIllumination(entry, source);
    }
  });
  nativeFoliage?.applyShadowPolicy();
  nativeClutter?.applyShadowPolicy();
  if (nativeMaterials) applyNativeStaticOverlays(asset.scene, nativeMaterials.materials);
  bindNativeMaterialAliases(
    environmentMaterials?.materials,
    breakableData.materialAliases?.environment,
  );
  bindNativeMaterialAliases(complexMaterials?.materials, breakableData.materialAliases?.complex);
  bindNativeMaterialAliases(legacyMaterials?.materials, breakableData.materialAliases?.legacy);
  bindNativeMaterialAliases(glassMaterials?.materials, breakableData.materialAliases?.glass);
  const complexPasses = [];
  if (complexMaterials) complexPasses.push(applyNativeMapComplex(asset.scene, complexMaterials));
  if (specialComplexMaterials)
    complexPasses.push(applyNativeMapComplex(asset.scene, specialComplexMaterials));
  const nativeCoverage = combineNativeCoverage([
    nativeFoliage,
    nativeClutter,
    complexPasses.length ? ownNativeCoverage(renderer, resources, complexPasses) : undefined,
  ]);
  if (legacyMaterials) applyNativeMapLegacy(asset.scene, legacyMaterials);
  if (lightmappedMaterials) {
    try {
      applyNativeMapLightmapped(asset.scene, lightmappedMaterials);
    } finally {
      // Sampler views created during apply stay owned even if later admission fails.
      for (const texture of lightmappedMaterials.textures.values()) resources.texture(texture);
    }
  }
  if (glassMaterials) applyNativeMapGlass(asset.scene, glassMaterials, { fog: nativeFog });
  const nativeWater = waterMaterials
    ? applyNativeMapWater(asset.scene, waterMaterials, (texture) => resources.texture(texture))
    : undefined;
  const environmentParameterField = performanceMap
    ? new NativeEnvironmentParameterField(
        gl.getParameter(gl.MAX_UNIFORM_BLOCK_SIZE) / 16,
        Math.max(1, Math.floor(gl.getParameter(gl.MAX_UNIFORM_BUFFER_BINDINGS) / 4)),
      )
    : undefined;
  if (environmentParameterField) resources.onDispose(() => environmentParameterField.dispose());
  if (environmentMaterials)
    applyNativeMapEnvironment(asset.scene, environmentMaterials, environmentParameterField);
  if (parallaxMaterials) applyNativeMapParallax(asset.scene, parallaxMaterials);
  if (nativeLayers) applyNativeMapLayers(asset.scene, nativeLayers);
  if (lighting) applySourceMapLighting(asset.scene, lighting);
  else {
    // Cache architecture shadows, but refresh moving actors in a separate atlas.
    // This helper contains no Dust II atlas/probe data.
    const materials = new Set<T.Material>();
    asset.scene.traverse((object) => {
      if (object instanceof T.Mesh)
        for (const material of Array.isArray(object.material) ? object.material : [object.material])
          materials.add(material);
    });
    for (const material of materials) {
      const compile = material.onBeforeCompile.bind(material);
      const key = material.customProgramCacheKey();
      material.onBeforeCompile = (shader, renderer) => {
        compile(shader, renderer);
        applySourceSunShadows(shader);
      };
      material.customProgramCacheKey = () => `${key}:native-map-moving-shadows`;
      material.needsUpdate = true;
    }
  }
  if (nativeLighting) applyNativeMapLighting(asset.scene, nativeLighting);
  if (nativeProbes) applyNativeMapProbes(asset.scene, nativeProbes);
  const movingRenderNames = [
    ...breakableData.breakables.flatMap((part) => [
      ...part.renderNames,
      ...(part.pieces ?? []).flatMap((piece) => piece.renderNames),
    ]),
    ...(breakableData.enabledRemainders ?? []).flatMap((part) => part.renderNames),
  ];
  if (nativeReflections?.volumes.some((volume) => volume.worldToLocal))
    await prepareNativeMapReflections(
      asset.scene,
      nativeReflections,
      doorData.doors,
      movingRenderNames,
      {
        instances: nativeClutter?.instances,
        sharedField: performanceMap,
      },
    );
  if (nativeFog) applyNativeMapFog(asset.scene, nativeFog);
  if (grade) gradeNativeMapColors(asset.scene);
  const localLightAdmission = nativeLocalLights
    ? applyNativeMapLocalLights(asset.scene, nativeLocalLights)
    : undefined;
  if (nativeProbes?.uniformsGroup || environmentParameterField)
    asset.scene.traverse((object) => {
      if (!(object instanceof T.Mesh)) return;
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        if (nativeProbes?.uniformsGroup && material.userData.nativeBakedVisibility === "probe")
          bindSourceProbeField(material, nativeProbes);
        environmentParameterField?.attach(material);
      }
    });
  // Lighting/reflection adapters clone color materials. Retain any earlier
  // shadow variants, then bind the final material's own instance/tint state.
  resources.capture(asset.scene);
  asset.scene.traverse((object) => {
    if (object instanceof T.Mesh) installSourceShadowDepth(object);
  });
  // The imported architecture never moves; skip its per-frame matrix updates.
  asset.scene.traverse((object) => {
    object.matrixAutoUpdate = false;
    object.matrixWorldAutoUpdate = false;
  });
  bindBreakablePhysics(physics.scene, breakableData.breakables, breakableData.enabledRemainders);
  const doorPhysics = bindDoorPhysics(physics.scene, doorData.doors);
  const { collision, grenadeCollision } = dustCollision(physics.scene);
  navigation.bindCollision(collision);
  const doors = new DoorWorld(collision, doorData.doors, doorPhysics);
  const breakables = new BreakableWorld(collision, breakableData.breakables);
  const breakableView = new NativeMapBreakableView(
    root,
    asset.scene,
    foliageVisibility?.manifest ?? breakableData,
    collision,
  );
  const ball = new WorldBall(root, collision, id === "dust2" || !!data.worldBallOrigin);
  physicsResources.dispose();
  const proxy = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial());
  proxy.raycast = (raycaster, hits) => {
    const far = Math.min(raycaster.far, 250);
    hits.push(
      ...collision
        .intersections(raycaster.ray, far)
        .filter((hit) => hit.distance >= raycaster.near),
    );
  };
  // Compatibility fill for unregistered transient objects. Native map materials
  // and registered actors replace diffuse fill with their baked atlas/probe data.
  const ambient = config.ambient;
  const bounce = ambient
    ? new T.Color(ambient.groundColor)
    : new T.Color(0x979797).multiplyScalar(1.7);
  root.add(new T.HemisphereLight(ambient?.skyColor ?? 0xd3e2f8, bounce, ambient?.intensity ?? 2.4));
  // CT fixtures 20086/20088 are directlight=1 without baked-shadow indices:
  // their direct light and bounce are already in the native atlases/probes.
  // Source direct diffuse omits Lambert's 1/pi; Three.js includes it.
  const sun = new T.DirectionalLight(config.sun.color, config.sun.intensity);
  sun.target.position.set(0, 0, -30);
  // Source pitch/yaw 50/43 degrees, Z-up inches -> Three.js Y-up meters.
  const pitch = T.MathUtils.degToRad(config.sun.pitch),
    yaw = T.MathUtils.degToRad(config.sun.yaw);
  sun.position.set(
    -Math.cos(pitch) * Math.cos(yaw),
    Math.sin(pitch),
    Math.cos(pitch) * Math.sin(yaw),
  );
  sun.position.multiplyScalar(100).add(sun.target.position);
  sun.castShadow = true;
  // Imported architecture is static; retain its shadow map between frames.
  sun.shadow.autoUpdate = false;
  sun.shadow.needsUpdate = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, {
    left: -90,
    right: 90,
    top: 90,
    bottom: -90,
    near: 1,
    far: 220,
  });
  sun.shadow.bias = -0.0001;
  sun.shadow.normalBias = 0.025;
  root.add(sun, sun.target);
  root.updateMatrixWorld(true);
  fitSourceSunShadow(sun, navigation.areas, asset.scene);
  const dynamicSun = addSourceDynamicSun(root, sun, asset.scene);
  const doorView = new NativeMapDoorView(asset.scene, doorData.doors);
  doorView.sync(doors.states);
  const visibilityData = await visibilityLoad;
  const visibility = visibilityData
    ? MapVisibility.create(visibilityData, asset.scene, navigation, [
        ...doorView.objects(),
        ...breakableView.objects(),
      ])
    : undefined;
  resources.capture(asset.scene);
  resources.capture(proxy);
  resources.capture(sun);
  resources.capture(dynamicSun);
  if (ball.mesh) resources.capture(ball.mesh);
  if (mapSky && !nativeSky) resources.capture(mapSky);
  resources.onDispose(() => {
    breakableView.clearDebris();
    if (ball.mesh) disposeActorLighting(ball.mesh);
    root.removeFromParent();
    root.clear();
  });
  root.visible = false;
  scene.add(root);
  resources.onDispose(retainImportedSceneryMatrices(asset.scene));
  if (mapSky && sourceLighting) bindSourceSky(scene, mapSky, root);
  const frameComposite =
    config.frameComposition === "linear-hdr" && grade
      ? new NativeWorldFrameComposite(
          renderer,
          grade,
          renderer.getContext().getContextAttributes()?.antialias ? 4 : 0,
        )
      : undefined;
  if (frameComposite) resources.onDispose(() => frameComposite.dispose());
  return {
    id,
    config,
    triggers: data.triggers,
    ladders: data.ladders,
    sourceLighting,
    nativeProbes,
    nativeReflections,
    nativeParallaxSamplerBudget,
    grade,
    root,
    scenery: asset.scene,
    ball,
    walls: [] as Wall[],
    solids: [proxy],
    collision,
    grenadeCollision,
    navigation,
    sky,
    skybox: mapSky,
    nativeSky,
    nativeEffects,
    nativeWater,
    nativeEnvironment: environmentMaterials,
    nativeFog,
    nativeFoliage,
    nativeCoverage,
    nativeLocalLights,
    nativeCables,
    localLightAdmission,
    frameComposite,
    breakables,
    doors,
    doorDefinitions: doorData.doors,
    doorPhysics,
    doorView,
    breakableView,
    visibility,
    sun,
    bombDamage,
    releaseGpuTextures: (retainArrays = false) => {
      resources.releaseGpuTextures(renderer, retainArrays);
      nativeSky?.releaseGpuTextures(retainArrays);
    },
    dispose: () => resources.dispose(),
  };
}


/** Load the three imported GLBs with collision and a runtime NAV grid derived
 * from their actual upward-facing geometry. Multiplayer remains on native maps
 * until the matching authoritative server assets are supplied. */
async function buildImportedGlbMap(
  scene: T.Scene,
  renderer: T.WebGLRenderer,
  id: MapId,
  resources: MapResources,
): Promise<Awaited<ReturnType<typeof buildNativeMap>>> {
  const importedId = id as "assault" | "italy" | "office";
  const file = {
    assault: "cs_assault_with_real_light.glb",
    italy: "cs_italy_with_real_light.glb",
    office: "cs_office_with_real_light.glb",
  }[importedId];
  const gltf = await loadModel("/models/maps/" + file, 1);
  const root = new T.Group();
  root.name = MAPS[id].name + " imported GLB map";
  root.userData.isMapRoot = true;
  root.add(gltf.scene);
  // Register imported model resources before any derived NAV/collision work can fail.
  resources.capture(root);
  resources.onDispose(() => root.removeFromParent());
  gltf.scene.updateMatrixWorld(true);

  const bounds = new T.Box3().setFromObject(gltf.scene);
  if (
    bounds.isEmpty() ||
    !Number.isFinite(
      bounds.min.x + bounds.min.y + bounds.min.z + bounds.max.x + bounds.max.y + bounds.max.z,
    )
  )
    throw new Error(MAPS[id].name + " GLB has no usable scene bounds");

  const solidPositions: number[] = [];
  const walkablePositions: number[] = [];
  const a = new T.Vector3();
  const b = new T.Vector3();
  const c = new T.Vector3();
  const ab = new T.Vector3();
  const ac = new T.Vector3();
  const normal = new T.Vector3();
  const addTriangle = (target: number[], p: T.Vector3, q: T.Vector3, r: T.Vector3) => {
    target.push(p.x, p.y, p.z, q.x, q.y, q.z, r.x, r.y, r.z);
  };

  gltf.scene.traverse((object) => {
    if (!(object instanceof T.Mesh)) return;
    const position = object.geometry.getAttribute("position");
    if (!position) return;
    const index = object.geometry.index;
    const count = index ? index.count : position.count;
    object.updateWorldMatrix(true, false);
    for (let offset = 0; offset + 2 < count; offset += 3) {
      const ia = index ? index.getX(offset) : offset;
      const ib = index ? index.getX(offset + 1) : offset + 1;
      const ic = index ? index.getX(offset + 2) : offset + 2;
      a.fromBufferAttribute(position, ia).applyMatrix4(object.matrixWorld);
      b.fromBufferAttribute(position, ib).applyMatrix4(object.matrixWorld);
      c.fromBufferAttribute(position, ic).applyMatrix4(object.matrixWorld);
      ab.subVectors(b, a);
      ac.subVectors(c, a);
      normal.crossVectors(ab, ac);
      const length = normal.length();
      if (length < 1e-8) continue;
      normal.multiplyScalar(1 / length);
      // Preserve every face for bullets, occlusion and overhead collision;
      // floor support uses the separate upward-only movement mesh.
      addTriangle(solidPositions, a, b, c);
      if (normal.y >= 0.65) addTriangle(walkablePositions, a, b, c);
    }
  });

  const makeCollisionMesh = (positions: number[], name: string) => {
    if (positions.length < 9) return undefined;
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    geometry.computeBoundingBox();
    const mesh = new T.Mesh(geometry, new T.MeshBasicMaterial({ visible: false }));
    mesh.name = name;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrixWorld(true);
    resources.capture(mesh);
    return mesh;
  };
  const solid = makeCollisionMesh(solidPositions, id + "_solid_collision");
  const walkable = makeCollisionMesh(walkablePositions, id + "_walkable_collision");
  if (!solid || !walkable)
    throw new Error(MAPS[id].name + " GLB has no usable solid and upward-facing walkable geometry");

  // The base collision mesh handles walls and shot intersections; the extra
  // upward-only mesh gives the movement solver unambiguous floor support.
  const collision = new MapCollision([solid], [walkable]);

  type ImportedNavArea = {
    id: number;
    flags: number;
    center: number[];
    rect: number[];
    corners: number[][];
    links: number[];
    cover: number[][];
    place: string;
  };
  const gridStep = 2.8;
  const minX = bounds.min.x + gridStep * 0.5;
  const maxX = bounds.max.x - gridStep * 0.5;
  const minZ = bounds.min.z + gridStep * 0.5;
  const maxZ = bounds.max.z - gridStep * 0.5;
  const columns = new Map<string, ImportedNavArea[]>();
  const areas: ImportedNavArea[] = [];
  let nextAreaId = 1;
  const maxLevels = 8;

  for (let xIndex = 0, x = minX; x <= maxX; xIndex++, x += gridStep) {
    for (let zIndex = 0, z = minZ; z <= maxZ; zIndex++, z += gridStep) {
      const cell: ImportedNavArea[] = [];
      let ceiling = bounds.max.y + 0.25;
      for (let level = 0; level < maxLevels && ceiling > bounds.min.y + 0.25; level++) {
        const floor = collision.floor(x, z, ceiling, bounds.min.y - 0.5);
        if (!Number.isFinite(floor) || floor < bounds.min.y - 0.25) break;
        if (
          floor <= bounds.max.y + 0.25 &&
          !collision.blocked(x, z, floor + 0.025, 0.27, 1.65)
        ) {
          const half = gridStep * 0.5;
          cell.push({
            id: nextAreaId++,
            flags: 0,
            center: [x, floor, z],
            rect: [x - half, z - half, x + half, z + half],
            corners: [
              [x - half, floor, z - half],
              [x + half, floor, z - half],
              [x + half, floor, z + half],
              [x - half, floor, z + half],
            ],
            links: [],
            cover: [],
            place: MAPS[id].name.toUpperCase(),
          });
        }
        ceiling = floor - 0.65;
      }
      if (cell.length) columns.set(xIndex + ":" + zIndex, cell);
      areas.push(...cell);
    }
  }

  if (areas.length < 2)
    throw new Error(MAPS[id].name + " GLB did not yield enough walkable navigation samples");

  const lineFrom = new T.Vector3();
  const lineTo = new T.Vector3();
  const maxStepHeight = 0.62;
  for (const [key, cell] of columns) {
    const indices = key.split(":").map(Number);
    const xIndex = indices[0];
    const zIndex = indices[1];
    for (const direction of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const neighbours = columns.get((xIndex + direction[0]) + ":" + (zIndex + direction[1]));
      if (!neighbours) continue;
      for (const area of cell) {
        let best: ImportedNavArea | undefined;
        let bestDelta = Infinity;
        for (const candidate of neighbours) {
          const delta = Math.abs(candidate.center[1] - area.center[1]);
          if (delta > maxStepHeight || delta >= bestDelta) continue;
          lineFrom.set(area.center[0], area.center[1] + 0.9, area.center[2]);
          lineTo.set(candidate.center[0], candidate.center[1] + 0.9, candidate.center[2]);
          if (!collision.visible(lineFrom, lineTo)) continue;
          best = candidate;
          bestDelta = delta;
        }
        if (best && !area.links.includes(best.id)) area.links.push(best.id);
      }
    }
  }

  // Exclude isolated rooftops and props from navigation and spawn selection.
  const byId = new Map(areas.map((area) => [area.id, area]));
  const visited = new Set<number>();
  let component: ImportedNavArea[] = [];
  for (const start of areas) {
    if (visited.has(start.id)) continue;
    const found: ImportedNavArea[] = [];
    const queue = [start];
    visited.add(start.id);
    for (let cursor = 0; cursor < queue.length; cursor++) {
      const current = queue[cursor];
      found.push(current);
      for (const link of current.links) {
        const next = byId.get(link);
        if (next && !visited.has(next.id)) {
          visited.add(next.id);
          queue.push(next);
        }
      }
    }
    if (found.length > component.length) component = found;
  }
  if (component.length < 2)
    throw new Error(MAPS[id].name + " GLB walkable geometry has no connected navigation route");
  const componentIds = new Set(component.map((area) => area.id));
  const playableAreas = component.map((area) => ({
    ...area,
    links: area.links.filter((link) => componentIds.has(link)),
  }));

  const extreme = (axis: number, sign: number) =>
    playableAreas.reduce((best, current) =>
      (current.center[axis] - best.center[axis]) * sign > 0 ? current : best,
    playableAreas[0]);
  const candidates = [extreme(0, -1), extreme(0, 1), extreme(2, -1), extreme(2, 1)];
  let spawnA = candidates[0];
  let spawnB = candidates[1];
  let farthest = -1;
  for (let i = 0; i < candidates.length; i++)
    for (let j = i + 1; j < candidates.length; j++) {
      const dx = candidates[i].center[0] - candidates[j].center[0];
      const dz = candidates[i].center[2] - candidates[j].center[2];
      const distance = dx * dx + dz * dz;
      if (distance > farthest) {
        farthest = distance;
        spawnA = candidates[i];
        spawnB = candidates[j];
      }
    }
  if (farthest < 36)
    throw new Error(MAPS[id].name + " GLB does not provide two separated team-spawn regions");

  const spawnPoints = (seed: ImportedNavArea) => {
    const ordered = [...playableAreas].sort((left, right) => {
      const lx = left.center[0] - seed.center[0];
      const lz = left.center[2] - seed.center[2];
      const rx = right.center[0] - seed.center[0];
      const rz = right.center[2] - seed.center[2];
      return lx * lx + lz * lz - (rx * rx + rz * rz);
    });
    const picked: number[][] = [];
    for (const area of ordered) {
      if (
        picked.every((point) => {
          const dx = point[0] - area.center[0];
          const dz = point[2] - area.center[2];
          return dx * dx + dz * dz >= 2.25;
        })
      )
        picked.push([...area.center]);
      if (picked.length === 5) break;
    }
    while (picked.length < 5) picked.push([...seed.center]);
    return picked;
  };
  const yawToward = (from: number[], to: number[]) =>
    Math.atan2(to[0] - from[0], to[2] - from[2]);
  const spawns = { ct: spawnPoints(spawnA), t: spawnPoints(spawnB) };
  const spawnAngles = {
    ct: spawns.ct.map(() => yawToward(spawnA.center, spawnB.center)),
    t: spawns.t.map(() => yawToward(spawnB.center, spawnA.center)),
  };
  const navigationData: MapNavigation = {
    mapId: id,
    areas: playableAreas,
    spawns,
    spawnAngles,
    sites: [[...spawnA.center], [...spawnB.center]],
    bounds: [bounds.min.x, bounds.min.z, bounds.max.x, bounds.max.z],
    polygons: true,
    ladders: [],
  };
  const navigation = new Navigation(navigationData, collision);

  const config: NativeMapConfig = {
    sun: { pitch: 45, yaw: 35, color: 0xffead1, intensity: 2 },
    fog: { color: 0x657785, near: 90, far: 220 },
    backgroundIntensity: 0.85,
    environmentIntensity: 0.25,
    ambient: { skyColor: 0xc8d6e2, groundColor: 0x58636a, intensity: 1.6 },
  };
  const skyMaterial = new T.MeshBasicMaterial({
    color: 0x667d8c,
    side: T.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skybox = new T.Mesh(new T.SphereGeometry(180, 32, 16), skyMaterial);
  skybox.name = id + " imported sky";
  skybox.frustumCulled = false;
  skybox.renderOrder = -1000;
  skybox.onBeforeRender = (_renderer, _scene, camera) => {
    skybox.position.setFromMatrixPosition(camera.matrixWorld);
    skybox.updateMatrixWorld(true);
  };
  root.add(skybox);
  const hemisphere = new T.HemisphereLight(
    config.ambient!.skyColor,
    config.ambient!.groundColor,
    config.ambient!.intensity,
  );
  const sun = new T.DirectionalLight(config.sun.color, config.sun.intensity);
  sun.position.set(-0.45, 0.82, 0.35).normalize().multiplyScalar(110);
  sun.target.position.set(0, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 240;
  sun.shadow.camera.left = -90;
  sun.shadow.camera.right = 90;
  sun.shadow.camera.top = 90;
  sun.shadow.camera.bottom = -90;
  sun.shadow.bias = -0.0001;
  sun.shadow.normalBias = 0.02;
  root.add(hemisphere, sun, sun.target);

  const breakables = new BreakableWorld(collision, []);
  const doors = new DoorWorld(collision, [], []);
  const breakableView = new NativeMapBreakableView(
    root,
    gltf.scene,
    { version: 1, mapId: id, breakables: [] },
    collision,
  );
  const doorView = new NativeMapDoorView(gltf.scene, []);
  const ball = new WorldBall(root, collision, false);
  const solids: T.Mesh[] = [];
  gltf.scene.traverse((object) => {
    if (object instanceof T.Mesh) solids.push(object);
  });
  resources.capture(root);
  scene.add(root);
  root.visible = false;

  return {
    id,
    config,
    triggers: undefined,
    ladders: [],
    sourceLighting: false,
    nativeProbes: undefined,
    nativeReflections: undefined,
    nativeParallaxSamplerBudget: undefined,
    grade: undefined,
    root,
    scenery: gltf.scene,
    ball,
    walls: [] as Wall[],
    solids,
    collision,
    grenadeCollision: collision,
    navigation,
    sky: undefined as unknown as T.Texture,
    skybox,
    nativeSky: undefined,
    nativeEffects: undefined,
    nativeWater: undefined,
    nativeEnvironment: undefined,
    nativeFog: undefined,
    nativeFoliage: undefined,
    nativeCoverage: undefined,
    nativeLocalLights: undefined,
    nativeCables: undefined,
    localLightAdmission: undefined,
    frameComposite: undefined,
    breakables,
    doors,
    doorDefinitions: [],
    doorPhysics: [],
    doorView,
    breakableView,
    visibility: undefined,
    sun,
    bombDamage: undefined,
    releaseGpuTextures: (retainArrays = false) =>
      resources.releaseGpuTextures(renderer, retainArrays),
    dispose: () => resources.dispose(),
  } as Awaited<ReturnType<typeof buildNativeMap>>;
}
