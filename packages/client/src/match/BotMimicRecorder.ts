import type { BotEntity } from '../maps/CsOfficeMap.js';

export interface BotMimicFrame {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  crouch: boolean;
}

export class BotMimicRecorder {
  public isRecording = false;
  public isPlaying = false;
  private frames: BotMimicFrame[] = [];
  private maxFrames = 1920; // 15 seconds at 128 Hz
  private playCursor = 0;

  public startRecording(): void {
    this.frames = [];
    this.isRecording = true;
    this.isPlaying = false;
    this.playCursor = 0;
  }

  public stopRecording(): number {
    this.isRecording = false;
    return this.frames.length;
  }

  public startPlayback(): boolean {
    if (this.frames.length === 0) return false;
    this.isRecording = false;
    this.isPlaying = true;
    this.playCursor = 0;
    return true;
  }

  public stopPlayback(): void {
    this.isPlaying = false;
  }

  public clear(): void {
    this.isRecording = false;
    this.isPlaying = false;
    this.frames = [];
    this.playCursor = 0;
  }

  public getFrameCount(): number {
    return this.frames.length;
  }

  public recordStep(frame: BotMimicFrame): void {
    if (!this.isRecording) return;
    if (this.frames.length >= this.maxFrames) {
      this.frames.shift();
    }
    this.frames.push({ ...frame });
  }

  public stepPlayback(targetBot: BotEntity | undefined): boolean {
    if (!this.isPlaying || !targetBot || this.frames.length === 0) return false;
    const f = this.frames[this.playCursor % this.frames.length];
    this.playCursor = (this.playCursor + 1) % this.frames.length;
    targetBot.isDead = false;
    targetBot.health = targetBot.maxHealth || 100;
    targetBot.mesh.visible = true;
    targetBot.mesh.position.set(f.x, f.y, f.z);
    targetBot.mesh.rotation.y = f.yaw;
    targetBot.vx = 0;
    targetBot.vz = 0;
    return true;
  }
}
