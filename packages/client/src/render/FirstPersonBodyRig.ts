import * as THREE from 'three';

export interface FirstPersonBodyPose {
  feetX: number;
  feetY: number;
  feetZ: number;
  yaw: number;
  pitch: number;
  isCrouching: boolean;
  isGrounded: boolean;
  horizontalSpeed: number;
  distanceTraveled: number;
  faction: 'Vanguard' | 'Syndicate';
  visible: boolean;
}

/**
 * Counter-Strike 2 First-Person Lower Body (Legs & Boots) + World Self-Shadow Rig.
 *
 * - Renders articulated tactical thighs, knee pads, shins, and combat boots in `worldScene`
 *   offset slightly behind the camera plane so looking down (`pitch < -0.35 rad`) reveals
 *   authentic grounded legs without ever intruding on forward horizontal sightlines.
 * - Includes a zero-colorWrite (`colorWrite: false, depthWrite: false, castShadow: true`)
 *   upper torso + helmet + rifle shadow caster so directional sunlight casts the local
 *   operator's real 1.80m silhouette onto walls and floors around corners, matching CS2.
 */
export class FirstPersonBodyRig {
  public readonly root: THREE.Group;
  private readonly leftHip: THREE.Group;
  private readonly rightHip: THREE.Group;
  private readonly leftKnee: THREE.Group;
  private readonly rightKnee: THREE.Group;
  private readonly upperShadowCaster: THREE.Group;

