import { expect, test } from "vitest";
import * as T from "three";
import {
  prepareShadersBounded,
  finishPreparedPrograms,
  finishGpuTextureRelease,
  preparedTextures,
  prepareTexturesBounded,
} from "./shader-preparation";
function fixture(parallel = true, adapter = "Hardware GPU") {
  const scene = new T.Scene(),
    parent = new T.Group();
  scene.add(parent);
  const meshes = Array.from(
    { length: 3 },
    () => new T.Mesh(new T.BoxGeometry(), new T.MeshBasicMaterial()),
  );
  parent.add(...meshes);
  meshes[1]!.visible = false;
  const detached = new T.Mesh(new T.BoxGeometry(), new T.MeshBasicMaterial());
  const target = new EventTarget(),
    seen: T.Object3D[] = [],
    targets: T.Scene[] = [];
  let lost = false,
    ready = true,
    linked = true,
    uniforms = 0,
    links = 0,
    scoped = false;
  const programs: T.WebGLProgram[] = [],
    props = new Map<T.Material, { currentProgram: T.WebGLProgram }>();
  const gl = {
    LINK_STATUS: 1,
    isContextLost: () => lost,
    getExtension: () => null,
    getParameter: () => adapter,
    getContextAttributes: () => null,
    getProgramParameter: () => {
      links++;
      return linked;
    },
    getProgramInfoLog: () =>
      "FRAGMENT shader texture image units count exceeds MAX_TEXTURE_IMAGE_UNITS(16)",
  };
  const renderer = {
    domElement: target,
    getContext: () => gl,
    info: { programs },
    extensions: { has: () => parallel },
    properties: { get: (material: T.Material) => props.get(material) ?? {} },
    compile(root: T.Object3D, _camera: T.Camera, actual: T.Scene) {
      expect(scoped).toBe(true);
      targets.push(actual);
      const materials = new Set<T.Material>();
      root.traverseVisible((o) => expect(o).toBe(root)); // Real target owns lights, not facade.
      root.traverse((o) => {
        if (!(o instanceof T.Mesh)) return;
        seen.push(o);
        const material = o.material as T.Material;
        const program = {
          isReady: () => ready,
          program: {},
          getUniforms: () => {
            uniforms++;
          },
        } as unknown as T.WebGLProgram;
        materials.add(material);
        programs.push(program);
        props.set(material, { currentProgram: program });
      });
      return materials;
    },
  } as unknown as T.WebGLRenderer;
  const scope = (work: () => void) => {
    scoped = true;
    try {
      work();
    } finally {
      scoped = false;
    }
  };
  return {
    scene,
    parent,
    meshes,
    detached,
    renderer,
    seen,
    targets,
    scope,
    programs,
    state: () => ({ uniforms, links, scoped }),
    ready: (value: boolean) => {
      ready = value;
    },
    linked: (value: boolean) => {
      linked = value;
    },
    lose: () => {
      lost = true;
      target.dispatchEvent(new Event("webglcontextlost"));
    },
    restore: () => {
      lost = false;
      target.dispatchEvent(new Event("webglcontextrestored"));
    },
  };
}
test("deduplicates original hidden/detached objects, real target, topology; restores scope during every yield", async () => {
  const f = fixture(),
    before = [...f.parent.children];
  let ticks = 0;
  const timer = setInterval(() => {
    expect(f.state().scoped).toBe(false);
    ticks++;
  }, 0);
  try {
    await prepareShadersBounded(
      f.renderer,
      [f.scene, f.parent, f.detached],
      new T.Camera(),
      f.scene,
      { batchSize: 1, scope: f.scope },
    );
  } finally {
    clearInterval(timer);
  }
  expect(f.seen).toEqual([...f.meshes, f.detached]);
  expect(f.targets).toEqual(Array(4).fill(f.scene));
  expect(f.parent.children).toEqual(before);
  expect(f.detached.parent).toBeNull();
  expect(f.meshes[1]!.visible).toBe(false);
  expect(f.state().uniforms).toBe(4);
  expect(ticks).toBeGreaterThan(0);
});
test.each(["ANGLE SwiftShader", "Hardware GPU", ""])(
  "preparation defers software GPU allocations but retains guards (%s)",
  async (adapter) => {
    const f = fixture(true, adapter);
    const texture = new T.DataTexture(new Uint8Array([17, 41, 83, 255]), 1, 1);
    (f.meshes[0].material as T.MeshBasicMaterial).map = texture;
    const uploaded: T.Texture[] = [];
    f.renderer.initTexture = (value) => {
      uploaded.push(value);
    };
    await prepareShadersBounded(f.renderer, [f.scene], new T.Camera(), f.scene, { scope: f.scope });
    await prepareTexturesBounded(f.renderer, preparedTextures(f.renderer, [f.scene]));
    const deferred = adapter === "ANGLE SwiftShader";
    expect(f.programs.length).toBe(deferred ? 0 : 3);
    expect(uploaded).toEqual(deferred ? [] : [texture]);
    expect(texture.image.data).toEqual(new Uint8Array([17, 41, 83, 255]));
    expect(f.meshes[1].visible).toBe(false);
    if (!deferred) await finishGpuTextureRelease(f.renderer);

    const abort = new AbortController();
    abort.abort(new Error("cancel preparation"));
    await expect(
      prepareShadersBounded(f.renderer, [f.scene], new T.Camera(), f.scene, {
        signal: abort.signal,
      }),
    ).rejects.toThrow("cancel preparation");
    await expect(prepareTexturesBounded(f.renderer, [texture], abort.signal)).rejects.toThrow(
      "cancel preparation",
    );
    await expect(finishGpuTextureRelease(f.renderer, abort.signal)).rejects.toThrow(
      "cancel preparation",
    );
    f.lose();
    await expect(
      prepareShadersBounded(f.renderer, [f.scene], new T.Camera(), f.scene),
    ).rejects.toThrow("context lost");
    await expect(prepareTexturesBounded(f.renderer, [texture])).rejects.toThrow("context lost");
    await expect(finishGpuTextureRelease(f.renderer)).rejects.toThrow("context lost");
  },
);
test("failed links retain the driver cause without looking up uniforms or compiling another batch", async () => {
  const f = fixture();
  f.linked(false);
  await expect(
    prepareShadersBounded(f.renderer, [f.scene], new T.Camera(), f.scene, {
      batchSize: 1,
      scope: f.scope,
    }),
  ).rejects.toMatchObject({
    message: "A graphics shader could not compile during preparation",
    cause: {
      programLog: "FRAGMENT shader texture image units count exceeds MAX_TEXTURE_IMAGE_UNITS(16)",
    },
  });
  expect(f.seen).toHaveLength(1);
  expect(f.state()).toEqual({ scoped: false, uniforms: 0, links: 1 });
  f.linked(true);
  await finishPreparedPrograms(f.renderer);
  expect(f.state()).toEqual({ scoped: false, uniforms: 1, links: 2 });
});
test.each([false, true])(
  "finished programs are reused only in their live context (parallel=%s)",
  async (parallel) => {
    const f = fixture(parallel);
    await prepareShadersBounded(f.renderer, [f.scene], new T.Camera(), f.scene, { scope: f.scope });
    await finishPreparedPrograms(f.renderer);
    expect(f.state()).toEqual({ scoped: false, uniforms: 3, links: 3 });
    const controller = new AbortController();
    controller.abort(new Error("cancel cached"));
    await expect(finishPreparedPrograms(f.renderer, f.programs, controller.signal)).rejects.toThrow(
      "cancel cached",
    );
    f.lose();
    await expect(finishPreparedPrograms(f.renderer)).rejects.toThrow("context lost");
    f.restore();
    f.linked(false);
    await expect(finishPreparedPrograms(f.renderer)).rejects.toThrow("could not compile");
    f.linked(true);
    await finishPreparedPrograms(f.renderer);
    expect(f.state().uniforms).toBe(6);
    f.programs.splice(0);
    await finishPreparedPrograms(f.renderer);
    expect(f.state().uniforms).toBe(6);
  },
);
test("without parallel compile status, link queries wait for a fence instead of blocking", async () => {
  const f = fixture(false);
  let polls = 0,
    deleted = 0;
  Object.assign(f.renderer.getContext(), {
    SYNC_GPU_COMMANDS_COMPLETE: 1,
    TIMEOUT_EXPIRED: 2,
    fenceSync: () => ({}),
    flush: () => {},
    clientWaitSync: () => {
      expect(f.state().links).toBe(0);
      return ++polls < 3 ? 2 : 3;
    },
    deleteSync: () => deleted++,
  });
  await prepareShadersBounded(f.renderer, [f.scene], new T.Camera(), f.scene, {
    batchSize: 3,
    scope: f.scope,
  });
  expect(polls).toBe(3);
  expect(deleted).toBe(1);
  expect(f.state().links).toBe(3);
});
test("a failed first uniform lookup is not recorded as successful preparation", async () => {
  const f = fixture();
  let lookups = 0;
  f.programs.push({
    isReady: () => true,
    program: {},
    getUniforms: () => {
      if (++lookups === 1) throw new Error("uniform setup failed");
    },
  } as unknown as T.WebGLProgram);
  await expect(finishPreparedPrograms(f.renderer)).rejects.toThrow("uniform setup failed");
  await finishPreparedPrograms(f.renderer);
  await finishPreparedPrograms(f.renderer);
  expect(lookups).toBe(2);
  expect(f.state().links).toBe(2);
});
test("abort before compilation and during pending link stops subsequent batches without blocking uniform lookup", async () => {
  const f = fixture(),
    controller = new AbortController();
  controller.abort(new Error("cancel before"));
  await expect(
    prepareShadersBounded(f.renderer, [f.scene], new T.Camera(), f.scene, {
      signal: controller.signal,
      scope: f.scope,
    }),
  ).rejects.toThrow("cancel before");
  expect(f.seen).toEqual([]);
  const live = new AbortController();
  f.ready(false);
  const work = prepareShadersBounded(f.renderer, [f.scene], new T.Camera(), f.scene, {
    signal: live.signal,
    batchSize: 1,
    scope: f.scope,
  });
  setTimeout(() => live.abort(new Error("cancel pending")), 0);
  await expect(work).rejects.toThrow("cancel pending");
  expect(f.seen).toHaveLength(1);
  expect(f.state()).toEqual({ scoped: false, uniforms: 0, links: 0 });
});
test("loss during polling rejects and leaves scoped state restored", async () => {
  const f = fixture();
  f.ready(false);
  const work = prepareShadersBounded(f.renderer, [f.scene], new T.Camera(), f.scene, {
    batchSize: 1,
    scope: f.scope,
  });
  setTimeout(f.lose, 0);
  await expect(work).rejects.toThrow("context lost");
  expect(f.seen).toHaveLength(1);
  expect(f.state().scoped).toBe(false);
});
test("disposed pending programs are dropped without querying their handles", async () => {
  const f = fixture();
  f.ready(false);
  f.programs.push({
    isReady: () => false,
    program: {},
    getUniforms: () => {
      throw new Error("disposed handle queried");
    },
  } as unknown as T.WebGLProgram);
  const work = finishPreparedPrograms(f.renderer);
  f.programs.splice(0);
  await work;
  expect(f.state().uniforms).toBe(0);
  expect(f.state().links).toBe(0);
});
test("deferred, duplicate and async scopes fail closed", async () => {
  for (const scope of [
    () => {},
    (work: () => void) => {
      work();
      work();
    },
    async (work: () => void) => {
      work();
    },
  ]) {
    const f = fixture();
    await expect(
      prepareShadersBounded(f.renderer, [f.scene], new T.Camera(), f.scene, {
        scope: (work) => {
          let result: unknown;
          f.scope(() => {
            result = scope(work);
          });
          return result as void;
        },
      }),
    ).rejects.toThrow("scope");
    expect(f.state().scoped).toBe(false);
  }
});

