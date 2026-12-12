import { type CustomLayerInterface, type CustomRenderMethodInput, type Map as MapLibreMap, MercatorCoordinate } from 'maplibre-gl'
import type { HeatmapMsg } from '../api/types'
import type { Layer } from '../state/store'
import { RAMPS, type Ramp } from './ramps'
import { buildTexels } from './texels'

const VERTEX = `#version 300 es
uniform mat4 u_matrix;
in vec2 a_merc;
out vec2 v_merc;
void main() {
  v_merc = a_merc;
  gl_Position = u_matrix * vec4(a_merc, 0.0, 1.0);
}`

// Each texel holds (value x known, known, unknown). Filtering blends neighbouring cells and hours;
// dividing by `known` averages only cells that have a forecast.
const FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler3D u_data;
uniform vec4 u_bounds;
uniform float u_time;
uniform int u_bands;
uniform float u_stops[6];
uniform vec4 u_colors[6];
in vec2 v_merc;
out vec4 fragColor;

const float PI = 3.141592653589793;

// Catmull-Rom passes through every cell's value, so a storm peak keeps its level; the result is
// clamped to the four nearest cells so it never overshoots. Time stays linear between hours.
vec4 catmullRom(float t) {
  float t2 = t * t;
  float t3 = t2 * t;
  return 0.5 * vec4(-t3 + 2.0 * t2 - t, 3.0 * t3 - 5.0 * t2 + 2.0, -3.0 * t3 + 4.0 * t2 + t, t3 - t2);
}

vec4 sampleSmooth(vec3 coord, out vec2 range) {
  vec2 size = vec2(textureSize(u_data, 0).xy);
  vec2 cell = coord.xy * size - 0.5;
  vec2 base = floor(cell);
  vec4 wx = catmullRom(cell.x - base.x);
  vec4 wy = catmullRom(cell.y - base.y);
  vec4 sum = vec4(0.0);
  vec4 lo = vec4(1.0);
  vec4 hi = vec4(0.0);
  range = vec2(1.0, 0.0);
  for (int j = 0; j < 4; j++) {
    for (int i = 0; i < 4; i++) {
      vec4 t = texture(u_data, vec3((base + vec2(i, j) - 0.5) / size, coord.z));
      sum += wx[i] * wy[j] * t;
      if ((i == 1 || i == 2) && (j == 1 || j == 2)) {
        lo = min(lo, t);
        hi = max(hi, t);
        if (t.g > 0.004) range = vec2(min(range.x, t.r / t.g), max(range.y, t.r / t.g));
      }
    }
  }
  return clamp(sum, lo, hi);
}

// Bands start on whole numbers. Blending only across the pixel below each edge keeps outlines smooth
// while every value at or above a threshold gets its band's full colour.
vec4 bandColor(float index, float pixel) {
  int level = int(clamp(floor(index), 0.0, 4.0));
  vec4 color = u_colors[level];
  if (level < 4) {
    float edge = float(level + 1);
    color = mix(color, u_colors[level + 1], smoothstep(edge - max(pixel, 1e-4), edge, index));
  }
  return color;
}

vec4 rampColor(float v) {
  if (v <= u_stops[0]) return u_colors[0];
  for (int i = 1; i < 6; i++) {
    if (v <= u_stops[i]) {
      return mix(u_colors[i - 1], u_colors[i], (v - u_stops[i - 1]) / (u_stops[i] - u_stops[i - 1]));
    }
  }
  return u_colors[5];
}

