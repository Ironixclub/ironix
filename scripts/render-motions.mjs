// Offline asset authoring only. See docs/ART.md.
import { chromium } from "playwright"
import { readFileSync, mkdirSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { execFileSync } from "node:child_process"
const [tools, output, mode] = process.argv.slice(2)
const dir = resolve(output),
  three = readFileSync(join(tools, "node_modules/three/build/three.cjs"), "utf8")
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({ channel: "chrome" })
try {
  const page = await browser.newPage()
  await page.addScriptTag({ content: "window.exports={};" + three + "\nwindow.THREE=window.exports;" })
  await page.evaluate(() => {
    const T = window.THREE,
      v = (...args) => new T.Vector3(...args),
      up = v(0, 1, 0)
    const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
    renderer.setSize(800, 640)
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = T.PCFSoftShadowMap
    renderer.toneMapping = T.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.12
    const mat = (color, roughness = 0.56, metalness = 0.08) =>
      new T.MeshStandardMaterial({ color, roughness, metalness })
    const skin = mat(0xaaa6a1),
      jersey = mat(0x383d42),
      short = mat(0x22262b),
      rubber = mat(0x1c2023),
      iron = mat(0x595b5f, 0.32, 0.48),
      chrome = mat(0xc1c5c7, 0.24, 0.46),
      gold = mat(0xcba874, 0.35, 0.34),
      shoes = mat(0xaaa397),
      pads = mat(0x2b2c31)
    const scene = new T.Scene(),
      group = new T.Group()
    scene.background = new T.Color(0x111316)
    scene.add(group, new T.HemisphereLight(0xe8eeff, 0x62594f, 1.25))
    function light(x, y, z, c, intensity, shadow = false) {
      const l = new T.DirectionalLight(c, intensity)
      l.position.set(x, y, z)
      l.castShadow = shadow
      if (shadow) {
        l.shadow.mapSize.set(1024, 1024)
        Object.assign(l.shadow.camera, { left: -2, right: 2, top: 2.6, bottom: -1 })
        l.shadow.normalBias = 0.0015
        l.shadow.bias = -0.00015
      }
      scene.add(l)
    }
    light(3, 5, 2, 0xffebce, 2.5, true)
    light(-2, 3, -3, 0xdae9ff, 4.2)
    light(1, 1, -5, 0xffeddb, 1.1)
    const ground = new T.Mesh(new T.PlaneGeometry(300, 300), mat(0x111317, 0.96, 0.96))
    ground.rotation.x = -Math.PI / 2
    ground.receiveShadow = true
    scene.add(ground)
    scene.fog = new T.FogExp2(0x101114, 0.016)
    function mesh(geo, m, p, parent = group) {
      const obj = new T.Mesh(geo, m)
      obj.castShadow = true
      obj.receiveShadow = true
      obj.position.copy(p)
      parent.add(obj)
      return obj
    }
    function oval(p, x, y, z, m, parent) {
      const o = mesh(new T.SphereGeometry(1, 24, 16), m, p, parent)
      o.scale.set(x, y, z)
      return o
    }
    function box(p, x, y, z, m, angle = 0, parent) {
      const o = mesh(new T.BoxGeometry(x, y, z), m, p, parent)
      o.rotation.x = angle
      return o
    }
    const axis = (a, b) => b.clone().sub(a).normalize()
    function between(a, b, g, m) {
      const o = mesh(g, m, a.clone().lerp(b, 0.5))
      o.quaternion.setFromUnitVectors(up, axis(a, b))
      return o
    }
    function rod(a, b, r, m = chrome) {
      return between(a, b, new T.CylinderGeometry(r, r, a.distanceTo(b), 32), m)
    }
    function beam(a, b, w, d, m = iron) {
      return between(a, b, new T.BoxGeometry(w, a.distanceTo(b), d), m)
    }
    function profile(a, b, points, m, depth = 1) {
      const len = a.distanceTo(b)
      const arc = new T.SplineCurve(points.map(([t, r]) => new T.Vector2(r, (t - 0.5) * len)))
      const obj = between(a, b, new T.LatheGeometry(arc.getPoints(32), 32), m)
      obj.scale.z = depth
      return obj
    }
    function solve(a, b, hint, l, r) {
      const u = axis(a, b),
        d = a.distanceTo(b),
        x = (l * l - r * r + d * d) / (2 * d)
      if (d >= l + r || d <= Math.abs(l - r)) throw Error("out of range " + d)
      const p = hint.clone().sub(a)
      p.addScaledVector(u, -p.dot(u)).normalize()
      return a
        .clone()
        .addScaledVector(u, x)
        .addScaledVector(p, Math.sqrt(l * l - x * x))
    }
    function foot(pos, rot) {
      const boot = new T.Group()
      group.add(boot)
      boot.position.copy(pos)
      boot.rotation.x = rot
      oval(v(0, -0.025, 0.047), 0.058, 0.055, 0.134, shoes, boot)
      oval(v(0, 0, 0), 0.056, 0.075, 0.074, shoes, boot)
      oval(v(0, -0.074, 0.05), 0.061, 0.022, 0.145, short, boot)
      for (let i = 0; i < 4; i++)
        box(v(0, 0.02 - i * 0.004, 0.05 + i * 0.018), 0.081, 0.008, 0.009, short, 0, boot)
    }
    function leg(a, k, b, rot) {
      profile(
        a,
        k,
        [
          [-0.09, 0.001],
          [0, 0.092],
          [0.25, 0.095],
          [0.52, 0.085],
          [0.81, 0.06],
          [1, 0.054],
          [1.09, 0],
        ],
        skin,
      )
      profile(
        a,
        k,
        [
          [-0.17, 0],
          [0, 0.098],
          [0.26, 0.103],
          [0.5, 0.094],
          [0.65, 0.088],
          [0.66, 0.081],
        ],
        short,
      )
      profile(
        k,
        b,
        [
          [-0.1, 0],
          [0, 0.055],
          [0.14, 0.052],
          [0.32, 0.061],
          [0.5, 0.053],
          [0.81, 0.034],
          [1, 0.033],
          [1.07, 0],
        ],
        skin,
      )
      foot(b, rot)
    }
    function arm(a, b, hint) {
      const elbow = solve(a, b, hint, 0.31, 0.354)
      profile(
        a,
        elbow,
        [
          [-0.15, 0],
          [0, 0.069],
          [0.24, 0.059],
          [0.5, 0.061],
          [0.8, 0.047],
          [1, 0.04],
          [1.11, 0],
        ],
        skin,
      )
      profile(
        a,
        elbow,
        [
          [-0.21, 0],
          [0, 0.08],
          [0.17, 0.079],
          [0.33, 0.07],
          [0.335, 0.059],
        ],
        jersey,
      )
      profile(
        elbow,
        b,
        [
          [-0.104, 0],
          [0, 0.04],
          [0.23, 0.049],
          [0.5, 0.039],
          [0.78, 0.028],
          [1, 0.036],
        ],
        skin,
        0.91,
      )
      oval(b, 0.052, 0.044, 0.044, skin)
      for (let f = -1.5; f <= 1.5; f++)
        oval(b.clone().add(v(f * 0.021, 0.006, 0.019)), 0.012, 0.035, 0.028, skin)
    }
    function torso(hips, neck) {
      const p = (t) => hips.clone().lerp(neck, t)
      profile(
        hips,
        neck,
        [
          [-0.09, 0],
          [0, 0.145],
          [0.13, 0.151],
          [0.31, 0.134],
          [0.52, 0.151],
          [0.76, 0.186],
          [0.88, 0.187],
          [0.96, 0.13],
          [1, 0.061],
        ],
        jersey,
        0.637,
      )
      profile(
        hips,
        neck,
        [
          [-0.14, 0.017],
          [-0.09, 0.148],
          [0.02, 0.165],
          [0.14, 0.155],
          [0.15, 0.143],
        ],
        short,
        0.69,
      )
      profile(
        hips,
        neck,
        [
          [0.15, 0.155],
          [0.18, 0.155],
          [0.187, 0.15],
        ],
        rubber,
        0.66,
      )
      rod(p(0.95), p(1.18), 0.06, skin)
      const head = p(1.218),
        q = axis(hips, neck)
      const face = profile(
        p(1.055),
        p(1.42),
        [
          [0, 0.035],
          [0.09, 0.066],
          [0.32, 0.082],
          [0.57, 0.089],
          [0.78, 0.081],
          [0.92, 0.055],
          [1, 0],
        ],
        skin,
        1.15,
      )
      for (const i of [-1, 1]) {
        oval(head.clone().add(v(i * 0.083, 0, 0)), 0.012, 0.028, 0.016, skin).quaternion.copy(
          face.quaternion,
        )
        oval(p(0.852).add(v(i * 0.16, 0, 0)), 0.09, 0.084, 0.082, jersey)
      }
      const normal = v(1, 0, 0).cross(q)
      oval(p(1.195).addScaledVector(normal, 0.099), 0.014, 0.029, 0.017, skin).quaternion.copy(
        face.quaternion,
      )
      return p(0.85)
    }
    const at = (p, i) => p.clone().add(v(i, 0, 0))
    const disc = (x, y, z, r, w, m) => rod(v(x - w / 2, y, z), v(x + w / 2, y, z), r, m)
    function plates(x, y, z, s) {
      disc(x, y, z, 0.172, 0.061, rubber)
      disc(x + s * 0.033, y, z, 0.153, 0.008, iron)
      disc(x + s * 0.036, y, z, 0.141, 0.01, rubber)
      disc(x + s * 0.042, y, z, 0.068, 0.017, chrome)
      disc(x + s * 0.056, y, z, 0.036, 0.02, gold)
    }
    function render(id, t) {
      group.traverse((o) => o.geometry?.dispose())
      group.clear()
      const flex = 0.5 - 0.5 * Math.cos(Math.PI * 2 * t)
      let center, eye, size
      const both = [-1, 1]
      function dumbbell(hand, turn = 0) {
        const point = (x) => hand.clone().add(v(Math.cos(turn) * x, 0, Math.sin(turn) * x))
        rod(point(-0.154), point(0.154), 0.016, chrome)
        for (const d of both) {
          rod(point(0.073 * d), point(0.144 * d), 0.089, iron)
          rod(point(0.083 * d), point(0.135 * d), 0.094, rubber)
          rod(point(0.14 * d), point(0.151 * d), 0.052, chrome)
        }
      }
      if (id === "bench" || id === "dbbench") {
        const pair = id === "dbbench"
        center = v(0, 0.66, -0.02)
        eye = v(3.25, 1.55, 2.24)
        size = 1.86
        if (pair) eye = v(2.27, 1.9, 3.5)
        const hip = v(0, 0.552, 0.13),
          sh = torso(hip, v(0, 0.57, -0.5))
        box(v(0, 0.41, -0.17), 0.3, 0.092, 1.27, pads)
        box(v(0, 0.34, -0.17), 0.11, 0.065, 1.22, iron)
        const y = 1.197 - 0.466 * flex,
          z = -0.4 + 0.138 * flex
        if (!pair) disc(0, y, z, 0.017, 2.01, chrome)
        for (const s of both) {
          box(v(0, 0.183, 0.5 * s - 0.16), 0.078, 0.3, 0.086, iron)
          box(v(0, 0.037, 0.5 * s - 0.16), 0.54, 0.064, 0.12, rubber)
          if (!pair) {
            box(v(0.53 * s, 0.54, -0.76), 0.058, 1.07, 0.062, iron)
            box(v(0.53 * s, 0.04, -0.66), 0.1, 0.08, 0.54, iron)
            box(v(0.279 * s, 0.04, -0.66), 0.52, 0.079, 0.075, iron)
            box(v(0.53 * s, 1.03, -0.7), 0.064, 0.05, 0.115, rubber)
          }
          const ankle = v(s * 0.246, 0.096, 0.58),
            h = at(hip, 0.097 * s)
          leg(h, solve(h, ankle, v(s * 0.23, 1, 0.7), 0.433, 0.423), ankle, 0)
          const grip = pair ? v((0.196 + 0.224 * flex) * s, y, z) : v(0.365 * s, y, z)
          arm(at(sh, s * 0.191), grip, v(0.89 * s, 0.25, 0.026))
          if (pair) {
            dumbbell(grip, -s * 0.19)
            continue
          }
          disc(0.77 * s, y, z, 0.027, 0.47, chrome)
          plates(0.687 * s, y, z, s)
        }
      } else if (id === "curl" || id === "lateral") {
        center = v(0, 0.915, 0)
        eye = id === "curl" ? v(3.3, 1.62, 2.24) : v(1.62, 1.7, 4.36)
        size = 2.09
        const hip = v(0, 0.945, 0),
          sh = torso(hip, v(0, 1.591, 0))
        for (const s of both) {
          const h = at(hip, 0.098 * s),
            toe = v(0.169 * s, 0.096, 0.032)
          leg(h, solve(h, toe, v(s * 0.176, 0.566, 0.63), 0.433, 0.423), toe, 0)
          const shoulder = at(sh, 0.19 * s)
          if (id === "curl") {
            const t = 0.206 + flex * 2.13
            const elbow = shoulder.clone().add(v(0.075 * s, -Math.sqrt(0.31 ** 2 - 0.075 ** 2), 0))
            const wrist = elbow.clone().add(v(0.106 * s, -0.33773 * Math.cos(t), 0.33773 * Math.sin(t)))
            arm(shoulder, wrist, elbow)
            dumbbell(wrist, 0)
          } else {
            const t = 0.186 + flex * 1.32
            const elbow = shoulder.clone().add(v(0.31 * s * Math.sin(t), -0.31 * Math.cos(t), 0))
            const wrist = elbow.clone().add(v(0.339 * s * Math.sin(t), -0.339 * Math.cos(t), 0.102))
            arm(shoulder, wrist, elbow)
            dumbbell(wrist, Math.PI / 2)
          }
        }
      } else if (id === "row") {
        center = v(0, 0.84, 0.426)
        eye = v(3.91, 1.72, 1.77)
        size = 1.96
        const hip = v(0, 0.564, 0),
          sh = torso(hip, v(0, 1.187, -0.018))
        box(v(0, 0.435, 0), 0.39, 0.09, 0.533, pads)
        box(v(0, 0.246, 0), 0.11, 0.34, 0.11, iron)
        box(v(0, 0.051, 0.515), 0.39, 0.092, 1.62, iron)
        const z = 0.61 - 0.417 * flex,
          y = 0.888 + 0.019 * flex
        disc(0, y, z, 0.016, 0.36, chrome)
        disc(0, 0.898, 1.03, 0.052, 0.057, iron)
        rod(v(0, y, z), v(0, 0.95, 1.03), 0.005, chrome)
        rod(v(0, 0.95, 1.03), v(0, 1.56, 1.034), 0.005, chrome)
        rod(v(0, 1.56, 1.136), v(0, 0.661 + 0.417 * flex, 1.126), 0.006, chrome)
        box(v(0, 0.84, 1.242), 0.075, 1.57, 0.075, iron)
        box(v(0, 1.606, 1.14), 0.31, 0.052, 0.25, iron)
        disc(0, 1.55, 1.085, 0.052, 0.056, iron)
        box(v(0, 0.866, 1.01), 0.089, 0.073, 0.055, iron)
        box(v(0.178, 0.866, 1.13), 0.032, 0.053, 0.26, iron)
        disc(0, 0.898, 1.03, 0.015, 0.391, chrome)
        for (let k = 0; k < 13; k++)
          box(
            v(0, 0.16 + 0.04 * k + (k > 7 ? 0.417 * flex : 0), 1.126),
            0.296,
            0.036,
            0.123,
            k === 8 ? iron : rubber,
          )
        for (const s of both) {
          rod(v(s * 0.11, 0.086, 1.126), v(s * 0.11, 1.58, 1.126), 0.012, chrome)
          const h = at(hip, s * 0.101),
            ankle = v(s * 0.149, 0.265, 0.726)
          leg(h, solve(h, ankle, v(s * 0.19, 0.99, 0.49), 0.433, 0.423), ankle, -Math.PI * 0.63)
          box(v(0.15 * s, 0.223, 0.837), 0.155, 0.052, 0.411, rubber, -Math.PI * 0.63)
          box(v(s * 0.15, 0.111, 0.868), 0.057, 0.147, 0.067, iron)
          arm(at(sh, s * 0.193), v(s * 0.141, y, z), v(0.283 * s, 0.768, -0.47))
        }
      } else if (id === "pulldown") {
        center = v(0, 1.049, 0.17)
        eye = v(3.08, 1.33, 2.66)
        size = 2.39
        const hip = v(0, 0.56, 0),
          sh = torso(hip, v(0, 1.18, -0.09))
        box(v(0, 0.438, 0), 0.385, 0.08, 0.423, pads)
        box(v(0, 0.222, 0), 0.092, 0.4, 0.092, iron)
        box(v(0, 0.04, 0.29), 0.42, 0.075, 1.07, iron)
        disc(0, 0.696, 0.308, 0.067, 0.484, rubber)
        rod(v(0, 0.696, 0.308), v(0, 0.04, 0.308), 0.028, iron)
        const y = 1.63 - 0.505 * flex,
          z = 0.142 + 0.039 * flex
        disc(0, y, z, 0.019, 1.21, chrome)
        rod(v(0, y, z), v(0, y + 0.055, z), 0.025, gold)
        rod(v(0, y + 0.05, z), v(0, 2.1, 0.14), 0.005, rubber)
        disc(0, 2.087, 0.208, 0.067, 0.07, iron)
        beam(v(0, 2.12, 0.19), v(0, 2.12, 0.84), 0.075, 0.085)
        box(v(0, 2.11, 0.72), 0.292, 0.061, 0.103, iron)
        box(v(0, 1.08, 0.824), 0.075, 2.11, 0.073, iron)
        rod(v(0, 2.12, 0.72), v(0, 0.631 + 0.505 * flex, 0.72), 0.006, rubber)
        for (let k = 0; k < 13; k++)
          box(
            v(0, 0.143 + 0.04 * k + (k > 6 ? 0.542 * flex : 0), 0.717),
            0.305,
            0.036,
            0.137,
            k === 7 ? iron : rubber,
          )
        for (const s of both) {
          rod(v(s * 0.12, 0.067, 0.72), v(s * 0.12, 2.09, 0.72), 0.012)
          const h = at(hip, s * 0.099),
            ankle = v(0.126 * s, 0.096, 0.423)
          leg(h, solve(h, ankle, v(s * 0.15, 0.7, 0.64), 0.433, 0.423), ankle, 0)
          disc(s * 0.502, y, z, 0.024, 0.194, rubber)
          arm(at(sh, 0.19 * s), v(s * 0.489, y, z), v(0.74 * s, 0.44, 0.015))
        }
      } else {
        center = v(0, 0.784, -0.235)
        eye = v(3.97, 1.43, 1.23)
        size = 2.1
        const hip = v(0, 0.517, -0.36),
          sh = torso(hip, v(0, 1.016, -0.75))
        const unit = v(0, Math.SQRT1_2, Math.SQRT1_2),
          track = (p, d) => p.clone().addScaledVector(unit, d)
        const ankle = track(v(0, 1.067, 0.28), -0.298 * flex)
        const sled = track(ankle, 0.13)
        box(sled, 0.69, 0.065, 0.51, iron, -Math.PI * 0.75)
        for (let n = -5; n <= 5; n++)
          box(
            track(sled, -0.034).add(v(0, n * 0.027, -n * 0.027)),
            0.67,
            0.007,
            0.019,
            rubber,
            -Math.PI * 0.75,
          )
        beam(v(0, 0.4, -0.509), v(0, 1.14, -1.082), 0.39, 0.099, pads)
        beam(v(0, 0.38, -0.53), v(0, 0.473, -0.17), 0.38, 0.112, pads)
        for (const s of both) {
          const x = s * 0.413
          const base = at(v(0, 0.59, 0.135), x)
          const railA = track(base, -0.741),
            railB = track(base, 0.865)
          rod(railA, railB, 0.028, chrome)
          beam(railA, v(x, 0.04, railA.z), 0.063, 0.063)
          beam(railB, v(x, 0.04, railB.z), 0.063, 0.063)
          box(v(x, 0.04, -0.125), 0.074, 0.08, 1.89, iron)
          beam(v(x, 0.08, -0.62), v(0.17 * s, 0.4, -0.45), 0.072, 0.072)
          const slider = at(track(base, sled.clone().sub(base).dot(unit)), x)
          rod(track(slider, -0.108), track(slider, 0.108), 0.052, iron)
          beam(slider, at(sled, 0.31 * s), 0.058, 0.054)
          disc(s * 0.56, slider.y, slider.z, 0.023, 0.3, chrome)
          plates(s * 0.536, slider.y, slider.z, s)
          const h = at(hip, 0.099 * s),
            footPos = at(ankle, 0.132 * s)
          leg(h, solve(h, footPos, v(s * 0.185, 1.25, -0.38), 0.433, 0.423), footPos, -0.75 * Math.PI)
          const hand = v(s * 0.253, 0.527, -0.231)
          arm(at(sh, s * 0.19), hand, v(s * 0.29, 0.52, -0.83))
          rod(hand.clone().add(v(0, 0, -0.22)), hand.clone().add(v(0, 0, 0.066)), 0.021, rubber)
          rod(v(s * 0.253, 0.527, -0.43), v(s * 0.17, 0.38, -0.335), 0.018, iron)
        }
      }
      const cam = new T.OrthographicCamera(
        -size * 0.625,
        size * 0.625,
        size * 0.5,
        -size * 0.5,
        0.01,
        120,
      )
      cam.position.copy(eye)
      cam.lookAt(center)
      renderer.render(scene, cam)
      return renderer.domElement.toDataURL("image/jpeg", 0.965).split(",")[1]
    }
    window.frame = render
  })
  for (const id of ["row", "bench", "legs", "pulldown", "dbbench", "curl", "lateral"]) {
    for (const frame of mode === "proof" ? [0, 12, 24] : Array.from({ length: 48 }, (_, i) => i)) {
      const data = await page.evaluate(([id, f]) => window.frame(id, f / 48), [id, frame])
      writeFileSync(join(dir, id + frame + ".jpg"), Buffer.from(data, "base64"))
    }
    if (mode !== "proof")
      execFileSync(join(tools, "node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe"), [
        "-v",
        "error",
        "-y",
        "-framerate",
        "16",
        "-i",
        join(dir, id + "%d.jpg"),
        "-pix_fmt",
        "yuv420p",
        "-c:v",
        "libx264",
        "-crf",
        "18",
        "-movflags",
        "+faststart",
        "-an",
        join(dir, id + ".mp4"),
      ])
    console.log(id)
  }
} finally {
  await browser.close()
}
