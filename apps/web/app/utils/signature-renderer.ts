/**
 * Draws a card's signature movie on a canvas with its transparency.
 *
 * The asset pipeline stores a movie with alpha as one opaque picture twice
 * as tall: the colour on top and the alpha, as grey, below it, since Safari
 * ignores the alpha plane of a WebM. This puts the two halves together with
 * WebGL. A movie that is not stacked (data converted before the stacking) is
 * drawn with its own alpha, which browsers other than Safari keep.
 */
export interface SignatureRenderer {
  dispose(): void;
  /** Draws the movie's current frame; false when it cannot be drawn (no WebGL, no CORS). */
  draw(video: HTMLVideoElement): boolean;
}

const vertexSource = `
attribute vec2 position;
varying vec2 uv;
void main() {
  uv = vec2(position.x + 1.0, 1.0 - position.y) * 0.5;
  gl_Position = vec4(position, 0.0, 1.0);
}`;

const fragmentSource = `
precision mediump float;
uniform sampler2D movie;
uniform bool stacked;
varying vec2 uv;
void main() {
  vec4 color;
  float alpha;
  if (stacked) {
    color = texture2D(movie, vec2(uv.x, uv.y * 0.5));
    alpha = texture2D(movie, vec2(uv.x, 0.5 + uv.y * 0.5)).g;
  } else {
    color = texture2D(movie, uv);
    alpha = color.a;
  }
  gl_FragColor = vec4(color.rgb * alpha, alpha);
}`;

/** Whether a movie is colour above alpha: twice the height of a 16:9 picture. */
export const isStacked = (width: number, height: number) =>
  height > width * 0.75;

export function createSignatureRenderer(
  canvas: HTMLCanvasElement,
): SignatureRenderer {
  let gl: null | WebGLRenderingContext = null;
  let stackedUniform: null | WebGLUniformLocation = null;
  let failed = false;

  function compile(
    context: WebGLRenderingContext,
    type: number,
    source: string,
  ) {
    const shader = context.createShader(type);
    if (!shader) throw new Error('WebGL could not create a shader');
    context.shaderSource(shader, source);
    context.compileShader(shader);
    if (!context.getShaderParameter(shader, context.COMPILE_STATUS))
      throw new Error(context.getShaderInfoLog(shader) ?? 'shader error');
    return shader;
  }

  function setUp() {
    const context = canvas.getContext('webgl', {
      alpha: true,
      antialias: false,
      depth: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
    });
    if (!context) return null;
    const program = context.createProgram();
    if (!program) return null;
    context.attachShader(
      program,
      compile(context, context.VERTEX_SHADER, vertexSource),
    );
    context.attachShader(
      program,
      compile(context, context.FRAGMENT_SHADER, fragmentSource),
    );
    context.linkProgram(program);
    if (!context.getProgramParameter(program, context.LINK_STATUS))
      throw new Error(context.getProgramInfoLog(program) ?? 'program error');
    context.useProgram(program);
    // Two triangles covering the canvas.
    context.bindBuffer(context.ARRAY_BUFFER, context.createBuffer());
    context.bufferData(
      context.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      context.STATIC_DRAW,
    );
    const position = context.getAttribLocation(program, 'position');
    context.enableVertexAttribArray(position);
    context.vertexAttribPointer(position, 2, context.FLOAT, false, 0, 0);
    // Movie sizes are not powers of two: no mipmaps, clamped edges.
    context.bindTexture(context.TEXTURE_2D, context.createTexture());
    for (const [name, value] of [
      [context.TEXTURE_MIN_FILTER, context.LINEAR],
      [context.TEXTURE_MAG_FILTER, context.LINEAR],
      [context.TEXTURE_WRAP_S, context.CLAMP_TO_EDGE],
      [context.TEXTURE_WRAP_T, context.CLAMP_TO_EDGE],
    ] as const)
      context.texParameteri(context.TEXTURE_2D, name, value);
    stackedUniform = context.getUniformLocation(program, 'stacked');
    return context;
  }

  return {
    draw(video) {
      if (failed) return false;
      try {
        gl ??= setUp();
      } catch {
        gl = null;
      }
      if (!gl) {
        failed = true;
        return false;
      }
      const width = video.videoWidth;
      const fullHeight = video.videoHeight;
      if (!width || !fullHeight) return true;
      const stacked = isStacked(width, fullHeight);
      const height = stacked ? fullHeight / 2 : fullHeight;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      gl.uniform1i(stackedUniform, stacked ? 1 : 0);
      try {
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          video,
        );
      } catch {
        // A movie served without CORS cannot be read back.
        failed = true;
        return false;
      }
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      return true;
    },
    dispose() {
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      gl = null;
    },
  };
}
