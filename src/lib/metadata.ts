/**
 * Token metadata helpers. With no storage backend connected, metadata is embedded as a
 * data: URI so the token page can be rebuilt from the chain alone. Images are shrunk first.
 */

export const MAX_METADATA_BYTES = 28_000

export interface TokenMetadataInput {
  name: string
  symbol: string
  description: string
  image: string
}

/** Downscales an image file to a small JPEG data URL (max edge 160px). */
export function shrinkImage(file: File, maxEdge = 160): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Choose an image file.'))
      return
    }
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      const scale = Math.min(1, maxEdge / Math.max(img.width, img.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(img.width * scale))
      canvas.height = Math.max(1, Math.round(img.height * scale))
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        URL.revokeObjectURL(url)
        reject(new Error('Image processing is not available in this browser.'))
        return
      }
      ctx.fillStyle = '#0A0E18'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      URL.revokeObjectURL(url)
      resolve(canvas.toDataURL('image/jpeg', 0.72))
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('That image could not be read.'))
    }
    img.src = url
  })
}

function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  bytes.forEach((b) => {
    binary += String.fromCharCode(b)
  })
  return btoa(binary)
}

export function buildMetadataUri(input: TokenMetadataInput): string {
  const json = JSON.stringify({
    name: input.name,
    symbol: input.symbol,
    description: input.description,
    image: input.image || undefined,
  })
  return `data:application/json;base64,${toBase64(json)}`
}
