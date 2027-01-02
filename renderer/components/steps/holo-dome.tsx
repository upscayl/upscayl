import { useEffect, useRef } from "react";
import type { MotionValue } from "motion/react";

const VERTEX = `
  attribute vec2 corner;
  void main() {
    gl_Position = vec4(corner, 0.0, 1.0);
  }
`;

const LOOP_SECONDS = 14;

const FRAGMENT = `
  precision highp float;
  uniform vec2 size;
  uniform float time;
  uniform vec2 lamp;
  uniform float near;
  uniform vec4 drift;
  uniform vec2 flick;
  uniform float lift;

  // Approximate the separated wavelengths of a white reflection.
  vec3 spectrum(float path) {
    vec3 phase = path / vec3(0.65, 0.535, 0.455);
    return 0.56 + 0.44 * cos(6.283185 * phase);
  }

  void main() {
    vec2 uv = 2.0 * gl_FragCoord.xy / size - 1.0;
    float aspect = size.x / size.y;
    vec2 p = uv * vec2(aspect, 1.0);

    // In units of the pill radius, the spine ends one radius from each tip.
    // Blend the end caps into a gently crowned face to keep reflections smooth.
    float end = abs(p.x) - (aspect - 1.0);
    float radius = min(1.0, length(vec2(max(end, 0.0), p.y)));
    float shoulder = 0.5 * (end + sqrt(end * end + 0.18));
    vec2 slope = vec2(sign(p.x) * shoulder, p.y);
    float depth = sqrt(max(0.0, 1.0 - radius * radius));
    vec3 n = normalize(vec3(slope * (0.35 + 0.55 * radius)
                         + vec2(0.31 * uv.x, 0.0), depth + 0.025));

    // The eye moves relative to the coating. The orbit continues under the
    // pointer, so releasing the button never resets the lighting.
    float press = max(0.0, -lift);
    float speed = min(1.0, length(flick));
    float steer = near * dot(lamp - 0.5, vec2(2.3, -1.1));
    float turn = time + 0.24 * drift.x + steer + 0.43 * flick.x;
    vec2 orbit = vec2(sin(turn), cos(turn));
    vec2 tilt = mix(0.32 * orbit, (lamp - 0.5) * 1.65 + 0.20 * orbit, near);
    tilt += 0.24 * flick;
    vec3 eye = normalize(vec3(tilt, 1.65));
    vec3 ray = reflect(-eye, n);
    float grazing = 1.0 - clamp(dot(n, eye), 0.0, 1.0);

    // Measure clockwise distance around the capsule, starting at top center.
    // The straight runs and semicircles share the same speed at their joins.
    float spine = aspect - 1.0;
    float halfLoop = 2.0 * spine + 3.141593;
    float along = p.y >= 0.0 ? p.x : halfLoop - p.x;
    if (end > 0.0) {
      along = sign(p.x) * (spine + atan(end, p.y));
    }
    float azimuth = along * 3.141593 / halfLoop;
    float phase = azimuth - turn - 0.42 * tilt.x + 0.28 * tilt.y;
    float sweep = cos(phase);
    float twist = 1.570796 - turn + 0.38 * uv.x + 0.18 * drift.y;
    vec2 groove = vec2(cos(twist), sin(twist));
    float order = dot(ray.xy, groove) + 0.32 * dot(uv, orbit) + 0.32 * tilt.y;
    float path = 1.45 + 0.42 * order + 0.31 * grazing
               + 0.18 * sin(3.0 * uv.x + time + ray.y)
               + 0.12 * dot(ray.xy, flick) + 0.17 * press * radius;
    vec3 film = spectrum(path);
    film /= max(0.58, max(film.r, max(film.g, film.b)));

    // Reflect a tall, tilted window. Its bright edge splits into a spectrum
    // on the rounded glass, while its interior gives a soft wash of light.
    float pane = order + 0.32 * ray.z + 0.12 * drift.z + 0.19 * orbit.x;
    float window = smoothstep(0.35, 0.95, abs(pane));
    float seam = abs(pane) - 0.96;
    float fan = exp(-9.0 * seam * seam);
    float shine = exp(-1150.0 * seam * seam);
    float sky = smoothstep(-0.65, 0.75, dot(ray.xy, orbit));
    // A second, grazing reflection catches the far side of the rounded rim.
    float rim = pow(radius, 8.0);
    float grazingLight = smoothstep(0.63, 1.0, sweep) * smoothstep(0.4, 0.65, radius);
    float ridge = radius - 0.82 - 0.18 * sin(phase + 0.2 * drift.w) - 0.07 * ray.z;
    ridge += 0.16 * press + 0.09 * speed * sin(3.0 * phase);
    float lip = exp(-460.0 * ridge * ridge) * grazingLight;
    float face = smoothstep(0.18, 0.98, length(uv * vec2(1.27, 0.88)));
    float coating = (0.07 + 0.12 * window + 0.34 * fan) * (0.16 + 0.84 * face);
    coating += 0.19 * grazingLight * exp(-24.0 * ridge * ridge);
    float white = shine * sky * face * 0.24
                + 0.55 * lip + rim * (0.08 + 0.24 * sky);
    // Pointer motion steers the reflection without increasing its brightness.
    float alpha = 0.48 * min(0.96, coating + white + 0.31 * rim);
    vec3 pearl = mix(film, vec3(0.67, 0.75, 1.0), 0.45 - 0.16 * rim);
    vec3 color = mix(pearl, vec3(0.96, 0.98, 1.0), min(0.92, 1.29 * white));
    gl_FragColor = vec4(color * alpha, alpha);
  }
`;