  private readonly trouserMat: THREE.MeshStandardMaterial;
  private readonly bootMat: THREE.MeshStandardMaterial;
  private readonly padMat: THREE.MeshStandardMaterial;
  private readonly shadowOnlyMat: THREE.MeshBasicMaterial;
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];

  private currentFaction: 'Vanguard' | 'Syndicate' | null = null;

  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'first_person_body_rig';
    this.root.userData.ignoreBulletRaycast = true;

    this.trouserMat = new THREE.MeshStandardMaterial({
      color: 0x2f3b4c,
      roughness: 0.82,
      metalness: 0.06,
    });
    this.padMat = new THREE.MeshStandardMaterial({
      color: 0x1d2229,
      roughness: 0.55,
      metalness: 0.22,
    });
    this.bootMat = new THREE.MeshStandardMaterial({
      color: 0x17191d,
      roughness: 0.68,
      metalness: 0.14,
    });
    this.shadowOnlyMat = new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: false,
    });

    const thighGeo = new THREE.CapsuleGeometry(0.088, 0.28, 6, 10);
    const kneePadGeo = new THREE.BoxGeometry(0.13, 0.11, 0.09);
    const shinGeo = new THREE.CapsuleGeometry(0.074, 0.30, 6, 10);
    const bootGeo = new THREE.BoxGeometry(0.125, 0.095, 0.25);
    const torsoShadowGeo = new THREE.CapsuleGeometry(0.19, 0.44, 6, 10);
    const headShadowGeo = new THREE.SphereGeometry(0.125, 10, 8);
    const rifleShadowGeo = new THREE.BoxGeometry(0.07, 0.12, 0.68);
    this.ownedGeometries.push(
      thighGeo,
      kneePadGeo,
      shinGeo,
      bootGeo,
      torsoShadowGeo,
      headShadowGeo,
      rifleShadowGeo
    );

    const buildLeg = (side: -1 | 1): { hip: THREE.Group; knee: THREE.Group } => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.125, 0.88, 0.16);

      const thigh = new THREE.Mesh(thighGeo, this.trouserMat);
      thigh.position.set(0, -0.19, 0);
      thigh.castShadow = true;
      thigh.receiveShadow = true;
      thigh.frustumCulled = false;
      thigh.userData.ignoreBulletRaycast = true;
      hip.add(thigh);

      const knee = new THREE.Group();
      knee.position.set(0, -0.38, 0);

      const pad = new THREE.Mesh(kneePadGeo, this.padMat);
      pad.position.set(0, 0.0, -0.055);
      pad.castShadow = true;
      pad.receiveShadow = true;
      pad.frustumCulled = false;
      pad.userData.ignoreBulletRaycast = true;
      knee.add(pad);

      const shin = new THREE.Mesh(shinGeo, this.trouserMat);
      shin.position.set(0, -0.21, 0);
      shin.castShadow = true;
      shin.receiveShadow = true;
      shin.frustumCulled = false;
      shin.userData.ignoreBulletRaycast = true;
      knee.add(shin);

      const boot = new THREE.Mesh(bootGeo, this.bootMat);
      boot.position.set(0, -0.43, -0.05);
      boot.castShadow = true;
      boot.receiveShadow = true;
      boot.frustumCulled = false;
      boot.userData.ignoreBulletRaycast = true;
      knee.add(boot);

      hip.add(knee);
      return { hip, knee };
    };

    const left = buildLeg(-1);
    const right = buildLeg(1);
    this.leftHip = left.hip;
    this.leftKnee = left.knee;
    this.rightHip = right.hip;
    this.rightKnee = right.knee;
    this.root.add(this.leftHip, this.rightHip);

    // Shadow-only upper body + helmet + weapon silhouette caster (writes 0 color/depth to camera)
    this.upperShadowCaster = new THREE.Group();
    this.upperShadowCaster.position.set(0, 1.24, 0.08);

    const torso = new THREE.Mesh(torsoShadowGeo, this.shadowOnlyMat);
    torso.castShadow = true;
    torso.receiveShadow = false;
    torso.frustumCulled = false;
    torso.userData.ignoreBulletRaycast = true;

    const head = new THREE.Mesh(headShadowGeo, this.shadowOnlyMat);
    head.position.set(0, 0.41, -0.02);
    head.castShadow = true;
    head.receiveShadow = false;
    head.frustumCulled = false;
    head.userData.ignoreBulletRaycast = true;

    const rifle = new THREE.Mesh(rifleShadowGeo, this.shadowOnlyMat);
    rifle.position.set(0.14, 0.12, -0.32);
    rifle.castShadow = true;
    rifle.receiveShadow = false;
    rifle.frustumCulled = false;
    rifle.userData.ignoreBulletRaycast = true;

    this.upperShadowCaster.add(torso, head, rifle);
    this.root.add(this.upperShadowCaster);

    this.setFaction('Vanguard');
  }

  public setFaction(faction: 'Vanguard' | 'Syndicate'): void {
    if (this.currentFaction === faction) return;
    this.currentFaction = faction;
    if (faction === 'Syndicate') {
      this.trouserMat.color.setHex(0x5b513f);
      this.padMat.color.setHex(0x2b251e);
      this.bootMat.color.setHex(0x211b15);
    } else {
      this.trouserMat.color.setHex(0x2c3a4d);
      this.padMat.color.setHex(0x1b222c);
      this.bootMat.color.setHex(0x14171c);
    }
  }

  public update(pose: FirstPersonBodyPose): void {
    this.root.visible = pose.visible;
    if (!pose.visible) return;

    this.setFaction(pose.faction);
    this.root.position.set(pose.feetX, pose.feetY, pose.feetZ);
    this.root.rotation.set(0, pose.yaw, 0);

    const speedRatio = Math.min(1, pose.horizontalSpeed / 5.5);
    const phase = pose.distanceTraveled * 3.1;
    const swing = Math.sin(phase) * 0.42 * speedRatio;
    const kneeLift = Math.max(0, -Math.cos(phase)) * 0.35 * speedRatio;
    const kneeLiftOpp = Math.max(0, Math.cos(phase)) * 0.35 * speedRatio;

    const hipBaseY = pose.isCrouching ? 0.62 : 0.88;
    const crouchHipBend = pose.isCrouching ? 0.58 : !pose.isGrounded ? 0.28 : 0;
    const crouchKneeBend = pose.isCrouching ? -0.92 : !pose.isGrounded ? -0.45 : -0.06;

    // Retract hips slightly further back when looking level so FOV 100+ never clips waist
    const lookDownFactor = Math.max(0, Math.min(1, (-pose.pitch - 0.25) / 0.85));
    const hipBackZ = 0.24 - lookDownFactor * 0.10;

    this.leftHip.position.set(-0.125, hipBaseY, hipBackZ);
    this.rightHip.position.set(0.125, hipBaseY, hipBackZ);

    this.leftHip.rotation.x = crouchHipBend + swing;
    this.rightHip.rotation.x = crouchHipBend - swing;

    this.leftKnee.rotation.x = crouchKneeBend - kneeLift;
    this.rightKnee.rotation.x = crouchKneeBend - kneeLiftOpp;

    this.upperShadowCaster.position.set(0, pose.isCrouching ? 0.92 : 1.24, 0.08);
  }

  public isShadowOnlyCasterConfigured(): boolean {
    return (
      this.shadowOnlyMat.colorWrite === false &&
      this.shadowOnlyMat.depthWrite === false &&
      this.upperShadowCaster.children.every(
        (c) => c instanceof THREE.Mesh && c.castShadow === true
      )
    );
  }

  public dispose(): void {
    for (const geo of this.ownedGeometries) {
      geo.dispose();
    }
    this.ownedGeometries.length = 0;
    this.trouserMat.dispose();
    this.padMat.dispose();
    this.bootMat.dispose();
    this.shadowOnlyMat.dispose();
  }
}
