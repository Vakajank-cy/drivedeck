<img src="docs/images/livi.png" width="96" alt="">

# DriveDeck

DriveDeck turns a Windows PC into a car screen. Connect a phone and the PC shows Android Auto or Apple CarPlay, with touch, mouse and sound.

The interface is available in English, Lithuanian and Russian.

![The start screen: connect a phone by USB or Wi-Fi](docs/images/start.png)

## What you need

| Phone | Connection | Extra hardware |
|---|---|---|
| Android | Android Auto over a USB cable | None |
| Android | Android Auto over Wi-Fi | None |
| Android | Android Auto through a USB adapter | Carlinkit CPC200-CCPA |
| iPhone | CarPlay, wired or wireless | Carlinkit CPC200-CCPA |

An iPhone only connects to hardware that contains an Apple authentication chip. Software cannot replace it. The adapter has the chip.

You also need 64-bit Windows 10 or 11.

## Install

1. Download `DriveDeck-Setup-1.1.0.exe` from [Releases](https://github.com/Vakajank-cy/drivedeck/releases/latest) and run it. It needs no administrator rights, replaces an earlier DriveDeck and keeps your settings.
2. The installer is not code-signed yet, so Windows SmartScreen may warn you. Choose **More info**, then **Run anyway**, only if you got the file from this repository.

## Connect an Android phone by USB

1. Turn on developer options: **Settings**, **About phone**, then tap the MIUI, HyperOS or build version 7 times.
2. In developer options turn on **USB debugging**.
3. Open the Android Auto settings and tap the version number 10 times. In the **⋮** menu choose **Start head unit server**.
4. Plug the phone in and press **Connect by USB**. Allow debugging on the phone and tick **Always allow**.

No driver has to be replaced. Close Android Studio, scrcpy and other programs that use `adb` first, because only one program can use the phone at a time. USB debugging gives a trusted computer deep access to the phone, so turn it off when you no longer need it.

## Connect an Android phone by Wi-Fi

1. Put the phone and the PC on the same Wi-Fi network.
2. On the phone open **Settings**, then **Android Auto**. Tap the version number 10 times to turn on developer settings.
3. Open the **⋮** menu and choose **Start head unit server**.
4. In DriveDeck press **Find phone**. You can also type the phone's IP address.

Only addresses on your own network are contacted. Guest networks often block devices from seeing each other. If the phone is not found, use a normal network or the phone's hotspot.

If the phone is found but nothing starts, unlock it and accept any prompts. Then stop and start the head unit server on the phone.

**Copy connection report** puts a log on the clipboard for a bug report. It contains local network addresses. Nothing is sent automatically.

## Connect an iPhone

1. Plug the Carlinkit CPC200-CCPA into the PC.
2. If DriveDeck does not see it, install the **WinUSB** driver for the adapter with [Zadig](https://github.com/pbatard/libwdi/releases). Select only the adapter, never your mouse or keyboard.
3. On the iPhone open **Settings**, then **Bluetooth**, and choose the adapter.

## Status

DriveDeck is made for trying Android Auto and CarPlay at home, not for use while driving.

| What | Tested |
|---|---|
| Android Auto over Wi-Fi | On a real Android phone |
| Android Auto over USB | Only with a simulated phone (`scripts/tools/fake-phone.cjs`) |
| CarPlay with the Carlinkit adapter | Not tested yet in DriveDeck |

## Build

```
pnpm install
pnpm run build:win
```

Building on Windows needs the GStreamer MSVC development files. See `scripts/gstreamer/package-windows.ps1` and the original [LIVI documentation](docs/UPSTREAM-README.md).

### The installer

The installer is made with [Nova Setup](https://github.com/Vakajank-cy/nova-setup). DriveDeck has its own window for it in [`installer/ui.html`](installer/ui.html). After `build:win`, run:

```
bash installer/build.sh path/to/nova-setup
```

## License

GPL-3.0-or-later, see [LICENSE](LICENSE). DriveDeck is based on [LIVI](https://github.com/f-io/LIVI) by Lasse Heitgres. See [NOTICE](NOTICE).

Not affiliated with or endorsed by Apple or Google.