function HoloDome({
  still,
  lift,
}: {
  still: boolean;
  lift: MotionValue<number>;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const gl = canvas.getContext("webgl");
    const button = canvas.closest("button");
    if (!gl) return;

    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, FRAGMENT],
    ] as const) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    gl.useProgram(program);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const size = gl.getUniformLocation(program, "size");
    const time = gl.getUniformLocation(program, "time");
    const lamp = gl.getUniformLocation(program, "lamp");
    const near = gl.getUniformLocation(program, "near");
    const drift = gl.getUniformLocation(program, "drift");
    const flick = gl.getUniformLocation(program, "flick");
    const glassLift = gl.getUniformLocation(program, "lift");
    // Randomize once per mount. Whole harmonics keep the loop seamless.
    const phases = Array.from({ length: 4 }, () => Math.random() * 2 * Math.PI);
    const wander = (turn: number, index: number) =>
      0.65 * Math.sin(turn * (1 + (index % 2)) + phases[index]) +
      0.35 * Math.sin(turn * (3 + index) + phases[(index + 1) % 4]);
    let x = 0.5;
    let y = 0.5;
    let vx = 0;
    let vy = 0;
    let tracking = false;
    let over = false;
    const track = () => {
      over = true;
    };
    const leave = () => {
      over = false;
      tracking = false;
    };
    if (!still) {
      button.addEventListener("pointermove", track);
      button.addEventListener("pointerleave", leave);
      button.addEventListener("pointercancel", leave);
    }
    let hover = 0;
    let frame = 0;
    let last = performance.now();

    const draw = (now: number) => {
      const seconds = still ? 0 : now / 1000;
      const turn = (seconds % LOOP_SECONDS) * ((2 * Math.PI) / LOOP_SECONDS);
      const dt = Math.max(0, now - last);
      last = now;
      // Only the extra flick decays. The main reflection follows the pointer directly.
      const decay = Math.exp(-dt / 105);
      vx *= decay;
      vy *= decay;
      if (over) {
        const prevX = x;
        const prevY = y;
        x = Number(button.style.getPropertyValue("--mouse-x")) / 100;
        y = 1 - Number(button.style.getPropertyValue("--mouse-y")) / 100;
        if (tracking) {
          vx += (x - prevX) * 3;
          vy += y - prevY;
        }
        tracking = true;
      }
      hover += (Number(over) - hover) * (1 - Math.exp(-dt / (over ? 35 : 160)));
      if (Math.abs(Number(over) - hover) < 0.001) hover = Number(over);

      const width = Math.round(
        (canvas.height * canvas.clientWidth) / canvas.clientHeight,
      );
      if (canvas.width !== width) {
        canvas.width = width;
        gl.viewport(0, 0, width, canvas.height);
      }
      gl.uniform2f(size, canvas.width, canvas.height);
      gl.uniform1f(time, turn);
      if (!still) {
        gl.uniform4f(
          drift,
          wander(turn, 0),
          wander(turn, 1),
          wander(turn, 2),
          wander(turn, 3),
        );
      }
      gl.uniform2f(lamp, x, y);
      gl.uniform2f(flick, Math.tanh(vx), Math.tanh(vy));
      gl.uniform1f(glassLift, still ? 0 : lift.get());
      gl.uniform1f(near, hover);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!still) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      button.removeEventListener("pointermove", track);
      button.removeEventListener("pointerleave", leave);
      button.removeEventListener("pointercancel", leave);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    };
  }, [still, lift]);

  return (
    <canvas
      ref={canvasRef}
      height={112}
      className="absolute inset-0 size-full rounded-[inherit] opacity-45"
    />
  );
}

export default HoloDome;
