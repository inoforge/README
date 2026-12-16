"use strict";

(() => {
  const project = window.showcaseProject;
  const canvas = document.querySelector("canvas");
  const group = document.querySelector(".viewport");
  const note = document.querySelector(".stage-note");
  const controls = document.querySelector(".controls");
  const orbitButton = document.querySelector("[data-view='orbit']");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const initial = { yaw: -0.54, pitch: 0.48, zoom: 1 };
  const current = { ...initial };
  const target = { ...initial };
  const markers = [...document.querySelectorAll(".marker")];
  const selectors = [...document.querySelectorAll("[data-feature]")];
  const activeTitle = document.querySelector("#active-title");
  const activeCopy = document.querySelector("#active-copy");
  let orbiting = false;
  let request = 0;
  let previousTime = 0;
  let drag;
  let width = 1;
  let height = 1;
  let scale = 0.32;
  let renderer;

  function tilt(x, y, z, angle) {
    const cosYaw = Math.cos(angle.yaw);
    const sinYaw = Math.sin(angle.yaw);
    const cosPitch = Math.cos(angle.pitch);
    const sinPitch = Math.sin(angle.pitch);
    const depth = -x * sinYaw + z * cosYaw;
    return [
      x * cosYaw + z * sinYaw,
      y * cosPitch - depth * sinPitch,
      y * sinPitch + depth * cosPitch,
    ];
  }

  function rgba(hex, shade) {
    const value = Number.parseInt(hex.slice(1), 16);
    return [16, 8, 0].map((shift) =>
      Math.min(1, (((value >> shift) & 255) / 255) * shade),
    );
  }

  const triangles = [];
  const tone = [0.63, 0.91, 0.56, 0.8, 1.13, 0.44];
  function polygon(points, color, shade) {
    for (let index = 1; index < points.length - 1; index += 1) {
      triangles.push({
        points: [points[0], points[index], points[index + 1]],
        color: rgba(color, shade),
      });
    }
  }

  function block([x, y, z, w, h, d, color, angle = 0]) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const corners = [
      [-1, -1, -1],
      [1, -1, -1],
      [1, 1, -1],
      [-1, 1, -1],
      [-1, -1, 1],
      [1, -1, 1],
      [1, 1, 1],
      [-1, 1, 1],
    ].map(([a, b, e]) => [
      x + (a * w * c) / 2 + (e * d * s) / 2,
      y + (b * h) / 2,
      z - (a * w * s) / 2 + (e * d * c) / 2,
    ]);
    [
      [1, 0, 3, 2],
      [4, 5, 6, 7],
      [0, 4, 7, 3],
      [5, 1, 2, 6],
      [3, 7, 6, 2],
      [0, 1, 5, 4],
    ].forEach((face, index) =>
      polygon(
        face.map((corner) => corners[corner]),
        color,
        tone[index],
      ),
    );
  }

  function cylinder([x, y, z, radius, thickness, color, axis = "y"]) {
    const segments = 28;
    const ring = (height) =>
      Array.from({ length: segments }, (_, index) => {
        const angle = (index / segments) * Math.PI * 2;
        const u = Math.cos(angle) * radius;
        const v = Math.sin(angle) * radius;
        return axis === "x"
          ? [x + height, y + u, z + v]
          : [x + u, y + height, z + v];
      });
    const bottom = ring(-thickness / 2);
    const top = ring(thickness / 2);
    polygon(bottom, color, 0.47);
    polygon(top, color, 1.05);
    for (let index = 0; index < segments; index += 1) {
      const next = (index + 1) % segments;
      polygon(
        [bottom[index], bottom[next], top[next], top[index]],
        color,
        0.69 + 0.22 * Math.sin((index / segments) * Math.PI * 2),
      );
    }
  }

  project.blocks.forEach(block);
  (project.cylinders || []).forEach(cylinder);

  function fallback() {
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    return () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const factor = (scale * current.zoom * canvas.height) / 2;
      const faces = triangles
        .map(({ points, color }) => {
          const view = points.map((point) =>
            tilt(point[0], point[1] - 0.28, point[2], current),
          );
          return {
            view,
            color,
            depth: view.reduce((sum, point) => sum + point[2], 0),
          };
        })
        .sort((a, b) => a.depth - b.depth);
      for (const { view, color } of faces) {
        ctx.beginPath();
        view.forEach(([x, y], index) => {
          const args = [
            canvas.width / 2 + x * factor,
            canvas.height / 2 - y * factor,
          ];
          if (index === 0) ctx.moveTo(...args);
          else ctx.lineTo(...args);
        });
        ctx.closePath();
        ctx.fillStyle =
          "rgb(" +
          color.map((channel) => Math.round(channel * 255)).join(",") +
          ")";
        ctx.fill();
      }
    };
  }

  function makeRenderer() {
    const gl = canvas.getContext("webgl", {
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: false,
    });
    if (!gl) return fallback();
    const shaders = [
      [
        gl.VERTEX_SHADER,
        `
        attribute vec3 position;
        attribute vec3 color;
        uniform vec4 camera;
        varying vec3 shade;
        void main() {
          vec3 p = position - vec3(0., .28, 0.);
          float cy = cos(camera.x), sy = sin(camera.x);
          float cp = cos(camera.y), sp = sin(camera.y);
          float d = -p.x * sy + p.z * cy;
          vec3 q = vec3(p.x * cy + p.z * sy, p.y * cp - d * sp, p.y * sp + d * cp);
          gl_Position = vec4(q.x * camera.z / camera.w, q.y * camera.z, -q.z * .07, 1.);
          shade = color;
        }`,
      ],
      [
        gl.FRAGMENT_SHADER,
        `
        precision mediump float;
        varying vec3 shade;
        void main() { gl_FragColor = vec4(shade, 1.); }`,
      ],
    ];
    const program = gl.createProgram();
    for (const [type, source] of shaders) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return null;
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);
    const buffer = gl.createBuffer();
    const vertices = new Float32Array(
      triangles.flatMap(({ points, color }) =>
        points.flatMap((point) => [...point, ...color]),
      ),
    );
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    for (const [attribute, offset] of [
      ["position", 0],
      ["color", 12],
    ]) {
      const slot = gl.getAttribLocation(program, attribute);
      gl.enableVertexAttribArray(slot);
      gl.vertexAttribPointer(slot, 3, gl.FLOAT, false, 24, offset);
    }
    const camera = gl.getUniformLocation(program, "camera");
    gl.enable(gl.DEPTH_TEST);
    return () => {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform4f(
        camera,
        current.yaw,
        current.pitch,
        scale * current.zoom,
        width / height,
      );
      gl.drawArrays(gl.TRIANGLES, 0, vertices.length / 6);
    };
  }

  function resize() {
    width = Math.max(1, canvas.clientWidth);
    height = Math.max(1, canvas.clientHeight);
    scale = Math.min(0.38, (0.28 * width) / height);
    const pixels = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * pixels);
    canvas.height = Math.round(height * pixels);
    wake();
  }

  function draw(time) {
    request = 0;
    const delta = previousTime ? Math.min(40, time - previousTime) : 16;
    previousTime = time;
    if (orbiting) target.yaw += delta * 0.00037;
    let easing = false;
    for (const key of Object.keys(current)) {
      const difference = target[key] - current[key];
      current[key] +=
        motion.matches || Math.abs(difference) < 0.001
          ? difference
          : difference * Math.min(0.4, delta / 80);
      easing ||= Math.abs(target[key] - current[key]) > 0.001;
    }
    renderer?.();
    const factor = (scale * current.zoom * height) / 2;
    for (const [index, marker] of markers.entries()) {
      const [x, y, z] = project.markers[index];
      const [u, v] = tilt(x, y - 0.28, z, current);
      marker.style.left =
        Math.max(24, Math.min(width - 24, width / 2 + u * factor)) + "px";
      marker.style.top =
        Math.max(42, Math.min(height - 24, height / 2 - v * factor)) + "px";
    }
    if (easing || orbiting) wake();
    else previousTime = 0;
  }

  function wake() {
    if (!request && !document.hidden) request = requestAnimationFrame(draw);
  }

  function orbit(wanted) {
    orbiting = wanted;
    orbitButton.setAttribute("aria-pressed", String(wanted));
    wake();
  }

  function view(action) {
    if (action === "orbit") {
      orbit(!orbiting);
      return;
    }
    if (action === "reset") {
      Object.assign(target, initial);
      orbit(false);
      return;
    }
    if (action === "in" || action === "out") {
      const zoom = Math.max(
        0.67,
        Math.min(1.85, target.zoom * (action === "in" ? 1.15 : 1 / 1.15)),
      );
      if (zoom === target.zoom) return false;
      target.zoom = zoom;
    } else if (action === "left" || action === "right") {
      orbit(false);
      target.yaw += action === "left" ? -0.28 : 0.28;
    } else {
      orbit(false);
      target.pitch = Math.max(
        -0.35,
        Math.min(1.15, target.pitch + (action === "up" ? 0.16 : -0.16)),
      );
    }
    wake();
    return true;
  }

  function select(index) {
    const feature = project.features[index];
    activeTitle.textContent = feature[0];
    activeCopy.textContent = feature[1];
    for (const button of selectors)
      button.setAttribute(
        "aria-pressed",
        String(Number(button.dataset.feature) === index),
      );
  }

  for (const button of selectors)
    button.addEventListener("click", () =>
      select(Number(button.dataset.feature)),
    );
  controls.addEventListener("click", (event) => {
    const action = event.target.closest("[data-view]")?.dataset.view;
    if (action) view(action);
  });
  canvas.addEventListener("keydown", (event) => {
    const action = {
      ArrowLeft: "left",
      ArrowRight: "right",
      ArrowUp: "up",
      ArrowDown: "down",
      "+": "in",
      "=": "in",
      "-": "out",
      Home: "reset",
    }[event.key];
    if (action) {
      event.preventDefault();
      view(action);
    }
  });
  canvas.addEventListener(
    "wheel",
    (event) => {
      if (!event.ctrlKey && view(event.deltaY < 0 ? "in" : "out"))
        event.preventDefault();
    },
    { passive: false },
  );
  canvas.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    orbit(false);
    drag = { x: event.clientX, y: event.clientY, id: event.pointerId };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    target.yaw += (event.clientX - drag.x) * 0.009;
    target.pitch = Math.max(
      -0.35,
      Math.min(1.15, target.pitch + (event.clientY - drag.y) * 0.006),
    );
    drag.x = event.clientX;
    drag.y = event.clientY;
    wake();
  });
  for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) {
    canvas.addEventListener(event, () => {
      drag = undefined;
    });
  }
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    renderer = null;
    note.hidden = false;
  });
  canvas.addEventListener("webglcontextrestored", () => {
    renderer = makeRenderer();
    note.hidden = Boolean(renderer);
    wake();
  });
  motion.addEventListener("change", (event) => {
    if (event.matches) orbit(false);
  });
  document.addEventListener("visibilitychange", () => {
    previousTime = 0;
    wake();
  });
  renderer = makeRenderer();
  note.hidden = Boolean(renderer);
  for (const marker of markers) marker.hidden = !renderer;
  select(0);
  new ResizeObserver(resize).observe(group);
  resize();
})();
