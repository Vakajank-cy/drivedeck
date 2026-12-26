// When the Windows package is built on another system, the native video addon compiled there is
// for the wrong platform. Swap in the prebuilt Windows one, and refuse to ship anything else.
const fs = require('node:fs')
const path = require('node:path')

exports.default = async ({ electronPlatformName, appOutDir }) => {
  if (electronPlatformName !== 'win32') return
  const modules = path.join(appOutDir, 'resources/app.asar.unpacked/node_modules')
  const release = path.join(modules, 'gst-video/build/Release')
  const addon = path.join(release, 'gst_video.node')
  if (process.platform !== 'win32') {
    fs.rmSync(release, { recursive: true, force: true })
    fs.mkdirSync(release, { recursive: true })
    fs.copyFileSync(path.join(__dirname, '../prebuilt/windows-x64/gst_video.node'), addon)
  }
  for (const file of [addon, path.join(modules, '@node-usb/usb-win32-x64-msvc/usb.win32-x64-msvc.node')]) {
    if (fs.readFileSync(file).toString('latin1', 0, 2) !== 'MZ') throw new Error(`Not a Windows module: ${file}`)
  }
}
