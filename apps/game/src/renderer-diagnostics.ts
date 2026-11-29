export function isSoftwareRenderer(name: string) {
  return /swiftshader|llvmpipe|softpipe|software rasterizer|software renderer|microsoft basic render/i.test(
    name,
  );
}

/** Report the adapter backing the game's actual context, never a second probe. */
export function rendererDiagnostics(gl: WebGLRenderingContext | WebGL2RenderingContext) {
  let name = "Renderer information unavailable";
  try {
    // Firefox reports the (sanitized) adapter through RENDERER and deprecates
    // the debug extension; Chromium and WebKit report a "WebKit WebGL" placeholder.
    const basic = String(gl.getParameter(gl.RENDERER) || "");
    const extension =
      !basic || basic === "WebKit WebGL" ? gl.getExtension("WEBGL_debug_renderer_info") : null;
    name = String((extension ? gl.getParameter(extension.UNMASKED_RENDERER_WEBGL) : basic) || name);
  } catch {
    // Privacy settings can withhold the adapter description.
  }
  return {
    name,
    software: isSoftwareRenderer(name),
    preference: gl.getContextAttributes()?.powerPreference ?? "default",
  };
}
