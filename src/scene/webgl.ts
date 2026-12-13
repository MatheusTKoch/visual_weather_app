export function hasWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas')
    if (canvas.getContext('webgl2')) {
      return true
    }

    return Boolean(canvas.getContext('webgl'))
  } catch {
    return false
  }
}
