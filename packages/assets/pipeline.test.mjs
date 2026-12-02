import { test } from "vitest";
import { createServer } from "node:http";
import { once } from "node:events";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  gzipSync,
  gunzipSync,
  brotliCompressSync,
  brotliDecompressSync,
  constants,
} from "node:zlib";
import {
  prepare,
  readManifest,
  releaseId,
  objectKey,
  transportPath,
  sha256,
  BROTLI_QUALITY,
  releasePackIndexCoversManifest,
} from "./pipeline.mjs";
import {
  assetBase,
  assetUrls,
  rewriteAssetUrls,
  startupHints,
} from "../../scripts/build-assets.mjs";

test("release-pack index must cover every non-empty manifest asset before Git preflight can accept archived files", () => {
  const manifest = {
    files: {
      "tracked.svg": { bytes: 120 },
      "archived/model.glb.gz": { bytes: 2048 },
      "archived/skin.webp": { bytes: 512 },
      "empty.txt": { bytes: 0 },
    },
  };
  const valid = {
    tag: "cs2go-assets-v1",
    parts: [
      { name: "cs2go-assets-part-01.zip", files: 2, bytes: 4096 },
      { name: "cs2go-assets-part-02.zip", files: 1, bytes: 2048 },
    ],
  };

  assert.equal(releasePackIndexCoversManifest(valid, manifest), true);
  assert.equal(releasePackIndexCoversManifest({ ...valid, tag: "other-release" }, manifest), false);
  assert.equal(
    releasePackIndexCoversManifest(
      { ...valid, parts: [{ ...valid.parts[0], name: "wrong.zip" }, valid.parts[1]] },
      manifest,
    ),
    false,
  );
  assert.equal(
    releasePackIndexCoversManifest(
      { ...valid, parts: [{ ...valid.parts[0], files: 1 }, valid.parts[1]] },
      manifest,
    ),
    false,
  );
  assert.equal(
    releasePackIndexCoversManifest(
      { ...valid, parts: [{ ...valid.parts[0], bytes: 0 }, valid.parts[1]] },
      manifest,
    ),
    false,
  );
});