test("warms native compiled sampler bindings while leaving framebuffer attachments owned by their targets", async () => {
  const direct = new T.Texture(),
    native = new T.Texture(),
    array = new T.Texture();
  const target = new T.WebGLRenderTarget(1, 1);
  const material = new T.MeshStandardMaterial({ map: direct });
  const scene = new T.Scene();
  scene.add(new T.Mesh(new T.BoxGeometry(), material));
  const renderer = {
    properties: {
      get: () => ({
        uniforms: {
          native: { value: native },
          nested: { value: [{ map: array }, native, target.texture, new T.DepthTexture(1, 1)] },
        },
      }),
    },
    getContext: () => ({ isContextLost: () => false, getContextAttributes: () => null }),
    domElement: new EventTarget(),
    initTexture: (texture: T.Texture) => uploaded.push(texture),
  } as unknown as T.WebGLRenderer;
  const uploaded: T.Texture[] = [];
  await prepareTexturesBounded(renderer, preparedTextures(renderer, [scene]));
  expect(uploaded).toEqual([direct, native, array]);
  target.dispose();
});
test("texture upload batches yield to input and stop after cancellation", async () => {
  const signal = new AbortController();
  const uploaded: T.Texture[] = [];
  const textures = Array.from({ length: 32 }, () => new T.Texture());
  const renderer = {
    getContext: () => ({ isContextLost: () => false, getContextAttributes: () => null }),
    domElement: new EventTarget(),
    initTexture: (texture: T.Texture) => uploaded.push(texture),
  } as unknown as T.WebGLRenderer;
  const pending = prepareTexturesBounded(renderer, textures, signal.signal);
  signal.abort(new Error("cancel upload"));
  await expect(pending).rejects.toThrow("cancel upload");
  expect(uploaded.length).toBeGreaterThan(0);
  expect(uploaded.length).toBeLessThan(textures.length);
});
