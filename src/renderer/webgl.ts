import type { ShaderBackend, MagicCircleParams, UniformSnapshot } from '../core/types.js';
import { VERT_GLSL, FRAG_GLSL } from './glsl.js';
import { buildGlyphAtlas } from './glyphAtlas.js';

/** WebGL2 fallback backend. Renders the procedural magic circle on a fullscreen triangle. */
export class WebGLBackend implements ShaderBackend {
  readonly canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private uData: WebGLUniformLocation | null = null;
  private uAtlas: WebGLUniformLocation | null = null;
  private tex: WebGLTexture | null = null;
  private params: MagicCircleParams | null = null;
  private lost = false;

  constructor(canvas?: HTMLCanvasElement) {
    this.canvas = canvas ?? document.createElement('canvas');
  }

  async init(): Promise<boolean> {
    const gl = this.canvas.getContext('webgl2', {
      premultipliedAlpha: true,
      alpha: true,
      antialias: true,
      powerPreference: 'low-power',
    }) as WebGL2RenderingContext | null;
    if (!gl) return false;
    this.gl = gl;

    try {
      this.program = compile(gl, VERT_GLSL, FRAG_GLSL);
    } catch {
      return false;
    }

    const buf = gl.createBuffer();
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    // Fullscreen triangle covering the clip-space viewport.
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(this.program, 'a_pos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    // Some implementations (ANGLE/SwiftShader) only expose the array's first
    // element name, so fall back to 'uData[0]'.
    this.uData =
      gl.getUniformLocation(this.program, 'uData') ??
      gl.getUniformLocation(this.program, 'uData[0]');
    this.uAtlas = gl.getUniformLocation(this.program, 'uAtlas');

    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // premultiplied alpha

    this.canvas.addEventListener('webglcontextlost', this.onLost as EventListener);
    return true;
  }

  rebuildAtlas(params: MagicCircleParams): void {
    this.params = params;
    const gl = this.gl;
    if (!gl || !this.tex) return;
    const atlas = buildGlyphAtlas(params);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
  }

  resize(cssSize: number, dpr: number): void {
    const px = Math.max(1, Math.round(cssSize * dpr));
    this.canvas.width = px;
    this.canvas.height = px;
    this.canvas.style.width = `${cssSize}px`;
    this.canvas.style.height = `${cssSize}px`;
    this.gl?.viewport(0, 0, px, px);
  }

  render(uniforms: UniformSnapshot): void {
    const gl = this.gl;
    if (!gl || !this.program || this.lost) return;
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    if (this.uAtlas) gl.uniform1i(this.uAtlas, 0);
    if (this.uData) gl.uniform4fv(this.uData, uniforms);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  destroy(): void {
    this.canvas.removeEventListener('webglcontextlost', this.onLost as EventListener);
    const gl = this.gl;
    if (gl) {
      if (this.program) gl.deleteProgram(this.program);
      if (this.tex) gl.deleteTexture(this.tex);
      if (this.vao) gl.deleteVertexArray(this.vao);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    this.gl = null;
    this.program = null;
    this.tex = null;
    this.vao = null;
  }

  private onLost = (e: Event): void => {
    e.preventDefault();
    this.lost = true;
  };
}

function compile(gl: WebGL2RenderingContext, vertSrc: string, fragSrc: string): WebGLProgram {
  const vert = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
  const frag = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  const program = gl.createProgram()!;
  gl.attachShader(program, vert);
  gl.attachShader(program, frag);
  gl.linkProgram(program);
  gl.deleteShader(vert);
  gl.deleteShader(frag);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(`magic-loading: program link failed: ${log}`);
  }
  return program;
}

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const shader = gl.createShader(type)!;
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`magic-loading: shader compile failed: ${log}`);
  }
  return shader;
}
