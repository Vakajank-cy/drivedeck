# DriveDeck

DriveDeck turns a Windows PC into a car screen. Connect a phone and the PC shows Android Auto or Apple CarPlay, with touch, mouse and sound.

The interface is available in English, Lithuanian and Russian.

## What you need

| Phone | Connection | Extra hardware |
|---|---|---|
| Android | Android Auto over Wi-Fi | None |
| Android | Android Auto through a USB adapter | Carlinkit CPC200-CCPA |
| iPhone | CarPlay, wired or wireless | Carlinkit CPC200-CCPA |

An iPhone only connects to hardware that contains an Apple authentication chip. Software cannot replace it. The adapter has the chip.

You also need 64-bit Windows 10 or 11.

## Install

1. Download `DriveDeck-1.0.0-windows-x64.exe` from Releases and run it.
2. The installer is not code-signed yet, so Windows SmartScreen may warn you. Choose **More info**, then **Run anyway**, only if you got the file from this repository.

## Connect an Android phone

1. Put the phone and the PC on the same Wi-Fi network.
2. On the phone open **Settings**, then **Android Auto**. Tap the version number 10 times to turn on developer settings.
3. Open the **⋮** menu and choose **Start head unit server**.
4. In DriveDeck press **Find phone**. You can also type the phone's IP address.

Only addresses on your own network are contacted. Guest networks often block devices from seeing each other. If the phone is not found, use a normal network or the phone's hotspot.

## Connect an iPhone

1. Plug the Carlinkit CPC200-CCPA into the PC.
2. If DriveDeck does not see it, install the **WinUSB** driver for the adapter with [Zadig](https://github.com/pbatard/libwdi/releases). Select only the adapter, never your mouse or keyboard.
3. On the iPhone open **Settings**, then **Bluetooth**, and choose the adapter.

## Status

Version 1.0.0 is a first test release. The Android Auto handshake is tested automatically against a simulated phone (`scripts/tools/fake-phone.cjs`).

## Build

```
pnpm install
pnpm run build:win
```

Building on Windows needs the GStreamer MSVC development files. See `scripts/gstreamer/package-windows.ps1` and the original [LIVI documentation](docs/UPSTREAM-README.md).

## License

GPL-3.0-or-later, see [LICENSE](LICENSE). DriveDeck is based on [LIVI](https://github.com/f-io/LIVI) by Lasse Heitgres. See [NOTICE](NOTICE).

Not affiliated with or endorsed by Apple or Google.
