// Usage: npm run qr -- https://your-site.azurestaticapps.net
// Writes qr.png and qr.svg (print-ready) to the project root.
import QRCode from 'qrcode'

const url = process.argv[2]
if (!url) {
  console.error('Usage: npm run qr -- <url>')
  process.exit(1)
}

const opts = { margin: 3, color: { dark: '#7a1015', light: '#ffffff' }, errorCorrectionLevel: 'H' }
await QRCode.toFile('qr.png', url, { ...opts, width: 1200 })
await QRCode.toFile('qr.svg', url, { ...opts, type: 'svg' })
console.log(`Wrote qr.png and qr.svg for ${url}`)
