`windows-x64/gst_video.node` is the compiled form of `native/gst-video`, taken unchanged from the
official LIVI 7.4.1 Windows release. It lets the Windows installer be built on Linux, where the
MSVC toolchain is not available. `scripts/afterPack.cjs` puts it into the package.
