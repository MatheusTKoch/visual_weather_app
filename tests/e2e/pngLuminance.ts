import { inflateSync } from 'node:zlib'

export interface PngImage {
  width: number
  height: number
  data: Buffer
}

export function decodePng(png: Buffer): PngImage {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  if (!png.subarray(0, 8).equals(signature)) {
    throw new Error('PNG inválido')
  }

  let offset = 8
  let width = 0
  let height = 0
  let bitDepth = 0
  let colorType = 0
  let interlace = 0
  const idat: Buffer[] = []

  while (offset + 8 <= png.length) {
    const length = png.readUInt32BE(offset)
    const type = png.toString('ascii', offset + 4, offset + 8)
    const dataStart = offset + 8
    const dataEnd = dataStart + length
    if (dataEnd + 4 > png.length) {
      throw new Error('chunk PNG truncado')
    }

    const data = png.subarray(dataStart, dataEnd)
    offset = dataEnd + 4

    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      bitDepth = data[8] ?? 0
      colorType = data[9] ?? 0
      interlace = data[12] ?? 0
    } else if (type === 'IDAT') {
      idat.push(data)
    } else if (type === 'IEND') {
      break
    }
  }

  if (width === 0 || height === 0) {
    throw new Error('IHDR ausente')
  }

  if (interlace !== 0 || bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(`PNG não suportado: bitDepth=${bitDepth} colorType=${colorType} interlace=${interlace}`)
  }

  const channels = colorType === 6 ? 4 : 3
  const inflated = inflateSync(Buffer.concat(idat))
  const stride = width * channels
  const out = Buffer.alloc(width * height * 4)
  let src = 0
  let previous = Buffer.alloc(stride)

  for (let y = 0; y < height; y += 1) {
    const filter = inflated[src] ?? 0
    src += 1
    const row = Buffer.from(inflated.subarray(src, src + stride))
    src += stride
    unfilter(filter, row, previous, channels)
    previous = row

    for (let x = 0; x < width; x += 1) {
      const input = x * channels
      const output = (y * width + x) * 4
      out[output] = row[input] ?? 0
      out[output + 1] = row[input + 1] ?? 0
      out[output + 2] = row[input + 2] ?? 0
      out[output + 3] = channels === 4 ? (row[input + 3] ?? 255) : 255
    }
  }

  return { width, height, data: out }
}

export function regionMeanLuminance(
  image: PngImage,
  box: { x0: number; y0: number; x1: number; y1: number },
): number {
  const x0 = Math.max(0, box.x0)
  const y0 = Math.max(0, box.y0)
  const x1 = Math.min(image.width, box.x1)
  const y1 = Math.min(image.height, box.y1)
  let sum = 0
  let count = 0

  for (let y = y0; y < y1; y += 4) {
    for (let x = x0; x < x1; x += 4) {
      const index = (y * image.width + x) * 4
      const red = image.data[index] ?? 0
      const green = image.data[index + 1] ?? 0
      const blue = image.data[index + 2] ?? 0
      sum += 0.2126 * red + 0.7152 * green + 0.0722 * blue
      count += 1
    }
  }

  return count === 0 ? 0 : sum / count
}

export function skyLuminance(png: Buffer): number {
  const image = decodePng(png)
  return regionMeanLuminance(image, {
    x0: Math.floor(image.width * 0.42),
    y0: 0,
    x1: image.width,
    y1: Math.floor(image.height * 0.62),
  })
}

function unfilter(filter: number, row: Buffer, previous: Buffer, channels: number): void {
  for (let index = 0; index < row.length; index += 1) {
    const left = index >= channels ? (row[index - channels] ?? 0) : 0
    const up = previous[index] ?? 0
    const upLeft = index >= channels ? (previous[index - channels] ?? 0) : 0
    const raw = row[index] ?? 0
    let value = raw

    if (filter === 1) {
      value = raw + left
    } else if (filter === 2) {
      value = raw + up
    } else if (filter === 3) {
      value = raw + Math.floor((left + up) / 2)
    } else if (filter === 4) {
      value = raw + paeth(left, up, upLeft)
    }

    row[index] = value & 255
  }
}

function paeth(left: number, up: number, upLeft: number): number {
  const estimate = left + up - upLeft
  const distanceLeft = Math.abs(estimate - left)
  const distanceUp = Math.abs(estimate - up)
  const distanceUpLeft = Math.abs(estimate - upLeft)

  if (distanceLeft <= distanceUp && distanceLeft <= distanceUpLeft) {
    return left
  }

  if (distanceUp <= distanceUpLeft) {
    return up
  }

  return upLeft
}