void main() {
  float lon = v_merc.x * 360.0 - 180.0;
  float lat = degrees(2.0 * atan(exp(PI - 2.0 * PI * v_merc.y))) - 90.0;
  vec2 uv = (vec2(lon, lat) - u_bounds.xy) / u_bounds.zw;
  vec2 range;
  vec4 texel = sampleSmooth(vec3(uv, u_time), range);
  bool known = texel.g > 0.004 && range.x <= range.y;
  float value = known ? clamp(texel.r / texel.g, range.x, range.y) * 255.0 : 0.0;
  float pixel = fwidth(value);
  float corridor = texel.g + texel.b;
  if (corridor < 0.02) discard;

  vec4 color = vec4(0.0);
  if (known) color = u_bands == 1 ? bandColor(value / 50.0, pixel / 50.0) : rampColor(value);
  float stripe = step(0.5, fract((gl_FragCoord.x + gl_FragCoord.y) / 12.0));
  color = mix(color, vec4(0.55, 0.58, 0.62, 0.18 + 0.22 * stripe), texel.b / corridor);
  vec2 inset = min(uv, 1.0 - uv) * vec2(textureSize(u_data, 0).xy);
  float border = smoothstep(0.0, 2.0, min(inset.x, inset.y));
  float alpha = color.a * smoothstep(0.1, 0.55, corridor) * border;
  fragColor = vec4(color.rgb * alpha, alpha);
}`

function compile(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type)!
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader')
  return shader
}

/**
 * Weather along the corridor as one quad and one 3D texture (columns x rows x 49 hours).
 * Moving the slider only changes a uniform; the GPU interpolates in space and time.
 */
export class HeatmapLayer implements CustomLayerInterface {
  readonly id = 'weather-heatmap'
  readonly type = 'custom'
  readonly renderingMode = '2d'

  private map?: MapLibreMap
  private program?: WebGLProgram
  private vao?: WebGLVertexArrayObject
  private buffer?: WebGLBuffer
  private texture?: WebGLTexture
  private uniforms: Record<string, WebGLUniformLocation | null> = {}
  private msg: HeatmapMsg | null = null
  private layer: Layer = 'risk'
  private hour = 0
  private stale = false

  onAdd(map: MapLibreMap, gl: WebGL2RenderingContext) {
    this.map = map
    const program = gl.createProgram()!
    gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX))
    gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT))
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'link')
    this.program = program
    for (const name of ['u_matrix', 'u_data', 'u_bounds', 'u_time', 'u_bands', 'u_stops', 'u_colors']) {
      this.uniforms[name] = gl.getUniformLocation(program, name)
    }
    this.buffer = gl.createBuffer()!
    this.vao = gl.createVertexArray()!
    gl.bindVertexArray(this.vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer)
    const position = gl.getAttribLocation(program, 'a_merc')
    gl.enableVertexAttribArray(position)
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)
    gl.bindVertexArray(null)
    this.texture = gl.createTexture()!
    this.stale = true
  }

  onRemove(_map: MapLibreMap, gl: WebGL2RenderingContext) {
    if (this.program) gl.deleteProgram(this.program)
    if (this.buffer) gl.deleteBuffer(this.buffer)
    if (this.vao) gl.deleteVertexArray(this.vao)
    if (this.texture) gl.deleteTexture(this.texture)
  }

  setData(msg: HeatmapMsg | null, layer: Layer) {
    if (msg === this.msg && layer === this.layer) return
    this.msg = msg
    this.layer = layer
    this.stale = true
    this.map?.triggerRepaint()
  }

  setHour(hour: number) {
    this.hour = hour
    this.map?.triggerRepaint()
  }

  private upload(gl: WebGL2RenderingContext, msg: HeatmapMsg) {
    const { west, south, step_deg: step, cols, rows, frames } = msg
    const corners = [
      [west, south],
      [west + cols * step, south],
      [west, south + rows * step],
      [west + cols * step, south + rows * step],
    ].map(([lon, lat]) => MercatorCoordinate.fromLngLat([lon, lat]))
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer!)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(corners.flatMap((c) => [c.x, c.y])), gl.STATIC_DRAW)

    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_3D, this.texture!)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, cols, rows, frames, 0, gl.RGBA, gl.UNSIGNED_BYTE, buildTexels(msg, this.layer))
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) {
      gl.texParameteri(gl.TEXTURE_3D, wrap, gl.CLAMP_TO_EDGE)
    }
    this.stale = false
  }

  render(gl: WebGL2RenderingContext, options: CustomRenderMethodInput) {
    const msg = this.msg
    if (!msg || !this.program) return
    if (this.stale) this.upload(gl, msg)

    const ramp: Ramp = RAMPS[this.layer]
    gl.useProgram(this.program)
    gl.uniformMatrix4fv(this.uniforms.u_matrix, false, options.defaultProjectionData.mainMatrix as Float32Array)
    gl.uniform4f(this.uniforms.u_bounds, msg.west, msg.south, msg.cols * msg.step_deg, msg.rows * msg.step_deg)
    gl.uniform1f(this.uniforms.u_time, (this.hour + 0.5) / msg.frames)
    gl.uniform1i(this.uniforms.u_bands, this.layer === 'risk' ? 1 : 0)
    gl.uniform1fv(this.uniforms.u_stops, ramp.stops.map((s) => s * ramp.scale))
    gl.uniform4fv(this.uniforms.u_colors, ramp.colors.flat())
    gl.uniform1i(this.uniforms.u_data, 0)

    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_3D, this.texture!)
    gl.bindVertexArray(this.vao!)
    gl.disable(gl.DEPTH_TEST)
    gl.disable(gl.STENCIL_TEST)
    gl.disable(gl.CULL_FACE)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    gl.bindVertexArray(null)
  }
}
