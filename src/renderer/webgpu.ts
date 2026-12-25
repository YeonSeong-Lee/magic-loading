import type { ShaderBackend, MagicCircleParams, UniformSnapshot } from '../core/types.js';
import { WGSL_SHADER } from './wgsl.js';
import { buildGlyphAtlas, ATLAS_WIDTH, ATLAS_HEIGHT } from './glyphAtlas.js';
import { UNIFORM_BYTE_LENGTH } from './uniforms.js';

// WebGPU types are not in the standard DOM lib; we stay dependency-free by
// treating GPU objects as `any`. The public surface (ShaderBackend) is typed.

interface SharedGPU {
  device: any;
  format: string;
  pipeline: any;
  sampler: any;
  /** Backends to notify when the device dies. */
  users: Set<WebGPUBackend>;
}

/** One device + pipeline for the whole page; elements only own a canvas context. */
let sharedGPU: Promise<SharedGPU | null> | null = null;
let deviceLosses = 0;
/** A GPU that keeps crashing is not worth retrying — fall through to WebGL. */
const MAX_DEVICE_LOSSES = 3;

async function createSharedGPU(): Promise<SharedGPU | null> {
  const gpu = (navigator as any).gpu;
  if (!gpu || deviceLosses >= MAX_DEVICE_LOSSES) return null;
  try {
    const adapter = await gpu.requestAdapter({ powerPreference: 'low-power' });
    if (!adapter) return null;
    const device = await adapter.requestDevice();
    const format = gpu.getPreferredCanvasFormat();
    const module = device.createShaderModule({ code: WGSL_SHADER });
    const blend = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' };
    // Async creation rejects on shader errors, so a bad driver falls back to
    // WebGL instead of leaving a blank canvas.
    const pipeline = await device.createRenderPipelineAsync({
      layout: 'auto',
      vertex: { module, entryPoint: 'vs' },
      fragment: {
        module,
        entryPoint: 'fs',
        targets: [{ format, blend: { color: blend, alpha: blend } }],
      },
      primitive: { topology: 'triangle-list' },
    });
    const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    const shared: SharedGPU = { device, format, pipeline, sampler, users: new Set() };
    void device.lost.then(() => {
      deviceLosses++;
      sharedGPU = null;
      for (const user of [...shared.users]) user.onLost?.();
    });
    return shared;
  } catch {
    return null;
  }
}

/** Primary backend. Renders the procedural magic circle via a WGSL fullscreen triangle. */
export class WebGPUBackend implements ShaderBackend {
  readonly canvas: HTMLCanvasElement;
  onLost: (() => void) | null = null;
  private shared: SharedGPU | null = null;
  private device: any = null;
  private ctx: any = null;
  private pipeline: any = null;
  private uniformBuf: any = null;
  private texture: any = null;
  private bindGroup: any = null;

  constructor(canvas?: HTMLCanvasElement) {
    this.canvas = canvas ?? document.createElement('canvas');
  }

  async init(): Promise<boolean> {
    sharedGPU ??= createSharedGPU();
    const shared = await sharedGPU;
    if (!shared) {
      sharedGPU = null;
      return false;
    }
    try {
      const ctx = this.canvas.getContext('webgpu') as any;
      if (!ctx) return false;
      const { device, format } = shared;
      ctx.configure({ device, format, alphaMode: 'premultiplied' });
      const usage = (globalThis as any).GPUBufferUsage;
      this.uniformBuf = device.createBuffer({
        size: UNIFORM_BYTE_LENGTH,
        usage: usage.UNIFORM | usage.COPY_DST,
      });
      this.shared = shared;
      this.device = device;
      this.pipeline = shared.pipeline;
      this.ctx = ctx;
      shared.users.add(this);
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
        { binding: 2, resource: this.shared!.sampler },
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
    this.shared?.users.delete(this);
    this.shared = null;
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
