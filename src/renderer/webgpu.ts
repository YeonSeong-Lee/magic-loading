import type { ShaderBackend, MagicCircleParams, UniformSnapshot } from '../core/types.js';
import { WGSL_SHADER } from './wgsl.js';
import { buildGlyphAtlas, ATLAS_WIDTH, ATLAS_HEIGHT } from './glyphAtlas.js';
import { UNIFORM_BYTE_LENGTH } from './uniforms.js';

// WebGPU types are not in the standard DOM lib; we stay dependency-free by
// treating GPU objects as `any`. The public surface (ShaderBackend) is typed.

/** Primary backend. Renders the procedural magic circle via a WGSL fullscreen triangle. */
export class WebGPUBackend implements ShaderBackend {
  readonly canvas: HTMLCanvasElement;
  private device: any = null;
  private ctx: any = null;
  private pipeline: any = null;
  private uniformBuf: any = null;
  private sampler: any = null;
  private texture: any = null;
  private bindGroup: any = null;
  private format = 'bgra8unorm';
  private destroyed = false;

  constructor(canvas?: HTMLCanvasElement) {
    this.canvas = canvas ?? document.createElement('canvas');
  }

  async init(): Promise<boolean> {
    const gpu = (navigator as any).gpu;
    if (!gpu) return false;
    const g = globalThis as any;
    try {
      const adapter = await gpu.requestAdapter({ powerPreference: 'low-power' });
      if (!adapter) return false;
      const device = await adapter.requestDevice();
      if (!device) return false;
      const ctx = this.canvas.getContext('webgpu') as any;
      if (!ctx) return false;

      this.device = device;
      this.ctx = ctx;
      this.format = gpu.getPreferredCanvasFormat();
      ctx.configure({ device, format: this.format, alphaMode: 'premultiplied' });

      const module = device.createShaderModule({ code: WGSL_SHADER });
      this.pipeline = device.createRenderPipeline({
        layout: 'auto',
        vertex: { module, entryPoint: 'vs' },
        fragment: {
          module,
          entryPoint: 'fs',
          targets: [
            {
              format: this.format,
              blend: {
                color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
                alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
              },
            },
          ],
        },
        primitive: { topology: 'triangle-list' },
      });

      this.uniformBuf = device.createBuffer({
        size: UNIFORM_BYTE_LENGTH,
        usage: g.GPUBufferUsage.UNIFORM | g.GPUBufferUsage.COPY_DST,
      });
      this.sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });

      device.lost?.then?.(() => {
        if (!this.destroyed) this.device = null;
      });
      return true;
    } catch {
      return false;
    }
  }

  rebuildAtlas(params: MagicCircleParams): void {
    if (!this.device) return;
    const g = globalThis as any;
    const atlas = buildGlyphAtlas(params);
    try {
      this.texture?.destroy?.();
    } catch {
      /* noop */
    }
    this.texture = this.device.createTexture({
      size: [ATLAS_WIDTH, ATLAS_HEIGHT, 1],
      format: 'rgba8unorm',
      usage:
        g.GPUTextureUsage.TEXTURE_BINDING |
        g.GPUTextureUsage.COPY_DST |
        g.GPUTextureUsage.RENDER_ATTACHMENT,
    });
    this.device.queue.copyExternalImageToTexture(
      { source: atlas },
      { texture: this.texture },
      [ATLAS_WIDTH, ATLAS_HEIGHT],
    );
    this.bindGroup = this.device.createBindGroup({
      layout: this.pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniformBuf } },
        { binding: 1, resource: this.texture.createView() },
        { binding: 2, resource: this.sampler },
      ],
    });
  }

  resize(cssSize: number, dpr: number): void {
    const px = Math.max(1, Math.round(cssSize * dpr));
    this.canvas.width = px;
    this.canvas.height = px;
    this.canvas.style.width = `${cssSize}px`;
    this.canvas.style.height = `${cssSize}px`;
  }

  render(uniforms: UniformSnapshot): void {
    const device = this.device;
    const ctx = this.ctx;
    if (!device || !ctx || !this.pipeline || !this.bindGroup) return;

    device.queue.writeBuffer(this.uniformBuf, 0, uniforms);

    let view: any;
    try {
      view = ctx.getCurrentTexture().createView();
    } catch {
      return;
    }
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        { view, clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: 'clear', storeOp: 'store' },
      ],
    });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, this.bindGroup);
    pass.draw(3);
    pass.end();
    device.queue.submit([encoder.finish()]);
  }

  destroy(): void {
    this.destroyed = true;
    try {
      this.texture?.destroy?.();
    } catch {
      /* noop */
    }
    try {
      this.uniformBuf?.destroy?.();
    } catch {
      /* noop */
    }
    try {
      this.ctx?.unconfigure?.();
    } catch {
      /* noop */
    }
    this.device = null;
    this.ctx = null;
    this.pipeline = null;
    this.bindGroup = null;
    this.texture = null;
  }
}
