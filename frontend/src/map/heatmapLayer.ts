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

// Each texel holds (value x known, known, unknown). Linear filtering blends neighbouring cells and
// neighbouring hours in one read; dividing by `known` averages only cells that have a forecast.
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
const float EDGE = 0.06;

vec4 bandColor(float index) {
  float nearest = floor(index + 0.5);
  float d = index - nearest;
  if (nearest >= 1.0 && nearest <= 4.0 && abs(d) < EDGE) {
    int k = int(nearest);
    return mix(u_colors[k - 1], u_colors[k], smoothstep(-EDGE, EDGE, d));
  }
  return u_colors[int(clamp(floor(index), 0.0, 4.0))];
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
  vec4 texel = texture(u_data, vec3(uv, u_time));
  float corridor = texel.g + texel.b;
  if (corridor < 0.02) discard;

  vec4 color = vec4(0.0);
  if (texel.g > 0.004) {
    float value = texel.r / texel.g * 255.0;
    color = u_bands == 1 ? bandColor(value / 50.0) : rampColor(value);
  }
  float stripe = step(0.5, fract((gl_FragCoord.x + gl_FragCoord.y) / 12.0));
  color = mix(color, vec4(0.55, 0.58, 0.62, 0.18 + 0.22 * stripe), texel.b / corridor);
  float alpha = color.a * smoothstep(0.1, 0.55, corridor);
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
