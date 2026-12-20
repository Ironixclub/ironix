import { useEffect, useRef, useState } from "react"
import { Camera, ImagePlus, PenLine } from "lucide-react"
import { estimateSchema, type Estimate } from "@/lib/assistance"
import { Modal } from "./Shared"
import { useAssistant } from "./useAssistant"

async function prepare(file: File) {
  const bitmap = await createImageBitmap(file)
  try {
    const scale = Math.min(1, 1024 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement("canvas")
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    const ctx = canvas.getContext("2d")
    if (!ctx || !canvas.width || !canvas.height) throw Error()
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b && b.size <= 1500000 ? resolve(b) : reject()), "image/jpeg", 0.84),
    )
  } finally {
    bitmap.close()
  }
}

export function FoodPhoto({
  close,
  manual,
  accept,
}: {
  close: () => void
  manual: () => void
  accept: (e: Estimate) => void
}) {
  const { disabled, busy, error, warn, cancel, send } = useAssistant()
  const [photo, set] = useState<{ blob: Blob; url: string }>()
  const [loading, load] = useState(false)
  const serial = useRef(0)
  const camera = useRef<HTMLInputElement>(null),
    gallery = useRef<HTMLInputElement>(null)
  useEffect(
    () => () => {
      serial.current++
    },
    [],
  )
  useEffect(
    () => () => {
      if (photo) URL.revokeObjectURL(photo.url)
    },
    [photo],
  )
  function cancelled() {
    warn("Фото не выбрано. Если камера недоступна, проверьте разрешение или откройте галерею.")
  }
  async function select(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return cancelled()
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
      return warn("Поддерживаются JPEG, PNG и WebP.")
    if (file.size > 10 * 1024 * 1024) return warn("Файл больше 10 МБ. Выберите фото поменьше.")
    const id = ++serial.current
    warn("")
    load(true)
    try {
      const blob = await prepare(file)
      if (id === serial.current) set({ blob, url: URL.createObjectURL(blob) })
    } catch {
      if (id === serial.current) warn("Не удалось прочитать изображение. Выберите другое фото.")
    } finally {
      if (id === serial.current) load(false)
    }
  }
  async function analyze() {
    if (!photo) return
    const result = await send("food", photo.blob, estimateSchema)
    if (!result) return
    if (result.status === "food") accept(result)
    else
      warn(
        result.status === "not_food"
          ? "На снимке не видно еды. Выберите другое фото или введите вручную."
          : "Не удалось уверенно определить блюдо. Попробуйте снять его при хорошем свете или введите вручную.",
      )
  }
  const props = {
    type: "file",
    accept: "image/jpeg,image/png,image/webp",
    hidden: true,
    onChange: select,
    onCancel: cancelled,
  }
  return (
    <Modal title="Фото блюда" close={close}>
      <input {...props} ref={camera} capture="environment" aria-label="Камера" />
      <input {...props} ref={gallery} aria-label="Галерея" />
      {photo && (
        <div
          role="img"
          aria-label="Предпросмотр фото"
          className="photoPreview"
          style={{ backgroundImage: "url(" + photo.url + ")" }}
        />
      )}
      {!busy && (
        <div className="mealBasis">
          <button disabled={loading} onClick={() => camera.current?.click()}>
            <Camera size={18} />
            Камера
          </button>
          <button disabled={loading} onClick={() => gallery.current?.click()}>
            <ImagePlus size={18} />
            Галерея
          </button>
        </div>
      )}
      {loading ? (
        <small role="status">Подготовка снимка…</small>
      ) : (
        !photo && (
          <small>JPEG, PNG или WebP до 10 МБ. Если камера недоступна, выберите файл из галереи.</small>
        )
      )}
      {disabled ? (
        <small role="status">Онлайн-анализ не подключён. Можно записать блюдо вручную.</small>
      ) : (
        <small>
          Только после нажатия «Анализировать» уменьшенное фото отправится на сервер IRONIX для
          обработки собственной моделью без передачи сторонним API. Не включайте в кадр лица и личные
          данные. IRONIX не сохраняет снимок.
        </small>
      )}
      {error && <p role="alert">{error}</p>}
      {busy ? (
        <>
          <p role="status">Анализируем фото…</p>
          <button className="secondary" onClick={cancel}>
            Отменить анализ
          </button>
        </>
      ) : (
        photo && (
          <button className="primary" disabled={loading || disabled} onClick={analyze}>
            Анализировать
          </button>
        )
      )}
      <button className="link" onClick={manual}>
        <PenLine size={16} />
        Ввести вручную
      </button>
    </Modal>
  )
}
