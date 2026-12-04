import * as THREE from 'three';
import { ECONOMY, BOMBSITES, MatchSimulation, type C4BombLifecycleState } from '@garam/shared';
import { ProceduralAudio } from '../audio/ProceduralAudio.js';
import { BotEntity } from '../maps/DeCitadelMap.js';
import { settingsStore } from '../core/SettingsStore.js';
import { AssetManager } from '../render/AssetManager.js';
import {
  kutuzaCatalog,
  getKutuzaUrls,
  KUTUZA_MISC_MODELS,
} from '../render/KutuzaAssetCatalog.js';
import { resolveCs2goUrl } from '../render/CS2GoAssetCatalog.js';

export type RoundPhase = 'FREEZE_TIME' | 'ROUND_LIVE' | 'BOMB_ARMED' | 'ROUND_END' | 'MATCH_OVER';

export interface RoundCallbacks {
  onPhaseChanged: (phase: RoundPhase, roundNumber: number) => void;
  onTimerTick: (timeRemaining: number, isBombArmed: boolean) => void;
  onPlantProgress: (progress: number) => void;
  onDefuseProgress: (progress: number) => void;
  onRoundWon: (winner: 'Vanguard' | 'Syndicate', reason: string, ctScore: number, tScore: number) => void;
  onResetRound: (roundNumber: number) => void;
  onMatchComplete: (winner: 'Vanguard' | 'Syndicate', ctScore: number, tScore: number) => void;
  onBombDetonated?: (bombPosition: THREE.Vector3) => void;
}

const _flatPos = new THREE.Vector3();

export interface RoundBombsitesConfig {
  A: { center: { x: number; y: number; z: number }; radius: number };
  B: { center: { x: number; y: number; z: number }; radius: number };
}

export class RoundManager {
  public matchSim: MatchSimulation = new MatchSimulation();
  public roundNumber = 1;
  public ctScore = 0;
  public tScore = 0;
  public ctLossStreak = 0;
  public tLossStreak = 0;

  public phase: RoundPhase = 'FREEZE_TIME';
  public phaseTimer = ECONOMY.freezeTimeSec;

  // Complete CS2 C4 Lifecycle State Machine
  public c4State: C4BombLifecycleState = 'CARRIED';
  public bombCarrierId: string | null = null;
  public droppedBombPosition: THREE.Vector3 | null = null;
  public droppedBombMesh: THREE.Group | null = null;
  public isBombPlanted = false;
  public bombPlantSite: 'A' | 'B' | null = null;
  public bombPosition: THREE.Vector3 | null = null;
  public bombMesh: THREE.Group | null = null;
  private defuserMesh: THREE.Object3D | null = null;
  public isBombDefused = false;
  public objectiveType: 'bomb' | 'hostage' | 'elimination' = 'bomb';

  public activePlanterId: string | null = null;
  public activeDefuserId: string | null = null;
  public botWantsPlantId: string | null = null;
  public botWantsDefuseId: string | null = null;
  public plantProgress = 0;
  public defuseProgress = 0;
  private wasDefusing = false;
  private lastKeypadStep = 0;
  private beepTimerSec = 0;
  private tenSecondWarningPlayed = false;
  private droppedBeaconPhase = 0;

  private scene: THREE.Scene;
  private audio: ProceduralAudio;
  private callbacks: RoundCallbacks;
  private bombsites: RoundBombsitesConfig;
  private siteAPos: THREE.Vector3;
  private siteBPos: THREE.Vector3;

  constructor(
    scene: THREE.Scene,
    audio: ProceduralAudio,
    callbacks: RoundCallbacks,
    bombsites: RoundBombsitesConfig = BOMBSITES
  ) {
    this.scene = scene;
    this.audio = audio;
    this.callbacks = callbacks;
    this.bombsites = bombsites;
    this.siteAPos = new THREE.Vector3(bombsites.A.center.x, 0, bombsites.A.center.z);
    this.siteBPos = new THREE.Vector3(bombsites.B.center.x, 0, bombsites.B.center.z);
  }

  public setBombsites(bombsites: RoundBombsitesConfig): void {
    this.bombsites = bombsites;
    this.siteAPos.set(bombsites.A.center.x, 0, bombsites.A.center.z);
    this.siteBPos.set(bombsites.B.center.x, 0, bombsites.B.center.z);
  }

