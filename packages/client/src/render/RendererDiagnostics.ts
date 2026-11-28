/**
 * Software WebGL detector & renderer diagnostic utility (ported from cs2go renderer-diagnostics.ts).
 */
export interface RendererDiagInfo {
  name: string;
  software: boolean;
  preference: string;
}

export function isSoftwareRenderer(name: string): boolean {
  return /swiftshader|llvmpipe|softpipe|software rasterizer|software renderer|microsoft basic render/i.test(
    name
  );
}

export function inspectRendererDiagnostics(
  gl: WebGLRenderingContext | WebGL2RenderingContext | null | undefined
): RendererDiagInfo {
  let name = 'Renderer information unavailable';
  let preference = 'default';
  if (!gl) {
    return { name, software: false, preference };
  }
  try {
    const basic = String(gl.getParameter(gl.RENDERER) || '');
    const ext =
      !basic || basic === 'WebKit WebGL' ? gl.getExtension('WEBGL_debug_renderer_info') : null;
    name = String((ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : basic) || name);
    preference = String(gl.getContextAttributes()?.powerPreference ?? 'default');
  } catch {
    // Privacy settings may withhold GPU adapter strings.
  }
  return {
    name,
    software: isSoftwareRenderer(name),
    preference,
  };
}
