export function formatDecimal(value: number, digits: number): string {
  const fixed = value.toFixed(digits)
  const [whole, fraction] = fixed.split('.')
  if (whole == null || fraction == null || /^0+$/.test(fraction)) {
    return whole ?? fixed
  }
  return `${whole},${fraction}`
}