  public setObjectiveType(type: 'bomb' | 'hostage' | 'elimination'): void {
    this.objectiveType = type;
  }

  public startMatch(): void {
    this.matchSim.resetMatch();
    this.roundNumber = this.matchSim.round;
    this.ctScore = this.matchSim.ctScore;
    this.tScore = this.matchSim.tScore;
    this.ctLossStreak = this.matchSim.ctLossStreak;
    this.tLossStreak = this.matchSim.tLossStreak;
    this.startRound();
  }

  private disposeGroupMesh(group: THREE.Group | null): void {
    if (!group) return;
    this.scene.remove(group);
    group.traverse((obj) => {
      if (obj.userData.isSharedGlb) return;
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        if (!mesh.userData.isSharedGlb) {
          mesh.geometry?.dispose();
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach((m) => m.dispose());
          } else {
            mesh.material?.dispose();
          }
        }
      }
    });
  }

  private disposeBombMesh(): void {
    this.disposeGroupMesh(this.bombMesh);
    this.bombMesh = null;
    this.defuserMesh = null;
  }

  private disposeDroppedBombMesh(): void {
    this.disposeGroupMesh(this.droppedBombMesh);
    this.droppedBombMesh = null;
  }

  public startRound(): void {
    this.matchSim.startRound();
    this.phase = 'FREEZE_TIME';
    this.phaseTimer = ECONOMY.freezeTimeSec;
    this.c4State = 'CARRIED';
    this.bombCarrierId = null;
    this.droppedBombPosition = null;
    this.isBombPlanted = false;
    this.isBombDefused = false;
    this.bombPlantSite = null;
    this.activePlanterId = null;
    this.activeDefuserId = null;
    this.botWantsPlantId = null;
    this.botWantsDefuseId = null;
    this.plantProgress = 0;
    this.defuseProgress = 0;
    this.wasDefusing = false;
    this.lastKeypadStep = 0;
    this.beepTimerSec = 0;
    this.droppedBeaconPhase = 0;

    this.disposeBombMesh();
    this.disposeDroppedBombMesh();
    this.bombPosition = null;

    this.callbacks.onPhaseChanged(this.phase, this.roundNumber);
    this.callbacks.onResetRound(this.roundNumber);
  }

  /**
   * Assigns the round's C4 carrier at round start and updates 3P OperatorRig C4 back-packs.
   */
  public ensureBombCarrierAssigned(
    bots: BotEntity[],
    playerTeam: 'Vanguard' | 'Syndicate',
    isPlayerCarrierSlot: boolean,
    playerHealth: number
  ): void {
    if (this.objectiveType !== 'bomb') return;
    if (this.c4State !== 'CARRIED' || this.bombCarrierId !== null || this.isBombPlanted) return;

    if (playerTeam === 'Syndicate' && isPlayerCarrierSlot && playerHealth > 0) {
      this.bombCarrierId = 'player';
    } else {
      const synBots = bots.filter((b) => b.team === 'Syndicate' && !b.isDead);
      if (synBots.length > 0) {
        const carrier = synBots[(this.roundNumber - 1) % synBots.length];
        this.bombCarrierId = carrier.id;
      } else if (playerTeam === 'Syndicate' && playerHealth > 0) {
        this.bombCarrierId = 'player';
      }
    }

    for (const b of bots) {
      b.rig?.setCarryingBomb(b.id === this.bombCarrierId);
    }
  }

  /**
   * Drops the 3D C4 model (`c4_and_defuser_weapon_c4.glb`) on the ground when the carrier dies.
   */
  public dropBomb(worldPos: THREE.Vector3, bots: BotEntity[] = []): void {
    if (this.objectiveType !== 'bomb' || this.isBombPlanted || this.c4State === 'DROPPED') return;

    const grounded = new THREE.Vector3(worldPos.x, Math.max(0, worldPos.y), worldPos.z);
    if (this.c4State === 'PLANTING') {
      this.audio.playC4Click(grounded);
      this.plantProgress = 0;
      this.activePlanterId = null;
      this.lastKeypadStep = 0;
      this.callbacks.onPlantProgress(0);
    }

    this.c4State = 'DROPPED';
    this.bombCarrierId = null;
    this.droppedBombPosition = grounded;
    this.bombPosition = grounded.clone();

    for (const b of bots) {
      b.rig?.setCarryingBomb(false);
    }

    this.disposeDroppedBombMesh();
    const dropGroup = new THREE.Group();
    dropGroup.name = 'DroppedC4Group';
    this.droppedBombMesh = dropGroup;

    const coreGeo = new THREE.BoxGeometry(0.32, 0.14, 0.20);
    const coreMat = new THREE.MeshStandardMaterial({ color: 0x3b3529, roughness: 0.55, metalness: 0.4 });
    const coreBody = new THREE.Mesh(coreGeo, coreMat);
    coreBody.position.y = 0.07;
    dropGroup.add(coreBody);

    const beaconGeo = new THREE.SphereGeometry(0.036, 10, 10);
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xffaa00 });
    const beacon = new THREE.Mesh(beaconGeo, beaconMat);
    beacon.name = 'DroppedC4Beacon';
    beacon.position.set(0, 0.16, 0);
    dropGroup.add(beacon);

    dropGroup.position.copy(grounded);
    this.scene.add(dropGroup);

    void (async () => {
      const am = AssetManager.getInstance();
      let c4Model = await am.loadModelWithFallback([resolveCs2goUrl('/models/c4.glb')], {
        targetLength: 0.34,
        centerAtFeet: true,
        envMapIntensity: 1.5,
      });
      if (!c4Model) {
        const entry = await kutuzaCatalog.getModelEntry(KUTUZA_MISC_MODELS.c4);
        const urls = entry ? [...getKutuzaUrls(entry), '/models/c4.glb'] : ['/models/c4.glb'];
        c4Model = await am.loadModelWithFallback(urls, {
          targetLength: 0.34,
          centerAtFeet: true,
          envMapIntensity: 1.5,
        });
      }
      if (!c4Model || this.droppedBombMesh !== dropGroup) return;
      c4Model.traverse((child) => {
        child.userData.isSharedGlb = true;
      });
      coreBody.visible = false;
      dropGroup.add(c4Model);
    })().catch(() => {});
  }

  /**
   * Picks up a dropped C4 when an alive Syndicate operator walks within <= 1.4m.
   */
  public pickupDroppedBomb(pickerId: string, bots: BotEntity[] = []): void {
    if (this.c4State !== 'DROPPED' || this.isBombPlanted) return;
    this.c4State = 'CARRIED';
    this.bombCarrierId = pickerId;
    this.droppedBombPosition = null;
    this.bombPosition = null;
    this.disposeDroppedBombMesh();

    for (const b of bots) {
      b.rig?.setCarryingBomb(b.id === pickerId);
    }
    this.audio.playWeaponPickup();
  }

  private getBombsiteAt(pos: THREE.Vector3): 'A' | 'B' | null {
    _flatPos.set(pos.x, 0, pos.z);
    if (
      _flatPos.distanceTo(this.siteAPos) <= this.bombsites.A.radius &&
      Math.abs(pos.y - this.bombsites.A.center.y) <= 2.4
    ) {
      return 'A';
    }
    if (
      _flatPos.distanceTo(this.siteBPos) <= this.bombsites.B.radius &&
      Math.abs(pos.y - this.bombsites.B.center.y) <= 2.4
    ) {
      return 'B';
    }
    return null;
  }

  public update(
    dt: number,
    playerFeetPos: THREE.Vector3,
    isInteracting: boolean,
    isPlayerCarrier: boolean,
    hasDefuseKit: boolean,
    bots: BotEntity[],
    playerHealth = 100
  ): void {
    if (this.phase === 'MATCH_OVER') return;

    const playerTeam = settingsStore.settings.faction;
    this.ensureBombCarrierAssigned(bots, playerTeam, isPlayerCarrier, playerHealth);
    this.phaseTimer -= dt;

    // 1. FREEZE TIME
    if (this.phase === 'FREEZE_TIME') {
      this.callbacks.onTimerTick(Math.max(0, Math.ceil(this.phaseTimer)), false);
      if (this.phaseTimer <= 0) {
        this.phase = 'ROUND_LIVE';
        this.phaseTimer = ECONOMY.roundLiveSec;
        this.callbacks.onPhaseChanged(this.phase, this.roundNumber);
      }
      return;
    }

    // 2. LIVE ROUND CLOCK (CARRIED / DROPPED / PLANTING -> PLANTED)
    if (this.phase === 'ROUND_LIVE') {
      this.callbacks.onTimerTick(Math.max(0, Math.ceil(this.phaseTimer)), false);

      if (this.objectiveType === 'bomb' && !this.isBombPlanted) {
        // Check if current C4 carrier died -> drop C4 at death coordinates
        if (this.c4State === 'CARRIED' || this.c4State === 'PLANTING') {
          if (this.bombCarrierId === 'player' && playerHealth <= 0) {
            this.dropBomb(playerFeetPos, bots);
          } else if (this.bombCarrierId && this.bombCarrierId !== 'player') {
            const carrierBot = bots.find((b) => b.id === this.bombCarrierId);
            if (!carrierBot || carrierBot.isDead) {
              this.dropBomb(carrierBot ? carrierBot.mesh.position : playerFeetPos, bots);
            }
          }
        }

        // Check dropped C4 beacon pulse & automatic Syndicate retrieval within <= 1.4m
        if (this.c4State === 'DROPPED' && this.droppedBombPosition) {
          this.droppedBeaconPhase += dt * 6.0;
          const beacon = this.droppedBombMesh?.getObjectByName('DroppedC4Beacon') as THREE.Mesh | undefined;
          if (beacon) {
            beacon.visible = Math.sin(this.droppedBeaconPhase) >= 0;
          }

          const dropPos = this.droppedBombPosition;
          if (
            playerTeam === 'Syndicate' &&
            playerHealth > 0 &&
            Math.hypot(playerFeetPos.x - dropPos.x, playerFeetPos.z - dropPos.z) <= 1.4
          ) {
            this.pickupDroppedBomb('player', bots);
          } else {
            for (const b of bots) {
              if (b.isDead || b.team !== 'Syndicate') continue;
              const d = Math.hypot(b.mesh.position.x - dropPos.x, b.mesh.position.z - dropPos.z);
              if (d <= 1.4) {
                this.pickupDroppedBomb(b.id, bots);
                break;
              }
            }
          }
        }

        // Handle C4 planting by EITHER human carrier OR Syndicate bot carrier
        if (this.c4State === 'CARRIED' || this.c4State === 'PLANTING') {
          let activePlanter: string | null = null;
          let planterPos: THREE.Vector3 | null = null;
          let plantSite: 'A' | 'B' | null = null;

          if (
            (this.bombCarrierId === 'player' || (isPlayerCarrier && playerTeam === 'Syndicate')) &&
            playerHealth > 0
          ) {
            const site = this.getBombsiteAt(playerFeetPos);
            if (site && isInteracting) {
              this.bombCarrierId = 'player';
              activePlanter = 'player';
              planterPos = playerFeetPos;
              plantSite = site;
            }
          }

          if (!activePlanter && this.bombCarrierId && this.bombCarrierId !== 'player') {
            const carrierBot = bots.find((b) => b.id === this.bombCarrierId && !b.isDead);
            if (carrierBot) {
              const site = this.getBombsiteAt(carrierBot.mesh.position);
              const wantsPlant =
                this.botWantsPlantId === carrierBot.id ||
                (site !== null && Math.hypot(carrierBot.vx, carrierBot.vz) <= 1.75);
              if (site && wantsPlant) {
                activePlanter = carrierBot.id;
                planterPos = carrierBot.mesh.position;
                plantSite = site;
              }
            }
          }

          if (activePlanter && planterPos && plantSite) {
            if (this.c4State !== 'PLANTING' || this.activePlanterId !== activePlanter) {
              this.c4State = 'PLANTING';
              this.activePlanterId = activePlanter;
              this.plantProgress = 0;
              this.lastKeypadStep = 0;
              this.audio.playC4Initiate(planterPos);
            }

            this.plantProgress += dt;
            const normProgress = Math.min(1, this.plantProgress / ECONOMY.plantTimeSec);
            const keypadStep = Math.min(7, Math.floor(normProgress * 7) + 1);
            if (keypadStep > this.lastKeypadStep) {
              this.lastKeypadStep = keypadStep;
              this.audio.playC4KeyPress(keypadStep, planterPos);
            }

            if (activePlanter === 'player') {
              this.callbacks.onPlantProgress(normProgress);
            }

            if (this.plantProgress >= ECONOMY.plantTimeSec) {
              this.armBomb(planterPos, plantSite, bots);
              return;
            }
          } else if (this.c4State === 'PLANTING') {
            // Planting interrupted before 3.2s -> play c4_click.wav and reset timer
            const cancelPos =
              this.activePlanterId === 'player'
                ? playerFeetPos
                : bots.find((b) => b.id === this.activePlanterId)?.mesh.position ?? playerFeetPos;
            this.audio.playC4Click(cancelPos);
            this.c4State = this.bombCarrierId ? 'CARRIED' : 'DROPPED';
            this.activePlanterId = null;
            this.plantProgress = 0;
            this.lastKeypadStep = 0;
            this.callbacks.onPlantProgress(0);
          }
        }
      }

      if (this.phaseTimer <= 0) {
        if (this.objectiveType === 'hostage') {
          this.endRound('Syndicate', 'Time Expired — Hostages Not Rescued');
        } else if (this.objectiveType === 'elimination') {
          this.endRound('Vanguard', 'Time Expired — Arena Hold');
        } else {
          this.endRound('Vanguard', 'Time Expired — Objective Secured');
        }
        return;
      }

      // Check team elimination for BOTH factions (including local player!)
      let livingVanguard = playerTeam === 'Vanguard' && playerHealth > 0 ? 1 : 0;
      let livingSyndicate = playerTeam === 'Syndicate' && playerHealth > 0 ? 1 : 0;
      for (const b of bots) {
        if (!b.isDead) {
          if (b.team === 'Vanguard') livingVanguard++;
          else livingSyndicate++;
        }
      }

      if (livingSyndicate === 0) {
        this.endRound('Vanguard', 'All Syndicate Hostiles Neutralized');
        return;
      }
      if (livingVanguard === 0) {
        this.endRound('Syndicate', 'All Vanguard Defenders Eliminated');
        return;
      }
    }

    // 3. BOMB ARMED (40s Clock with 4-tier accelerating audio beeps & CT defusal)
    if (this.phase === 'BOMB_ARMED') {
      this.callbacks.onTimerTick(Math.max(0, Math.ceil(this.phaseTimer)), true);

      // 4-tier CS2 C4 beep cadence: 1.0s (40-20s), 0.5s (20-10s), 0.25s (10-5s), 0.12s (5-0s)
      this.beepTimerSec += dt;
      let beepIntervalSec = 1.0;
      if (this.phaseTimer <= 5) beepIntervalSec = 0.12;
      else if (this.phaseTimer <= 10) beepIntervalSec = 0.25;
      else if (this.phaseTimer <= 20) beepIntervalSec = 0.5;

      if (!this.tenSecondWarningPlayed && this.phaseTimer <= 10.0) {
        this.tenSecondWarningPlayed = true;
        this.audio.playTenSecondBombWarning?.();
      }

      if (this.beepTimerSec >= beepIntervalSec) {
        this.beepTimerSec = 0;
        this.audio.playBombBeep(
          this.bombPosition ?? undefined,
          undefined,
          [],
          this.phaseTimer <= 10,
          this.bombPlantSite ?? 'A'
        );
      }

      // Vanguard Defuse (Human OR Vanguard CT Bot)
      if (this.bombPosition) {
        let defuserId: string | null = null;
        let defuserHasKit = hasDefuseKit;

        if (playerTeam === 'Vanguard' && playerHealth > 0 && isInteracting) {
          const distToBomb = Math.hypot(
            playerFeetPos.x - this.bombPosition.x,
            playerFeetPos.z - this.bombPosition.z
          );
          if (distToBomb <= 2.6) {
            defuserId = 'player';
            defuserHasKit = hasDefuseKit;
          }
        }

        if (!defuserId && this.botWantsDefuseId !== 'FAKE_CANCEL') {
          let bestBot: BotEntity | null = null;
          let bestDist = Infinity;
          for (const b of bots) {
            if (b.isDead || b.team !== 'Vanguard') continue;
            const d = Math.hypot(
              b.mesh.position.x - this.bombPosition.x,
              b.mesh.position.z - this.bombPosition.z
            );
            if (d <= 2.6) {
              if (this.botWantsDefuseId === b.id) {
                bestBot = b;
                bestDist = d;
                break;
              }
              if (d < bestDist) {
                bestDist = d;
                bestBot = b;
              }
            }
          }
          if (bestBot && (this.botWantsDefuseId === bestBot.id || Math.hypot(bestBot.vx, bestBot.vz) <= 1.5)) {
            defuserId = bestBot.id;
            defuserHasKit = bestBot.hasDefuseKit ?? true;
          }
        }

        if (defuserId) {
          if (!this.wasDefusing || this.activeDefuserId !== defuserId) {
            this.wasDefusing = true;
            this.activeDefuserId = defuserId;
            this.c4State = 'DEFUSING';
            this.defuseProgress = 0;
            this.audio.playC4DisarmStart(this.bombPosition);
          }
          if (this.defuserMesh) this.defuserMesh.visible = true;
          const reqTime = defuserHasKit ? ECONOMY.defuseTimeSecKit : ECONOMY.defuseTimeSecNormal;
          this.defuseProgress += dt;
          if (defuserId === 'player') {
            this.callbacks.onDefuseProgress(Math.min(1, this.defuseProgress / reqTime));
          }

          if (this.defuseProgress >= reqTime) {
            this.isBombDefused = true;
            this.c4State = 'DEFUSED';
            this.wasDefusing = false;
            this.activeDefuserId = null;
            if (this.defuserMesh) this.defuserMesh.visible = false;
            this.audio.playC4DisarmFinish(this.bombPosition);
            this.endRound('Vanguard', 'Pulse Core Defused');
            return;
          }
        } else if (this.wasDefusing) {
          this.wasDefusing = false;
          this.activeDefuserId = null;
          this.c4State = 'PLANTED';
          if (this.defuserMesh) this.defuserMesh.visible = false;
          this.defuseProgress = 0;
          this.callbacks.onDefuseProgress(0);
        }
      }

      // Check Vanguard elimination while bomb is armed
      let livingVanguard = playerTeam === 'Vanguard' && playerHealth > 0 ? 1 : 0;
      for (const b of bots) {
        if (!b.isDead && b.team === 'Vanguard') livingVanguard++;
      }
      if (livingVanguard === 0) {
        this.endRound('Syndicate', 'All Vanguard Defenders Eliminated');
        return;
      }

      if (this.phaseTimer <= 0) {
        this.c4State = 'EXPLODED';
        this.wasDefusing = false;
        this.activeDefuserId = null;
        this.audio.playC4Explode(this.bombPosition ?? undefined);
        if (this.bombPosition) {
          this.callbacks.onBombDetonated?.(this.bombPosition.clone());
        }
        this.endRound('Syndicate', 'Pulse Core Detonated');
        return;
      }
    }

    // 4. ROUND END
    if (this.phase === 'ROUND_END') {
      if (this.phaseTimer <= 0) {
        if (this.ctScore >= ECONOMY.roundsToWin || this.tScore >= ECONOMY.roundsToWin) {
          this.phase = 'MATCH_OVER';
          const matchWinner = this.ctScore >= ECONOMY.roundsToWin ? 'Vanguard' : 'Syndicate';
          this.callbacks.onMatchComplete(matchWinner, this.ctScore, this.tScore);
        } else {
          this.roundNumber++;
          if (this.roundNumber === ECONOMY.halfTimeRound + 1) {
            this.ctLossStreak = 0;
            this.tLossStreak = 0;
          }
          this.startRound();
        }
      }
    }
  }

  public armBomb(feetPos: THREE.Vector3, site: 'A' | 'B', bots: BotEntity[] = []): void {
    this.phase = 'BOMB_ARMED';
    this.phaseTimer = ECONOMY.bombTimerSec;
    this.c4State = 'PLANTED';
    this.bombCarrierId = null;
    this.activePlanterId = null;
    this.lastKeypadStep = 0;
    this.beepTimerSec = 0;
    this.tenSecondWarningPlayed = false;
    this.isBombPlanted = true;
    this.bombPlantSite = site;
    const groundedPos = new THREE.Vector3(feetPos.x, Math.max(0, feetPos.y), feetPos.z);
    this.bombPosition = groundedPos;
    this.droppedBombPosition = null;
    this.matchSim.armBomb(site, { x: groundedPos.x, y: groundedPos.y, z: groundedPos.z });
    this.plantProgress = 0;
    this.callbacks.onPlantProgress(0);

    for (const b of bots) {
      b.rig?.setCarryingBomb(false);
    }

    this.disposeDroppedBombMesh();
    this.disposeBombMesh();

    const bombGroup = new THREE.Group();
    this.bombMesh = bombGroup;
    const coreGeo = new THREE.BoxGeometry(0.35, 0.16, 0.22);
    const coreMat = new THREE.MeshStandardMaterial({ color: 0x181a1d, roughness: 0.3, metalness: 0.9 });
    const coreBody = new THREE.Mesh(coreGeo, coreMat);
    coreBody.position.y = 0.08;
    bombGroup.add(coreBody);

    const ledGeo = new THREE.SphereGeometry(0.032, 12, 12);
    const ledMat = new THREE.MeshBasicMaterial({ color: 0xff1122 });
    const led = new THREE.Mesh(ledGeo, ledMat);
    led.position.set(0, 0.14, 0);
    bombGroup.add(led);

    bombGroup.position.copy(groundedPos);
    this.scene.add(bombGroup);
    this.audio.playC4Plant(groundedPos);

    // Asynchronously mount native cs2go-assets-v1 C4 Explosive GLB (with Kutuza/local fallback)
    void (async () => {
      const am = AssetManager.getInstance();
      let c4Model = await am.loadModelWithFallback([resolveCs2goUrl('/models/c4.glb')], {
        targetLength: 0.34,
        centerAtFeet: true,
        envMapIntensity: 1.5,
      });
      if (!c4Model) {
        const entry = await kutuzaCatalog.getModelEntry(KUTUZA_MISC_MODELS.c4);
        const urls = entry ? [...getKutuzaUrls(entry), '/models/c4.glb'] : ['/models/c4.glb'];
        c4Model = await am.loadModelWithFallback(urls, {
          targetLength: 0.34,
          centerAtFeet: true,
          envMapIntensity: 1.5,
        });
      }
      if (!c4Model || this.bombMesh !== bombGroup) return;
      c4Model.traverse((child) => {
        child.userData.isSharedGlb = true;
      });
      coreBody.visible = false;
      bombGroup.add(c4Model);
    })().catch(() => {});

    // Asynchronously preload Kutuza Defuse Multimeter beside the C4 (shown during active defusal)
    void kutuzaCatalog
      .getModelEntry(KUTUZA_MISC_MODELS.defuseMultimeter)
      .then((entry) => {
        if (!entry) return null;
        return AssetManager.getInstance().loadModelWithFallback(getKutuzaUrls(entry), {
          targetLength: 0.24,
          centerAtFeet: true,
          envMapIntensity: 1.5,
        });
      })
      .then((defuser) => {
        if (!defuser || this.bombMesh !== bombGroup) return;
        defuser.traverse((child) => {
          child.userData.isSharedGlb = true;
        });
        defuser.position.set(0.28, 0, 0.14);
        defuser.rotation.y = -0.65;
        defuser.visible = this.wasDefusing;
        bombGroup.add(defuser);
        this.defuserMesh = defuser;
      })
      .catch(() => {});

    this.callbacks.onPhaseChanged(this.phase, this.roundNumber);
  }

  public endRound(winner: 'Vanguard' | 'Syndicate', reason: string): void {
    this.phase = 'ROUND_END';
    this.phaseTimer = ECONOMY.roundEndSec;

    const res = this.matchSim.endRound(winner, reason);
    this.ctScore = res.ctScore;
    this.tScore = res.tScore;
    this.ctLossStreak = this.matchSim.ctLossStreak;
    this.tLossStreak = this.matchSim.tLossStreak;

    this.callbacks.onRoundWon(winner, reason, this.ctScore, this.tScore);
  }
}
