#!/usr/bin/env node
/**
 * Idempotently patches Three.js InstancedMesh.prototype.raycast so temporary
 * geometry/material references stored on module-level `_mesh` are cleared in a
 * `finally` block (preventing retired map scenes & shader callbacks from staying
 * pinned across map switches). Ported from 3kh0/cs2go patches/three@0.187.0.patch
 * and adapted for three@^0.174.0.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
function resolveThreeRoot() {
  try {
    const resolved = require.resolve('three', {
      paths: [repoRoot, path.join(repoRoot, 'packages', 'client')],
    });
    return path.resolve(path.dirname(resolved), '..');
  } catch {
    const fallback = path.join(repoRoot, 'node_modules', 'three');
    if (fs.existsSync(fallback)) return fallback;
    return path.join(repoRoot, 'packages', 'client', 'node_modules', 'three');
  }
}
const threeRoot = resolveThreeRoot();

function patchUnminified(filePath, meshIdent, sphereIdent) {
  if (!fs.existsSync(filePath)) return 'missing';
  let src = fs.readFileSync(filePath, 'utf8');
  if (src.includes('// [GARAM] Do not retain retired scenes through material shader callbacks.')) {
    return 'already-patched';
  }

  const target = [
    `\traycast( raycaster, intersects ) {\n`,
    `\t\tconst matrixWorld = this.matrixWorld;\n`,
    `\t\tconst raycastTimes = this.count;\n\n`,
    `\t\t${meshIdent}.geometry = this.geometry;\n`,
    `\t\t${meshIdent}.material = this.material;\n\n`,
    `\t\tif ( ${meshIdent}.material === undefined ) return;\n\n`,
    `\t\t// test with bounding sphere first\n\n`,
    `\t\tif ( this.boundingSphere === null ) this.computeBoundingSphere();\n\n`,
    `\t\t${sphereIdent}.copy( this.boundingSphere );\n`,
    `\t\t${sphereIdent}.applyMatrix4( matrixWorld );\n\n`,
    `\t\tif ( raycaster.ray.intersectsSphere( ${sphereIdent} ) === false ) return;\n\n`,
    `\t\t// now test each instance\n\n`,
    `\t\tfor ( let instanceId = 0; instanceId < raycastTimes; instanceId ++ ) {\n\n`,
    `\t\t\t// calculate the world matrix for each instance\n\n`,
    `\t\t\tthis.getMatrixAt( instanceId, _instanceLocalMatrix );\n\n`,
    `\t\t\t_instanceWorldMatrix.multiplyMatrices( matrixWorld, _instanceLocalMatrix );\n\n`,
    `\t\t\t// the mesh represents this single instance\n\n`,
    `\t\t\t${meshIdent}.matrixWorld = _instanceWorldMatrix;\n\n`,
    `\t\t\t${meshIdent}.raycast( raycaster, _instanceIntersects );\n\n`,
    `\t\t\t// process the result of raycast\n\n`,
    `\t\t\tfor ( let i = 0, l = _instanceIntersects.length; i < l; i ++ ) {\n\n`,
    `\t\t\t\tconst intersect = _instanceIntersects[ i ];\n`,
    `\t\t\t\tintersect.instanceId = instanceId;\n`,
    `\t\t\t\tintersect.object = this;\n`,
    `\t\t\t\tintersects.push( intersect );\n\n`,
    `\t\t\t}\n\n`,
    `\t\t\t_instanceIntersects.length = 0;\n\n`,
    `\t\t}\n\n`,
    `\t}`,
  ].join('');

  const replacement = [
    `\traycast( raycaster, intersects ) {\n\n`,
    `\t\tconst matrixWorld = this.matrixWorld;\n`,
    `\t\tconst raycastTimes = this.count;\n\n`,
    `\t\tif ( this.material === undefined ) return;\n\n`,
    `\t\t// test with bounding sphere first\n\n`,
    `\t\tif ( this.boundingSphere === null ) this.computeBoundingSphere();\n\n`,
    `\t\t${sphereIdent}.copy( this.boundingSphere );\n`,
    `\t\t${sphereIdent}.applyMatrix4( matrixWorld );\n\n`,
    `\t\tif ( raycaster.ray.intersectsSphere( ${sphereIdent} ) === false ) return;\n\n`,
    `\t\t// now test each instance\n\n`,
    `\t\t${meshIdent}.geometry = this.geometry;\n`,
    `\t\t${meshIdent}.material = this.material;\n\n`,
    `\t\ttry {\n\n`,
    `\t\t\tfor ( let instanceId = 0; instanceId < raycastTimes; instanceId ++ ) {\n\n`,
    `\t\t\t\t// calculate the world matrix for each instance\n\n`,
    `\t\t\t\tthis.getMatrixAt( instanceId, _instanceLocalMatrix );\n\n`,
    `\t\t\t\t_instanceWorldMatrix.multiplyMatrices( matrixWorld, _instanceLocalMatrix );\n\n`,
    `\t\t\t\t// the mesh represents this single instance\n\n`,
    `\t\t\t\t${meshIdent}.matrixWorld = _instanceWorldMatrix;\n\n`,
    `\t\t\t\t${meshIdent}.raycast( raycaster, _instanceIntersects );\n\n`,
    `\t\t\t\t// process the result of raycast\n\n`,
    `\t\t\t\tfor ( let i = 0, l = _instanceIntersects.length; i < l; i ++ ) {\n\n`,
    `\t\t\t\t\tconst intersect = _instanceIntersects[ i ];\n`,
    `\t\t\t\t\tintersect.instanceId = instanceId;\n`,
    `\t\t\t\t\tintersect.object = this;\n`,
    `\t\t\t\t\tintersects.push( intersect );\n\n`,
    `\t\t\t\t}\n\n`,
    `\t\t\t\t_instanceIntersects.length = 0;\n\n`,
    `\t\t\t}\n\n`,
    `\t\t} finally {\n\n`,
    `\t\t\t// [GARAM] Do not retain retired scenes through material shader callbacks.\n`,
    `\t\t\t${meshIdent}.geometry = null;\n`,
    `\t\t\t${meshIdent}.material = null;\n`,
    `\t\t\t_instanceIntersects.length = 0;\n\n`,
    `\t\t}\n\n`,
    `\t}`,
  ].join('');

  // Normalize CRLF if present cleanly for exact matching
  const hasCrlf = src.includes('\r\n');
  const norm = hasCrlf ? src.replace(/\r\n/g, '\n') : src;
  // Also tolerate single vs double blank line after `raycast( raycaster, intersects ) {`
  const variants = [target, target.replace('raycast( raycaster, intersects ) {\n\t\tconst', 'raycast( raycaster, intersects ) {\n\n\t\tconst')];
  let matched = null;
  for (const v of variants) {
    if (norm.includes(v)) {
      matched = v;
      break;
    }
  }
  if (!matched) return 'pattern-not-found';

  const patched = norm.replace(matched, replacement);
  fs.writeFileSync(filePath, hasCrlf ? patched.replace(/\n/g, '\r\n') : patched, 'utf8');
  return 'patched';
}

function patchMinified(filePath) {
  if (!fs.existsSync(filePath)) return 'missing';
  const src = fs.readFileSync(filePath, 'utf8');
  const marker = '/*garam-raycast-cleanup*/';
  if (src.includes(marker)) return 'already-patched';

  const re = /raycast\((\w+),(\w+)\)\{const (\w+)=this\.matrixWorld,(\w+)=this\.count;if\((\w+)\.geometry=this\.geometry,\5\.material=this\.material,void 0!==\5\.material&&\(null===this\.boundingSphere&&this\.computeBoundingSphere\(\),(\w+)\.copy\(this\.boundingSphere\),\6\.applyMatrix4\(\3\),!1!==\1\.ray\.intersectsSphere\(\6\)\)\)for\(let (\w+)=0;\7<\4;\7\+\+\)\{this\.getMatrixAt\(\7,(\w+)\),(\w+)\.multiplyMatrices\(\3,\8\),\5\.matrixWorld=\9,\5\.raycast\(\1,(\w+)\);for\(let \1=0,\3=\10\.length;\1<\3;\1\+\+\)\{const \3=\10\[\1\];\3\.instanceId=\7,\3\.object=this,\2\.push\(\3\)\}\10\.length=0\}\}/;

  const match = src.match(re);
  if (!match) return 'pattern-not-found';
  const [full, r, ints, mw, cnt, mIdent, spIdent, idxVar, locMat, wMat, instInts] = match;
  const rep =
    `raycast(${r},${ints}){if(void 0===this.material)return;const ${mw}=this.matrixWorld,${cnt}=this.count;` +
    `(null===this.boundingSphere&&this.computeBoundingSphere(),${spIdent}.copy(this.boundingSphere),${spIdent}.applyMatrix4(${mw}),!1!==${r}.ray.intersectsSphere(${spIdent}))` +
    `&&( (${mIdent}.geometry=this.geometry,${mIdent}.material=this.material),` +
    `(() => {try{for(let ${idxVar}=0;${idxVar}<${cnt};${idxVar}++){this.getMatrixAt(${idxVar},${locMat}),${wMat}.multiplyMatrices(${mw},${locMat}),${mIdent}.matrixWorld=${wMat},${mIdent}.raycast(${r},${instInts});for(let t=0,i=${instInts}.length;t<i;t++){const i=${instInts}[t];i.instanceId=${idxVar},i.object=this,${ints}.push(i)}${instInts}.length=0}}finally{${marker}${mIdent}.geometry=null,${mIdent}.material=null,${instInts}.length=0}})() )}`;

  fs.writeFileSync(filePath, src.replace(full, rep), 'utf8');
  return 'patched';
}

function main() {
  if (!fs.existsSync(threeRoot)) {
    console.log('[patch-three] three not installed yet, skipping.');
    return;
  }
  const results = {
    'src/objects/InstancedMesh.js': patchUnminified(path.join(threeRoot, 'src/objects/InstancedMesh.js'), '_mesh', '_sphere'),
    'build/three.core.js': patchUnminified(path.join(threeRoot, 'build/three.core.js'), '_mesh$1', '_sphere$4'),
    'build/three.cjs': patchUnminified(path.join(threeRoot, 'build/three.cjs'), '_mesh$1', '_sphere$4'),
    'build/three.core.min.js': patchMinified(path.join(threeRoot, 'build/three.core.min.js')),
  };
  console.log('[patch-three] InstancedMesh raycast cleanup:', results);
}

main();
