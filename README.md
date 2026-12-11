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
  js/app.bundle.js
  firmware/
    bootloader.bin
    partitions.bin
    boot_app0.bin
    firmware.bin
    littlefs.bin
```

## Han firmware layout

Based on the current Han PlatformIO project configuration:

| Image | Flash address | Expected size |
|---|---:|---:|
| bootloader.bin | `0x1000` | 17,536 bytes |
| partitions.bin | `0x8000` | 3,072 bytes |
| boot_app0.bin | `0xE000` | 8,192 bytes |
| firmware.bin | `0x10000` | 982,224 bytes |
| littlefs.bin | `0x3D0000` | 196,608 bytes |

Target flash size: 4 MB. The LittleFS image uses the existing data partition configured as `spiffs` in the partition table.

## Installation modes

### First installation

The first-install path is implemented:

1. Verify the detected target is a classic ESP32 with 4 MB flash.
2. Download all five images and verify their exact expected byte lengths and flash bounds.
3. Ask the user for explicit confirmation.
4. Erase the full flash and write all five images at their configured addresses.
5. Verify each written image using esptool-js MD5 verification and restart the ESP32.

**Destructive:** this mode removes NVS settings (including saved Wi-Fi credentials and calibration values) and all LittleFS contents. The browser does not erase anything before the five images pass preflight validation and the user confirms.

### Firmware update

The update button remains disabled until the Han firmware's OTA slot and boot-selection behavior are verified. The partition table contains two OTA application slots:

- `app0`: `0x10000`, size `0x1E0000`
- `app1`: `0x1F0000`, size `0x1E0000`

An ordinary update must target the inactive slot and preserve NVS and LittleFS. Writing blindly to `app0` could leave the running slot unchanged or otherwise produce an unsafe result.

## Development status

- [x] Initial static interface
- [x] Browser Web Serial capability check
- [x] Serial port selection and basic open/close
- [x] Integrate pinned esptool-js 0.7.1 as a locally served browser bundle
- [x] Detect chip identity and read flash size (read-only)
- [x] Implement preflight checks and explicit confirmation for first installation
- [x] Implement full erase and write of all five images for first installation
- [ ] Confirm OTA slot/boot-selection behavior
- [ ] Implement non-destructive firmware update
- [x] Add USB Wi-Fi provisioning interface and serial protocol workflow
- [ ] Add cryptographic release manifest for downloaded images

The browser bundle is generated from the pinned npm dependencies by GitHub Actions and committed to the repository so the published page serves it locally.

### USB Wi-Fi provisioning

Connect Han in normal application mode (not the ROM bootloader) and enter the home Wi-Fi SSID and password in the WLAN panel. The browser sends the firmware protocol over the same USB serial port: `WIFI_CONFIG`, waits for `WIFI_READY`, sends `SSID=...`, waits for `SSID_OK`, sends `PASS=...`, waits for `PASS_OK`, then sends `WIFI_SAVE` and waits for `WIFI_SAVED`. The password is not written to the browser log. The browser allows up to 20 seconds for `WIFI_READY` because the firmware may first attempt to reconnect to a previously configured network. The provisioning workflow has been implemented but still requires an end-to-end test against the running Han firmware.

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
- [GitHub Pages publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-site)
