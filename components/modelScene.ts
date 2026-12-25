import {
  Box3,
  HemisphereLight,
  DirectionalLight,
  Mesh,
  PerspectiveCamera,
  Scene,
  Texture,
  Vector3,
  WebGLRenderer,
  PMREMGenerator,
} from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { OrbitControls } from "three/addons/controls/OrbitControls.js"
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js"

export async function mount(canvas: HTMLCanvasElement, name: string, signal: AbortSignal) {
  signal.throwIfAborted()
  const response = await fetch("/equipment-review/" + name + ".bin", { signal })
  if (!response.ok || !response.body) throw new Error("Asset unavailable")
  const bytes = await new Response(
    response.body.pipeThrough(new DecompressionStream("gzip")),
  ).arrayBuffer()
  signal.throwIfAborted()
  const { scene: object } = await new GLTFLoader().parseAsync(bytes, "")
  const dispose = () =>
    object.traverse((child) => {
      if (child instanceof Mesh) {
        child.geometry.dispose()
        for (const material of [child.material].flat()) {
          for (const value of Object.values(material)) if (value instanceof Texture) value.dispose()
          material.dispose()
        }
      }
    })
  if (signal.aborted) {
    dispose()
    return
  }
  signal.addEventListener("abort", dispose, { once: true })
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true })
  signal.addEventListener(
    "abort",
    () => {
      renderer.dispose()
      renderer.forceContextLoss()
    },
    { once: true },
  )
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75))
  const world = new Scene()
  const room = new RoomEnvironment()
  const pmrem = new PMREMGenerator(renderer)
  const env = pmrem.fromScene(room)
  room.dispose()
  pmrem.dispose()
  world.environment = env.texture
  signal.addEventListener("abort", () => env.dispose(), { once: true })
  const key = new DirectionalLight(0xfff5e7, 2)
  key.position.set(3, 5, 4)
  world.add(object, key, new HemisphereLight(0xffffff, 0xb6bfcd, 1.2))
  const bounds = new Box3().setFromObject(object)
  const radius = bounds.getSize(new Vector3()).length() / 2
  if (!radius) throw new Error("Empty model")
  object.position.sub(bounds.getCenter(new Vector3()))
  const camera = new PerspectiveCamera(35, 1, radius / 100, radius * 20)
  camera.position.set(0.65, 0.34, 1).normalize()
  const controls = new OrbitControls(camera, canvas)
  controls.enablePan = false
  controls.enableZoom = false
  const draw = () => renderer.render(world, camera)
  const resize = () => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.position.setLength((radius * 3.55) / Math.min(1, camera.aspect))
    camera.updateProjectionMatrix()
    controls.update()
    draw()
  }
  const rotate = (event: KeyboardEvent) => {
    const step = Math.PI / 12
    switch (event.key) {
      case "ArrowLeft":
        controls.rotateLeft(step)
        break
      case "ArrowRight":
        controls.rotateLeft(-step)
        break
      case "ArrowUp":
        controls.rotateUp(step)
        break
      case "ArrowDown":
        controls.rotateUp(-step)
        break
      default:
        return
    }
    event.preventDefault()
    event.stopPropagation()
    controls.update()
  }
  canvas.addEventListener("keydown", rotate, { signal })
  controls.addEventListener("change", draw)
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  signal.addEventListener(
    "abort",
    () => {
      observer.disconnect()
      controls.dispose()
    },
    { once: true },
  )
  resize()
}
