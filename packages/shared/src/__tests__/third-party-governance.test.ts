import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(__dirname, '../../../..');

interface RepoEntry {
  repo: string;
  license?: string;
  reason?: string;
}

interface ManifestTier {
  tier: number;
  name: string;
  allowInThirdPartyDir: boolean;
  repos: RepoEntry[];
}

interface ThirdPartyManifest {
  schemaVersion: number;
  tiers: {
    tier1: ManifestTier;
    tier2: ManifestTier;
    tier3: ManifestTier;
    tier4: ManifestTier;
  };
}

describe('Sprint R1 Third-Party Governance Gate', () => {
  it('passes node scripts/verify-third-party-licenses.mjs with exit code 0', () => {
    const scriptPath = path.join(ROOT, 'scripts', 'verify-third-party-licenses.mjs');
    expect(fs.existsSync(scriptPath)).toBe(true);

    const output = execFileSync(process.execPath, [scriptPath], {
      cwd: ROOT,
      encoding: 'utf8',
    });

    expect(output).toContain('[licenses:check] PASSED');
    expect(output).toContain('glbsVerified=14/14');
  });

  it('documents all 4 governance tiers in third_party/MANIFEST.json', () => {
    const manifestPath = path.join(ROOT, 'third_party', 'MANIFEST.json');
    expect(fs.existsSync(manifestPath)).toBe(true);

    const manifest = JSON.parse(
      fs.readFileSync(manifestPath, 'utf8')
    ) as ThirdPartyManifest;

    expect(manifest.tiers.tier1.repos.length).toBe(17);
    expect(manifest.tiers.tier2.repos.map((r) => r.repo)).toContain('osztenkurden/cs2parser');
    expect(manifest.tiers.tier3.repos.length).toBe(6);
    expect(manifest.tiers.tier4.repos.length).toBe(9);
  });

  it('keeps @garam/shared pure with zero three dependencies', () => {
    const sharedPkgPath = path.join(ROOT, 'packages', 'shared', 'package.json');
    const sharedPkg = JSON.parse(fs.readFileSync(sharedPkgPath, 'utf8')) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
    };

    const allDeps = {
      ...(sharedPkg.dependencies ?? {}),
      ...(sharedPkg.devDependencies ?? {}),
      ...(sharedPkg.peerDependencies ?? {}),
    };

    expect(allDeps).not.toHaveProperty('three');
    expect(allDeps).not.toHaveProperty('@types/three');
    expect(allDeps).not.toHaveProperty('react');
    expect(allDeps).not.toHaveProperty('react-dom');
    expect(allDeps).not.toHaveProperty('resonance-audio');

    const allowedHeadlessDeps = new Set([
      '@garam/vendor-cs2-inspect',
      '@ianlucas/cs2-lib',
      '@unsurf/cs-movement',
      'csgo-sharecode',
    ]);
    for (const dep of Object.keys(sharedPkg.dependencies ?? {})) {
      expect(allowedHeadlessDeps.has(dep)).toBe(true);
    }
  });
});
