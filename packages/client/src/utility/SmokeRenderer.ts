import * as THREE from 'three';
import { SMOKE_CELL_RADIUS, smokeCellDensity } from '@garam/shared';

export function smokeSampleBudget(clouds: number, lowQuality: boolean): number {
  return clouds > 8 ? 1 : clouds > 4 || lowQuality ? 2 : 4;
}

/**
 * Single-draw instanced volumetric raymarched smoke cloud ported cleanly for WebGL2
 * from 3kh0/cs2go SmokeRenderer.
 *
 * Uses DoubleSide analytical sphere ray-marching with front/back face inside/outside
 * discard so stepping inside a smoke cloud never pops or exposes hollow geometry.
 */
export class SmokeRenderer {
  public readonly material: THREE.ShaderMaterial;
  public readonly batch: THREE.InstancedMesh;
  public readonly densities: THREE.InstancedBufferAttribute;
  public readonly geometry: THREE.BufferGeometry;

  constructor(cells: THREE.Vector3[], baseSphereGeometry: THREE.BufferGeometry) {
    this.geometry = baseSphereGeometry.clone();
    this.densities = new THREE.InstancedBufferAttribute(
      new Float32Array(cells.length).fill(1),
      1
    );
    this.densities.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('smokeDensity', this.densities);

    const minGround =
      cells.length > 0 ? Math.min(...cells.map((c) => c.y)) - 0.3 : 0;

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      forceSinglePass: true,
      side: THREE.DoubleSide,
      uniforms: {
        age: { value: 0 },
        samples: { value: 4 },
        useDepth: { value: false },
        sceneDepth: { value: null },
        resolution: { value: new THREE.Vector2(1, 1) },
        viewportOrigin: { value: new THREE.Vector2() },
        inverseProjection: { value: new THREE.Matrix4() },
        fade: { value: 0 },
        groundHeight: { value: minGround },
        sunDir: { value: new THREE.Vector3(0.45, 0.78, -0.43).normalize() },
        dynamicLightPos: { value: new THREE.Vector3() },
        dynamicLightColor: { value: new THREE.Vector3(1.0, 0.54, 0.20) },
        dynamicLightIntensity: { value: 0.0 },
      },
      vertexShader: `
        attribute float smokeDensity;
        varying vec3 worldExit;
        varying vec3 center;
        varying float density;
        void main() {
          vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
          worldExit = world.xyz;
          center = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          density = smokeDensity;
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: `
        uniform float age;
        uniform float samples;
        uniform float fade;
        uniform float groundHeight;
        uniform vec3 sunDir;
        uniform vec3 dynamicLightPos;
        uniform vec3 dynamicLightColor;
        uniform float dynamicLightIntensity;
        uniform bool useDepth;
        uniform sampler2D sceneDepth;
        uniform vec2 resolution;
        uniform vec2 viewportOrigin;
        uniform mat4 inverseProjection;
        varying vec3 worldExit;
        varying vec3 center;
        varying float density;

        float hash(vec3 p) {
          p = fract(p * 0.1031);
          p += dot(p, p.yzx + 33.33);
          return fract((p.x + p.y) * p.z);
        }

        float noise(vec3 p) {
          vec3 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x),
                mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
                mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
            f.z
          );
        }

        void main() {
          if (density * fade < 0.001) discard;
          vec3 ray = normalize(worldExit - cameraPosition);
          vec3 offset = cameraPosition - center;
          float rSq = ${SMOKE_CELL_RADIUS.toFixed(4)} * ${SMOKE_CELL_RADIUS.toFixed(4)};
          bool inside = dot(offset, offset) < rSq;
          if (gl_FrontFacing == inside) discard;
          float b = dot(offset, ray);
          float discriminant = b * b - dot(offset, offset) + rSq;
          if (discriminant <= 0.0) discard;
          float root = sqrt(discriminant);
          float enter = max(0.0, -b - root);
          float leave = -b + root;
          if (useDepth) {
            vec2 uv = (gl_FragCoord.xy - viewportOrigin) / resolution;
            float depth = texture2D(sceneDepth, uv).x;
            vec4 viewPoint = inverseProjection * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
            leave = min(leave, length(viewPoint.xyz / viewPoint.w));
          } else if (ray.y < -0.0001) {
            leave = min(leave, (groundHeight - cameraPosition.y) / ray.y);
          }
          if (leave <= enter) discard;
          float stride = max(0.0, leave - enter) / samples;
          float optical = 0.0;
          float illumination = 0.0;
          vec3 dynGlow = vec3(0.0);
          for (int i = 0; i < 4; i++) {
            if (float(i) >= samples) break;
            vec3 p = cameraPosition + ray * (enter + (float(i) + 0.5) * stride);
            vec3 local = p - center;
            float edge = 1.0 - smoothstep(0.45, ${SMOKE_CELL_RADIUS.toFixed(2)}, length(local));
            float turbulent = noise(p * 2.7 + vec3(age * 0.075, -age * 0.12, age * 0.04));
            float d = edge * (0.45 + turbulent * 0.85);
            optical += d * stride;
            float sunScatter = 0.52 + 0.48 * clamp(dot(normalize(local + vec3(0.0, 0.35, 0.0)), sunDir), -1.0, 1.0);
            illumination += d * stride * (0.58 + sunScatter * 0.36 + local.y * 0.10 + turbulent * 0.18);
            if (dynamicLightIntensity > 0.01) {
              float distToLight = length(dynamicLightPos - p);
              float atten = dynamicLightIntensity / (1.0 + distToLight * distToLight * 0.24);
              dynGlow += dynamicLightColor * atten * d * stride * 0.55;
            }
          }
          float alpha = 1.0 - exp(-optical * density * fade * 2.7);
          if (alpha < 0.004) discard;
          float litFactor = illumination / max(optical, 0.001);
          vec3 baseAlbedo = mix(vec3(0.60, 0.63, 0.67), vec3(0.83, 0.81, 0.77), clamp(litFactor - 0.35, 0.0, 1.0));
          vec3 tint = baseAlbedo * litFactor + dynGlow / max(optical, 0.05);
          gl_FragColor = vec4(tint, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    this.batch = new THREE.InstancedMesh(this.geometry, this.material, cells.length);
    const matrix = new THREE.Matrix4();
    cells.forEach((cell, i) => {
      matrix.makeTranslation(cell.x, cell.y, cell.z);
      this.batch.setMatrixAt(i, matrix);
    });
    this.batch.instanceMatrix.needsUpdate = true;
    this.batch.computeBoundingSphere();
  }

  public update(
    age: number,
    fade: number,
    clockSec: number,
    holesUntilSec: Float32Array,
    clearedDeltaSec: number,
    samples = 4
  ): void {
    this.material.uniforms.age.value = age;
    this.material.uniforms.samples.value = samples;
    this.material.uniforms.fade.value = fade;
    let changed = false;
    for (let i = 0; i < this.densities.count; i++) {
      const density = smokeCellDensity(clockSec, holesUntilSec[i] ?? 0, clearedDeltaSec);
      if (Math.abs(this.densities.getX(i) - density) > 0.0001) {
        this.densities.setX(i, density);
        changed = true;
      }
    }
    if (changed) {
      this.densities.needsUpdate = true;
    }
    this.batch.visible = fade > 0 && clearedDeltaSec <= 0;
  }

  public setDynamicLight(pos: THREE.Vector3 | null, intensity: number, r = 1.0, g = 0.54, b = 0.20): void {
    if (!pos || intensity <= 0.005) {
      this.material.uniforms.dynamicLightIntensity.value = 0.0;
      return;
    }
    (this.material.uniforms.dynamicLightPos.value as THREE.Vector3).copy(pos);
    (this.material.uniforms.dynamicLightColor.value as THREE.Vector3).set(r, g, b);
    this.material.uniforms.dynamicLightIntensity.value = intensity;
  }

  public useSceneDepth(
    texture: THREE.DepthTexture,
    size: THREE.Vector2,
    inverseProjection: THREE.Matrix4,
    viewport: THREE.Vector4
  ): void {
    this.material.uniforms.useDepth.value = true;
    this.material.uniforms.sceneDepth.value = texture;
    this.material.uniforms.resolution.value.copy(size);
    this.material.uniforms.viewportOrigin.value.set(viewport.x, viewport.y);
    this.material.uniforms.inverseProjection.value.copy(inverseProjection);
    this.material.depthTest = false;
  }

  public clearSceneDepth(): void {
    this.material.uniforms.useDepth.value = false;
    this.material.uniforms.sceneDepth.value = null;
    this.material.depthTest = true;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.batch.dispose();
  }
}
