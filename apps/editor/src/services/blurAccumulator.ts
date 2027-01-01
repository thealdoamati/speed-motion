/**
 * Average of motion blur subframes in floating point (WebGL2).
 * Adding on a 2D canvas (8 bits) rounded each sample and changed the layer color while it
 * moved: card backgrounds "flickered" when the blur turned on and off.
 */

const VERT = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
const FRAG = `#version 300 es
precision highp float;
uniform sampler2D src;
uniform float weight;
uniform bool flip;
out vec4 color;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  if (flip) p.y = textureSize(src, 0).y - 1 - p.y;
  color = texelFetch(src, p, 0) * weight;
}`;

interface Accumulator {
  gl: WebGL2RenderingContext;
  canvas: HTMLCanvasElement;
  weight: WebGLUniformLocation | null;
  flip: WebGLUniformLocation | null;
  input: WebGLTexture;
  sum: WebGLTexture;
  fbo: WebGLFramebuffer;
}

let acc: Accumulator | null | undefined;

function create(): Accumulator | null {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true });
  if (!gl || !gl.getExtension('EXT_color_buffer_float')) return null;
  const program = gl.createProgram()!;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERT],
    [gl.FRAGMENT_SHADER, FRAG],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const texture = () => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return t;
  };
  return {
    gl,
    canvas,
    weight: gl.getUniformLocation(program, 'weight'),
    flip: gl.getUniformLocation(program, 'flip'),
    input: texture(),
    sum: texture(),
    fbo: gl.createFramebuffer()!,
  };
}

/**
 * Average of `samples` images: `drawSample(i)` returns the canvas (w×h) of sample i.
 * Returns `null` if the browser has no WebGL2 with float rendering.
 */
export function averageFrames(
  w: number,
  h: number,
  samples: number,
  drawSample: (i: number) => HTMLCanvasElement,
): HTMLCanvasElement | null {
  if (acc === undefined || acc?.gl.isContextLost()) acc = create();
  if (!acc) return null;
  const { gl, canvas } = acc;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    gl.bindTexture(gl.TEXTURE_2D, acc.sum);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, acc.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, acc.sum, 0);
  }
  gl.viewport(0, 0, w, h);
  gl.bindFramebuffer(gl.FRAMEBUFFER, acc.fbo);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE);
  gl.uniform1f(acc.weight, 1 / samples);
  gl.uniform1i(acc.flip, 1); // 2D canvas has its origin at the top
  gl.bindTexture(gl.TEXTURE_2D, acc.input);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  for (let i = 0; i < samples; i++) {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, drawSample(i));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.disable(gl.BLEND);
  gl.uniform1f(acc.weight, 1);
  gl.uniform1i(acc.flip, 0);
  gl.bindTexture(gl.TEXTURE_2D, acc.sum);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  return canvas;
}
