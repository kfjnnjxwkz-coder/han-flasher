# Han Flasher

Browser-based ESP32-WROOM-32 installer for RoboDog **Han**.

The project is a static website intended for GitHub Pages. It uses the browser Web Serial API to communicate directly with the ESP32 over USB. The hosting provider does not need server-side USB access, PHP, Python, Node.js, or a database.

## Browser requirements

- Current desktop Google Chrome or Microsoft Edge.
- HTTPS (provided automatically by GitHub Pages).
- USB data cable.
- USB-to-serial driver, if required by the ESP32 board on Windows.

## Project structure

```text
index.html
assets/
  css/style.css
  js/app.js
```

## Han firmware layout

Based on the current Han PlatformIO project configuration:

| Image | Flash address |
|---|---:|
| bootloader.bin | `0x1000` |
| partitions.bin | `0x8000` |
| boot_app0.bin | `0xE000` |
| firmware.bin | `0x10000` |
| littlefs.bin | `0x3D0000` |

Target flash size: 4 MB. The partition table is supplied by the Han firmware project. The LittleFS image uses the existing data partition configured as `spiffs` in the partition table.

## Planned installation modes

### First installation

Factory-clean installation for a new or intentionally reset Han:

1. Verify the detected chip and flash size.
2. Erase the full flash.
3. Write the bootloader, partition table, boot application, application firmware, and LittleFS image at their configured addresses.
4. Send Wi-Fi credentials over USB using the provisioning protocol implemented in Han firmware.

This mode is destructive and removes saved NVS settings and LittleFS contents.

### Firmware update

A non-destructive update path. It must preserve NVS settings and LittleFS data. The correct OTA application target and boot-selection behavior must be confirmed against the Han firmware before this mode is enabled. Never run a full-chip erase during an ordinary update.

## Development status

- [x] Initial static interface
- [x] Browser Web Serial capability check
- [x] Serial port selection and basic open/close
- [x] Integrate pinned esptool-js 0.7.1 as a locally served browser bundle
- [x] Detect chip identity and read flash size (read-only)
- [ ] Implement factory-clean first installation
- [ ] Confirm OTA slot/boot-selection behavior
- [ ] Implement non-destructive firmware update
- [ ] Implement USB Wi-Fi provisioning
- [ ] Add firmware release manifest and integrity checks

The page currently connects to the ESP32 ROM bootloader and reads the chip name and flash size. This is read-only: no erase or flash command is exposed or executed. The browser bundle is generated from the pinned npm dependencies by GitHub Actions and committed to the repository so the published page serves it locally.

## Enable GitHub Pages

In the repository, open **Settings → Pages** and set:

- **Source:** Deploy from a branch
- **Branch:** `main`
- **Folder:** `/ (root)`

After GitHub Pages finishes publishing, the site URL will be:

https://kfjnnjxwkz-coder.github.io/han-flasher/

## References

- [Espressif esptool-js](https://github.com/espressif/esptool-js)
- [esptool-js API documentation](https://espressif.github.io/esptool-js/docs/)
- [GitHub Pages publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