test("incremental preparation preserves cold output and rechecks changed and added files", async () => {
  const root = await mkdtemp(join(tmpdir(), "cs2go-incremental-assets-"));
  try {
    assert.equal(await readManifest(root), undefined);
    await mkdir(join(root, "public"));
    await writeFile(join(root, "public", "tiny.bin"), Buffer.from([1]));
    await writeFile(join(root, "public", "removed.bin"), Buffer.from([2]));
    await writeFile(join(root, "public", "compressed.json"), "unchanged metadata".repeat(500));
    const first = await prepare(root);
    await writeFile(join(root, "manifest.json"), JSON.stringify(first));
    const previous = await readManifest(root);
    // A previous no-benefit decision survives a cleared compression cache.
    await rm(join(root, ".cache"), { recursive: true });
    assert.deepEqual(await prepare(root, previous.files, undefined, true), first);
    await assert.rejects(readFile(transportPath(root, first.files["tiny.bin"].sha256)), {
      code: "ENOENT",
    });
    const compressedCache = transportPath(root, first.files["compressed.json"].sha256);
    await assert.rejects(readFile(compressedCache), { code: "ENOENT" });
    // Publishing/verification must recreate and validate missing wire bytes.
    assert.deepEqual(await prepare(root, previous.files), first);
    assert.ok((await readFile(compressedCache)).length > 0);
    await writeFile(join(root, "public", "tiny.bin"), "new compressible data".repeat(500));
    await writeFile(join(root, "public", "added.json"), "new kit metadata".repeat(500));
    await rm(join(root, "public", "removed.bin"));
    const incremental = await prepare(root, previous.files, undefined, true);
    assert.ok(incremental.files["tiny.bin"].transport);
    assert.ok(incremental.files["added.json"].transport);
    assert.equal(incremental.files["removed.bin"], undefined);
    assert.deepEqual(incremental, await prepare(root));
    await writeFile(join(root, "manifest.json"), JSON.stringify({ ...first, release: "invalid" }));
    await assert.rejects(readManifest(root), /Invalid asset manifest/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("asset releases are deterministic, hash content, and cache lossless compression", async () => {
  const root = await mkdtemp(join(tmpdir(), "cs2go-assets-"));
  try {
    await mkdir(join(root, "public"));
    await writeFile(join(root, "public", "model.glb"), "model bytes");
    await writeFile(join(root, "public", "icon.svg"), "icon");
    const first = await prepare(root);
    assert.equal(first.release, releaseId(first.files));
    assert.ok(!first.files["model.glb"]);
    const model = first.files["model.glb.gz"];
    assert.equal((await readFile(join(root, ".cache", `${model.inputSha256}.glb.gz`)))[9], 255);
    assert.equal(
      gunzipSync(await readFile(join(root, ".cache", `${model.inputSha256}.glb.gz`))).toString(),
      "model bytes",
    );
    assert.deepEqual(await prepare(root), first);
    await writeFile(join(root, "public", "icon.svg"), "changed");
    const second = await prepare(root);
    assert.notEqual(second.release, first.release);
    assert.deepEqual(second.files["model.glb.gz"], model);
    // A corrupt cache must be regenerated, never published under a trusted hash.
    await writeFile(join(root, ".cache", `${model.inputSha256}.glb.gz`), "bad");
    assert.deepEqual(await prepare(root), second);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test("CDN bases require HTTPS and pin the complete release", () => {
  assert.equal(
    assetBase("https://cdn.example/game/", "abc"),
    "https://cdn.example/game/releases/abc",
  );
  assert.throws(() => assetBase("http://cdn.example", "abc"));
  assert.throws(() => assetBase("https://user:secret@cdn.example", "abc"));
  assert.throws(() => assetBase("https://cdn.example?token=x", "abc"));
});

test("non-streaming assets use Brotli quality 11 without changing logical bytes", async () => {
  const root = await mkdtemp(join(tmpdir(), "cs2go-brotli-"));
  try {
    await mkdir(join(root, "public"));
    const text = Buffer.from("deterministic repeated game asset data\n".repeat(1000));
    await writeFile(join(root, "public", "data.json"), text);
    await writeFile(join(root, "public", "texture.ktx2"), text);
    const gzipped = gzipSync(text);
    await writeFile(join(root, "public", "source.bin.gz"), gzipped);
    await writeFile(join(root, "public", "tiny.bin"), Buffer.from([1]));
    const manifest = await prepare(root);
    assert.equal(BROTLI_QUALITY, 11);
    for (const path of ["data.json", "texture.ktx2"]) {
      const entry = manifest.files[path];
      const encoded = await readFile(transportPath(root, entry.sha256));
      const expected = brotliCompressSync(text, {
        params: {
          [constants.BROTLI_PARAM_QUALITY]: 11,
          [constants.BROTLI_PARAM_SIZE_HINT]: text.length,
        },
      });
      assert.deepEqual(encoded, expected);
      assert.deepEqual(brotliDecompressSync(encoded), text);
      assert.equal(entry.sha256, sha256(text));
      assert.deepEqual(entry.transport, {
        encoding: "br",
        quality: 11,
        sha256: sha256(encoded),
        bytes: encoded.length,
      });
      assert.ok(entry.transport.bytes < entry.bytes);
    }
    const gzipEntry = manifest.files["source.bin.gz"];
    assert.equal(gzipEntry.sha256, sha256(gzipped));
    assert.equal(gzipEntry.decodedSha256, sha256(text));
    const gzipTransport = await readFile(transportPath(root, gzipEntry.sha256));
    assert.deepEqual(brotliDecompressSync(gzipTransport), gzipped);
    assert.deepEqual(gunzipSync(brotliDecompressSync(gzipTransport)), text);
    // Maximum-quality compression can grow tiny/already compressed inputs.
    assert.equal(manifest.files["tiny.bin"].transport, undefined);
    const entry = manifest.files["data.json"];
    await writeFile(transportPath(root, entry.sha256), "corrupt");
    assert.deepEqual(await prepare(root), manifest);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("HTTP Brotli decoding preserves gzip payloads and browser integrity hashes", async () => {
  const logical = gzipSync(Buffer.from("Native game payload\n".repeat(1000)));
  const transport = brotliCompressSync(logical, {
    params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
  });
  const server = createServer((_request, response) => {
    response.writeHead(200, {
      "Content-Type": "application/octet-stream",
      "Content-Encoding": "br",
      "Content-Length": transport.length,
    });
    response.end(transport);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/asset.bin.gz`);
    assert.equal(response.headers.get("content-encoding"), "br");
    const decoded = Buffer.from(await response.arrayBuffer());
    assert.deepEqual(decoded, logical);
    assert.equal(sha256(decoded), sha256(logical));
    assert.equal(gunzipSync(decoded).toString(), "Native game payload\n".repeat(1000));
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("verification reuses unchanged no-transport decisions but generation and changed content still test q11", async () => {
  const root = await mkdtemp(join(tmpdir(), "cs2go-verify-"));
  try {
    await mkdir(join(root, "public"));
    await writeFile(join(root, "public", "tiny.bin"), Buffer.from([1]));
    const original = await prepare(root);
    const entry = original.files["tiny.bin"];
    assert.equal(entry.transport, undefined);
    const cached = transportPath(root, entry.sha256);
    await rm(cached);
    assert.deepEqual(await prepare(root, original.files), original);
    await assert.rejects(readFile(cached), { code: "ENOENT" });
    // Verify still regenerates size/source fields, exposing stale metadata.
    const stale = { ...original.files, "tiny.bin": { ...entry, bytes: 999 } };
    assert.notDeepEqual((await prepare(root, stale)).files, stale);
    // Ordinary generation has no verification hint and must encode every input.
    assert.deepEqual(await prepare(root), original);
    assert.ok((await readFile(cached)).length > 0);
    await writeFile(join(root, "public", "tiny.bin"), "changed compressible data\n".repeat(1000));
    const changed = await prepare(root, original.files);
    assert.notEqual(changed.release, original.release);
    assert.equal(changed.files["tiny.bin"].transport.quality, 11);
    assert.ok((await readFile(transportPath(root, changed.files["tiny.bin"].sha256))).length > 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("startup hints warm the CDN and preload the exact CORS map URL only in production", () => {
  assert.deepEqual(startupHints(""), []);
  const base = assetBase("https://cdn.example/game", "abc");
  const url = "https://cdn.example/game/objects/map.gz.br";
  const [connection, map] = startupHints(base, { "/models/maps/dust2.glb.gz": url });
  assert.equal(connection.attrs.href, "https://cdn.example");
  assert.equal(connection.attrs.rel, "preconnect");
  assert.equal(map.attrs.href, url);
  assert.equal(map.attrs.rel, "preload");
  assert.equal(map.attrs.as, "fetch");
  assert.equal(map.attrs.crossorigin, "anonymous");
  assert.equal(map.attrs.fetchpriority, "high");
});

test("manifests share unchanged and renamed objects across releases and preserve header identity", async () => {
  const root = await mkdtemp(join(tmpdir(), "cs2go-shared-"));
  try {
    await mkdir(join(root, "public"));
    await writeFile(join(root, "public", "first.svg"), "svg".repeat(100));
    const first = await prepare(root);
    await writeFile(join(root, "public", "renamed.svg"), "svg".repeat(100));
    const second = await prepare(root);
    assert.equal(second.version, 2);
    assert.notEqual(first.release, second.release);
    assert.equal(first.files["first.svg"].object, second.files["renamed.svg"].object);
    const entry = second.files["first.svg"];
    assert.notEqual(objectKey("same.json", entry), objectKey("same.svg", entry));
    assert.notEqual(
      objectKey("same.svg", entry),
      objectKey("same.svg", { ...entry, transport: undefined, sha256: entry.transport.sha256 }),
    );
    const urls = assetUrls("https://cdn.example/game/", second);
    assert.equal(urls["/first.svg"], `https://cdn.example/game/${entry.object}`);
    assert.equal(urls["/first.svg"], urls["/renamed.svg"]);
    assert.equal(
      rewriteAssetUrls("url(/icons/first.svg)", { "/icons/first.svg": urls["/first.svg"] }),
      `url(${urls["/first.svg"]})`,
    );
    assert.throws(() => rewriteAssetUrls("url(/icons/missing.svg)", urls), /missing from manifest/);
    const corrupt = { ...entry, object: "objects/wrong.svg" };
    const files = { "first.svg": corrupt };
    assert.throws(
      () => assetUrls("https://cdn.example", { version: 2, release: releaseId(files), files }),
      /Invalid asset object/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("seekable music keeps identity bytes for HTTP ranges in generation and verification", async () => {
  const root = await mkdtemp(join(tmpdir(), "cs2go-music-range-"));
  try {
    const directory = join(root, "public", "audio", "music-kits", "kit");
    await mkdir(directory, { recursive: true });
    // Compressible fixtures catch an accidental return to blanket transport
    // compression even when the original codec stream contains repeated data.
    const bytes = Buffer.from("seekable music frames\n".repeat(1000));
    for (const extension of ["mp3", "flac", "opus"])
      await writeFile(join(directory, `menu.${extension}`), bytes);
    const manifest = await prepare(root);
    for (const extension of ["mp3", "flac", "opus"]) {
      const path = `audio/music-kits/kit/menu.${extension}`;
      const entry = manifest.files[path];
      assert.equal(entry.transport, undefined);
      assert.equal(entry.bytes, bytes.length);
      assert.equal(entry.sha256, sha256(bytes));
      assert.equal(entry.object, `objects/${sha256(bytes)}.${extension}`);
      await assert.rejects(readFile(transportPath(root, entry.sha256)), { code: "ENOENT" });
    }
    // Old encoded metadata cannot reintroduce encoded objects during verify.
    const stale = Object.fromEntries(
      Object.entries(manifest.files).map(([path, entry]) => [
        path,
        { ...entry, transport: { encoding: "br", quality: 11, sha256: "old", bytes: 20 } },
      ]),
    );
    assert.deepEqual(await prepare(root, stale), manifest);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
