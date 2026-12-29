import type { ShaderBackend, MagicCircleParams, UniformSnapshot } from '../core/types.js';
import { VERT_GLSL, FRAG_GLSL } from './glsl.js';
import { buildGlyphAtlas } from './glyphAtlas.js';

/**
 * One WebGL2 context for the whole page. Browsers cap live contexts (~16) and
 * silently kill the oldest beyond that, so every element renders here and
 * copies the result to its own 2D canvas.
 */
class SharedGL {
  /** Bumped whenever GPU objects are recreated; textures from older generations are dead. */
  generation = 0;
  users = 0;
  private program: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private uData: WebGLUniformLocation | null = null;

  private constructor(
    readonly gl: WebGL2RenderingContext,
    readonly canvas: HTMLCanvasElement,
  ) {}

  static create(): SharedGL | null {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', {
      premultipliedAlpha: true,
      alpha: true,
      antialias: false, // the shader antialiases its own strokes
      powerPreference: 'low-power',
    });
    if (!gl) return null;
    const shared = new SharedGL(gl, canvas);
    try {
      shared.setup();
    } catch {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return null;
    }
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault()); // allow restore
    canvas.addEventListener('webglcontextrestored', () => shared.setup());
    return shared;
  }

  private setup(): void {
    const gl = this.gl;
    this.program = compile(gl, VERT_GLSL, FRAG_GLSL);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    // Fullscreen triangle covering the clip-space viewport.
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(this.program, 'a_pos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    gl.useProgram(this.program);
    // Some implementations (ANGLE/SwiftShader) only expose the array's first
    // element name, so fall back to 'uData[0]'.
    this.uData =
      gl.getUniformLocation(this.program, 'uData') ??
      gl.getUniformLocation(this.program, 'uData[0]');
    gl.uniform1i(gl.getUniformLocation(this.program, 'uAtlas'), 0);
    this.generation++;
  }

  uploadAtlas(source: HTMLCanvasElement): WebGLTexture | null {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    return tex;
  }

  /** Draw a px×px circle into the bottom-left corner of the shared canvas. */
  draw(px: number, uniforms: UniformSnapshot, tex: WebGLTexture | null): void {
    const gl = this.gl;
    if (this.canvas.width < px || this.canvas.height < px) {
      this.canvas.width = this.canvas.height = px;
    }
    gl.viewport(0, 0, px, px);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform4fv(this.uData, uniforms);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  release(): void {
    // Keep the context for the next element, but not a large idle framebuffer.
    if (--this.users === 0) this.canvas.width = this.canvas.height = 1;
  }
}

let sharedGL: SharedGL | null = null;

/** WebGL2 fallback backend: shared context in, per-element 2D canvas out. */
export class WebGLBackend implements ShaderBackend {
  readonly canvas: HTMLCanvasElement;
  onLost: (() => void) | null = null; // the shared context restores itself
  onRestored: (() => void) | null = null;
  private redraw = () => this.onRestored?.();
  private shared: SharedGL | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private tex: WebGLTexture | null = null;
  private texGeneration = 0;
  private atlas: HTMLCanvasElement | null = null;

  constructor(canvas?: HTMLCanvasElement) {
    this.canvas = canvas ?? document.createElement('canvas');
  }

  async init(): Promise<boolean> {
    sharedGL ??= SharedGL.create();
    this.ctx = sharedGL && this.canvas.getContext('2d');
    if (!sharedGL || !this.ctx) return false;
    this.shared = sharedGL;
    this.shared.users++;
    this.shared.canvas.addEventListener('webglcontextrestored', this.redraw);
    return true;
  }

  rebuildAtlas(params: MagicCircleParams): void {
    this.atlas = buildGlyphAtlas(params, this.canvas.width);
    this.dropTexture();
  }

  resize(cssSize: number, dpr: number): void {
    const px = Math.max(1, Math.round(cssSize * dpr));
    this.canvas.width = px;
    this.canvas.height = px;
    this.canvas.style.width = `${cssSize}px`;
  }

  render(uniforms: UniformSnapshot): void {
    const { shared, ctx, atlas } = this;
    if (!shared || !ctx || !atlas || shared.gl.isContextLost()) return;
    if (!this.tex || this.texGeneration !== shared.generation) {
      this.tex = shared.uploadAtlas(atlas);
      this.texGeneration = shared.generation;
    }
    const px = this.canvas.width;
    shared.draw(px, uniforms, this.tex);
    ctx.clearRect(0, 0, px, px);
    // Must happen in the same task as the draw: the GL buffer is not preserved.
    ctx.drawImage(shared.canvas, 0, shared.canvas.height - px, px, px, 0, 0, px, px);
  }

  destroy(): void {
    this.dropTexture();
    this.shared?.canvas.removeEventListener('webglcontextrestored', this.redraw);
    this.shared?.release();
    this.shared = null;
    this.ctx = null;
    this.atlas = null;
  }

  private dropTexture(): void {
    if (this.shared && this.tex && this.texGeneration === this.shared.generation) {
      this.shared.gl.deleteTexture(this.tex);
    }
    this.tex = null;
  }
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
