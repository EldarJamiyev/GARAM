import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(__dirname, '../../../..');

interface ManifestEntry {
  path: string;
  sizeBytes: number;
  fileType: string;
  sha256: string | null;
  requiredFor: string[];
  hidden: boolean;
  gitIgnored: boolean;
  exportDestination:
    | 'git'
    | 'git-lfs'
    | 'excluded-secret'
    | 'excluded-build-output'
    | 'excluded-other';
}

interface ExportManifest {
  schemaVersion: number;
  project: string;
  summary: {
    totalWorkspaceFiles: number;
    totalWorkspaceBytes: number;
    hiddenFilesCount: number;
    gitTrackedTextFilesCount: number;
    gitLfsFilesCount: number;
    gitLfsBytes: number;
    excludedSecretFilesCount: number;
    excludedBuildOutputFilesCount: number;
    excludedRuntimeAssetsCount: number;
    largestFilePath: string | null;
    largestFileBytes: number;
  };
  files: ManifestEntry[];
}

describe('GARAM Complete Workspace Export & Repository Reconciliation', () => {
  const manifestPath = path.join(ROOT, 'EXPORT_MANIFEST.json');
  const auditDocPath = path.join(ROOT, 'EXPORT_AUDIT.md');
  const gitignorePath = path.join(ROOT, '.gitignore');
  const gitattributesPath = path.join(ROOT, '.gitattributes');

  it('includes EXPORT_MANIFEST.json and EXPORT_AUDIT.md with zero omitted runtime assets', () => {
    expect(fs.existsSync(manifestPath)).toBe(true);
    expect(fs.existsSync(auditDocPath)).toBe(true);

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as ExportManifest;
    expect(manifest.schemaVersion).toBe(1);
    expect(manifest.summary.excludedRuntimeAssetsCount).toBe(0);
    expect(manifest.summary.totalWorkspaceFiles).toBeGreaterThan(3700);
    expect(manifest.summary.gitLfsFilesCount).toBeGreaterThan(1800);
    expect(manifest.summary.hiddenFilesCount).toBeGreaterThanOrEqual(17);

    const byPath = new Map(manifest.files.map((f) => [f.path, f]));

    // Critical hidden directories and configs must be exportable
    expect(byPath.get('.agents/skills/garam-3d-assets/SKILL.md')?.exportDestination).toBe('git');
    expect(byPath.get('.agents/skills/garam-fps-invariants/SKILL.md')?.exportDestination).toBe('git');
    expect(byPath.get('.agents/skills/garam-threejs-visuals/SKILL.md')?.exportDestination).toBe('git');
    expect(byPath.get('.github/workflows/ci.yml')?.exportDestination).toBe('git');
    expect(byPath.get('.github/workflows/deploy.yml')?.exportDestination).toBe('git');
    expect(byPath.get('.gitignore')?.exportDestination).toBe('git');
    expect(byPath.get('.gitattributes')?.exportDestination).toBe('git');

    // Runtime binary assets must be present and routed via Git LFS rather than ignored
    expect(byPath.get('packages/assets/public/models/maps/dust2.glb.gz')?.exportDestination).toBe('git-lfs');
    expect(byPath.get('packages/assets/public/models/maps/mirage.glb.gz')?.exportDestination).toBe('git-lfs');
    expect(byPath.get('packages/assets/public/models/agents/view-hands.glb')?.exportDestination).toBe('git-lfs');
    expect(byPath.get('packages/client/public/maps/cs2go/dust2-bomb.bin.gz')?.exportDestination).toBe('git-lfs');

    // Real secrets must stay excluded and never expose checksums
    const envEntry = byPath.get('.env');
    if (envEntry) {
      expect(envEntry.exportDestination).toBe('excluded-secret');
      expect(envEntry.sha256).toBeNull();
    }
  });

  it('preserves security and build exclusions in .gitignore while allowing all runtime assets', () => {
    const gitignore = fs.readFileSync(gitignorePath, 'utf8');
    expect(gitignore).toContain('node_modules/');
    expect(gitignore).toContain('dist/');
    expect(gitignore).toContain('.env');
    expect(gitignore).toContain('!.env.example');
    expect(gitignore).not.toContain('packages/assets/public/models/');
    expect(gitignore).not.toContain('packages/assets/public/audio/');
    expect(gitignore).not.toContain('packages/client/public/models/');
    expect(gitignore).not.toContain('apps/game/*.mp4');
  });

  it('configures Git LFS in .gitattributes while preserving existing shader and patch rules', () => {
    const gitattributes = fs.readFileSync(gitattributesPath, 'utf8');
    expect(gitattributes).toContain('packages/assets/public/skins/shaders/*.wgsl -whitespace');
    expect(gitattributes).toContain('patches/*.patch -whitespace');

    for (const pattern of [
      '*.glb filter=lfs diff=lfs merge=lfs -text',
      '*.glb.gz filter=lfs diff=lfs merge=lfs -text',
      '*.bin.gz filter=lfs diff=lfs merge=lfs -text',
      '*.wav filter=lfs diff=lfs merge=lfs -text',
      '*.ogg filter=lfs diff=lfs merge=lfs -text',
      '*.mp3 filter=lfs diff=lfs merge=lfs -text',
      '*.png filter=lfs diff=lfs merge=lfs -text',
      '*.jpg filter=lfs diff=lfs merge=lfs -text',
      '*.webp filter=lfs diff=lfs merge=lfs -text',
      '*.hdr filter=lfs diff=lfs merge=lfs -text',
      '*.mp4 filter=lfs diff=lfs merge=lfs -text',
      '*.woff2 filter=lfs diff=lfs merge=lfs -text',
    ]) {
      expect(gitattributes).toContain(pattern);
    }
  });

  it('passes `node scripts/export-audit.mjs --verify` with zero missing or mismatched files', () => {
    const out = execFileSync(
      'node',
      [path.join(ROOT, 'scripts/export-audit.mjs'), '--verify'],
      { cwd: ROOT, encoding: 'utf8' }
    );
    expect(out).toContain('VERIFIED');
    expect(out).toContain('0 omitted runtime assets');
  }, 90000);
});
