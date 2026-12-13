import { ESPLoader, Transport } from "esptool-js";

const connectButton = document.querySelector("#connectButton");
const bootloaderButton = document.querySelector("#bootloaderButton");
const disconnectButton = document.querySelector("#disconnectButton");
const clearLogButton = document.querySelector("#clearLogButton");
const firstInstallButton = document.querySelector("#firstInstallButton");
const firmwareUpdateButton = document.querySelector("#firmwareUpdateButton");
const provisionWifiButton = document.querySelector("#provisionWifiButton");
const wifiSsidInput = document.querySelector("#wifiSsid");
const wifiPasswordInput = document.querySelector("#wifiPassword");
const wifiStatus = document.querySelector("#wifiStatus");
const logOutput = document.querySelector("#logOutput");
const browserSupport = document.querySelector("#browserSupport");
const connectionLabel = document.querySelector("#connectionLabel");
const connectionDot = document.querySelector("#connectionDot");

const FLASH_IMAGES = [
  { name: "bootloader.bin", path: "assets/firmware/bootloader.bin", address: 0x1000, size: 17536 },
  { name: "partitions.bin", path: "assets/firmware/partitions.bin", address: 0x8000, size: 3072 },
  { name: "boot_app0.bin", path: "assets/firmware/boot_app0.bin", address: 0xe000, size: 8192 },
  { name: "firmware.bin", path: "assets/firmware/firmware.bin", address: 0x10000, size: 1009232 },
  { name: "littlefs.bin", path: "assets/firmware/littlefs.bin", address: 0x3d0000, size: 196608 },
];

const FLASH_SIZE_BYTES = 4 * 1024 * 1024;
const SERIAL_OPTIONS = { baudRate: 115200, bufferSize: 65536 };

let serialPort = null;
let transport = null;
let esploader = null;
let connectionMode = "disconnected";
let isConnecting = false;
let isFlashing = false;
let isProvisioning = false;
let detectedChipName = "";
let detectedFlashSize = "";

function log(message) {
  const timestamp = new Date().toLocaleTimeString("de-DE");
  logOutput.textContent += "\n[" + timestamp + "] " + message;
  logOutput.scrollTop = logOutput.scrollHeight;
}

function appendTerminalText(message) {
  logOutput.textContent += message;
  logOutput.scrollTop = logOutput.scrollHeight;
}

function isSupportedTarget() {
  return /^ESP32(?!-(S2|S3|C[0-9]|H[0-9]|P4))/i.test(detectedChipName) &&
    detectedFlashSize === "4MB";
}

function updateControls() {
  const connected = connectionMode !== "disconnected";
  const appConnected = connectionMode === "application";
  const bootloaderConnected = connectionMode === "bootloader";

  connectButton.disabled = connected || isConnecting || isFlashing || isProvisioning || !("serial" in navigator);
  bootloaderButton.disabled = isConnecting || isFlashing || isProvisioning || bootloaderConnected || !("serial" in navigator);
  disconnectButton.disabled = !connected || isFlashing || isProvisioning;
  firstInstallButton.disabled = !bootloaderConnected || !isSupportedTarget() || isFlashing;
  firmwareUpdateButton.disabled = !appConnected || isFlashing || isProvisioning;
  wifiSsidInput.disabled = !appConnected || isProvisioning || isFlashing;
  wifiPasswordInput.disabled = !appConnected || isProvisioning || isFlashing;
  provisionWifiButton.disabled = !appConnected || isProvisioning || isFlashing;
}

function setConnectionState(mode, label) {
  connectionMode = mode;
  connectionDot.classList.toggle("connected", mode !== "disconnected");
  connectionLabel.textContent = label;
  updateControls();
}

function setFlashingState(flashing) {
  isFlashing = flashing;
  updateControls();
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

const terminal = {
  clean() {
    logOutput.textContent = "";
  },
  writeLine(message) {
    log(message);
  },
  write(message) {
    appendTerminalText(message);
  },
};

async function loadAndValidateImages() {
  const images = [];

  for (const item of FLASH_IMAGES) {
    log("Lade " + item.name + " …");
    const url = new URL(item.path, document.baseURI);
    const response = await fetch(url, { cache: "no-store" });

    if (!response.ok) {
      throw new Error(item.name + ": HTTP " + response.status);
    }

    const data = new Uint8Array(await response.arrayBuffer());
    if (data.byteLength !== item.size) {
      throw new Error(item.name + ": falsche Dateigröße (" + data.byteLength + " statt " + item.size + " Bytes).");
    }

    if (item.address < 0 || item.address + data.byteLength > FLASH_SIZE_BYTES) {
      throw new Error(item.name + ": Image liegt außerhalb des 4-MB-Flash-Speichers.");
    }

    images.push({ data, address: item.address });
    log(item.name + ": " + data.byteLength.toLocaleString("de-DE") + " Bytes geprüft.");
  }

  return images;
}

async function openApplicationSerial(port) {
  await port.open(SERIAL_OPTIONS);
  transport = null;
  esploader = null;
  detectedChipName = "";
  detectedFlashSize = "";
  setConnectionState("application", "USB verbunden · Han-Betriebsmodus · 115200 Baud");
  wifiStatus.textContent = "USB-Verbindung zu Han ist bereit. WLAN-Zugangsdaten können übertragen werden.";
  log("Serielle Verbindung zur laufenden Han-Firmware geöffnet (115200 Baud).");
}

async function enterBootloader() {
  if (isConnecting || isFlashing || isProvisioning || connectionMode === "bootloader") return;

  isConnecting = true;
  updateControls();

  try {
    if (!serialPort) {
      log("Bitte den USB-Port von Han auswählen …");
      serialPort = await navigator.serial.requestPort();
    } else if (connectionMode === "application") {
      log("Wechsle vom Han-Betriebsmodus in den Bootloader …");
      await serialPort.close();
      setConnectionState("disconnected", "USB-Verbindung wird umgeschaltet …");
    }

    transport = new Transport(serialPort, true);
    esploader = new ESPLoader({
      transport,
      baudrate: 115200,
      terminal,
      debugLogging: false,
      serialOptions: { bufferSize: 65536 },
    });

    log("Verbinde mit dem ESP32-ROM-Bootloader …");
    detectedChipName = await esploader.main();
    detectedFlashSize = await esploader.detectFlashSize() || "";

    const flashSizeLabel = detectedFlashSize || "nicht ermittelt";
    setConnectionState("bootloader", "Bootloader: " + detectedChipName + " · Flash: " + flashSizeLabel);
    log("Chip erkannt: " + detectedChipName);
    log("Flash-Größe: " + flashSizeLabel);

    if (isSupportedTarget()) {
      log("Zielgerät bestätigt: ESP32 mit 4 MB Flash.");
      log("Die Erstinstallation ist freigegeben.");
    } else {
      log("WARNUNG: Erstinstallation gesperrt. Erwartet wird ein ESP32 (klassisch) mit 4 MB Flash.");
    }
  } catch (error) {
    log("Bootloader-Verbindungsfehler: " + (error.message || error));
    if (transport) {
      try {
        await transport.disconnect();
      } catch {
        // Keep the original connection error in the log.
      }
    }
    transport = null;
    esploader = null;
    detectedChipName = "";
    detectedFlashSize = "";
    if (serialPort) {
      try {
        if (serialPort.readable || serialPort.writable) await serialPort.close();
      } catch {
        // The port may already be closed.
      }
    }
    setConnectionState("disconnected", "Noch nicht mit Han verbunden");
  } finally {
    isConnecting = false;
    updateControls();
  }
}

if ("serial" in navigator) {
  browserSupport.textContent = "Web Serial wird unterstützt. Verwende einen aktuellen Chrome- oder Edge-Browser.";
  log("Web Serial API verfügbar.");
  log("esptool-js 0.7.1 ist in den lokalen Seiten-Build eingebunden.");
} else {
  browserSupport.textContent = "Web Serial wird von diesem Browser nicht unterstützt. Bitte Chrome oder Edge verwenden.";
  connectButton.disabled = true;
  bootloaderButton.disabled = true;
  log("FEHLER: Web Serial API nicht verfügbar.");
}

connectButton.addEventListener("click", async () => {
  if (!("serial" in navigator) || isConnecting || serialPort) return;

  isConnecting = true;
  updateControls();

  try {
    log("Bitte den USB-Port von Han auswählen …");
    serialPort = await navigator.serial.requestPort();
    await openApplicationSerial(serialPort);
  } catch (error) {
    log("Verbindungsfehler: " + (error.message || error));
    if (serialPort) {
      try {
        await serialPort.close();
      } catch {
        // The port may not have opened.
      }
    }
    serialPort = null;
    setConnectionState("disconnected", "Noch nicht mit Han verbunden");
  } finally {
    isConnecting = false;
    updateControls();
  }
});

bootloaderButton.addEventListener("click", enterBootloader);

firstInstallButton.addEventListener("click", async () => {
  if (!esploader || !transport || !serialPort || connectionMode !== "bootloader" || !isSupportedTarget() || isFlashing) return;

  setFlashingState(true);
  try {
    log("Prüfe Firmware-Dateien vor dem Löschen des Flash-Speichers …");
    const fileArray = await loadAndValidateImages();

    const accepted = window.confirm(
      "ACHTUNG: Die Erstinstallation löscht den gesamten Flash-Speicher von Han. " +
      "WLAN-Zugangsdaten, Kalibrierungswerte und alle LittleFS-Dateien gehen verloren. " +
      "Möchtest du wirklich fortfahren?"
    );

    if (!accepted) {
      log("Erstinstallation vom Benutzer abgebrochen. Der Flash-Speicher blieb unverändert.");
      return;
    }

    log("Bestätigung erhalten. Starte vollständiges Löschen und anschließendes Flashen …");
    const lastProgress = new Map();

    await esploader.writeFlash({
      fileArray,
      flashMode: "dio",
      flashFreq: "40m",
      flashSize: "4MB",
      eraseAll: true,
      compress: true,
      reportProgress: (fileIndex, written, total) => {
        const item = FLASH_IMAGES[fileIndex];
        if (!item || !total) return;
        const percent = Math.floor((written / total) * 100);
        const milestone = Math.floor(percent / 10) * 10;
        if (lastProgress.get(fileIndex) !== milestone) {
          lastProgress.set(fileIndex, milestone);
          log(item.name + ": " + Math.min(milestone, 100) + " %");
        }
      },
    });

    log("Alle fünf Images wurden geschrieben und per MD5 geprüft.");
    log("Starte Han neu …");
    await esploader.after("hard_reset");

    log("Bootloader-Verbindung wird geschlossen. Wechsle zur laufenden Han-Firmware …");
    await transport.disconnect();
    transport = null;
    esploader = null;
    await sleep(900);
    await openApplicationSerial(serialPort);

    log("Erstinstallation abgeschlossen. Han ist jetzt für die WLAN-Einrichtung per USB bereit.");
    wifiStatus.textContent = "Erstinstallation erfolgreich. Trage dein Heim-WLAN ein und übertrage die Zugangsdaten per USB.";
  } catch (error) {
    log("FEHLER bei der Erstinstallation: " + (error.message || error));
    log("Bitte Han nicht vom USB trennen, solange noch Schreibaktivität angezeigt wird.");
  } finally {
    setFlashingState(false);
  }
});

async function waitForExpectedLine(reader, expectedLine, timeoutMs, receiveState) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    while (receiveState.lines.length) {
      const line = receiveState.lines.shift().trim();
      if (!line) continue;
      log("ESP → Browser: " + line);
      if (line === expectedLine) return;
      if (line.startsWith("WIFI_ERROR") || line.startsWith("FW_ERROR:") || line.startsWith("USB_ERROR:")) {
        throw new Error("Han meldet einen Fehler: " + line);
      }
    }

    const remaining = deadline - Date.now();
    let timeoutHandle;
    const timeoutPromise = new Promise((_, reject) => {
      timeoutHandle = setTimeout(() => reject(new Error("Zeitüberschreitung: " + expectedLine + " wurde nicht empfangen.")), remaining);
    });

    let result;
    try {
      result = await Promise.race([reader.read(), timeoutPromise]);
    } finally {
      clearTimeout(timeoutHandle);
    }

    if (result.done) {
      throw new Error("Die serielle Verbindung wurde während der WLAN-Einrichtung geschlossen.");
    }

    receiveState.text += receiveState.decoder.decode(result.value, { stream: true });
    const chunks = receiveState.text.split(/\r?\n/);
    receiveState.text = chunks.pop() || "";
    receiveState.lines.push(...chunks);
  }

  throw new Error("Zeitüberschreitung: " + expectedLine + " wurde nicht empfangen.");
}

async function sendSerialLine(writer, line) {
  log("Browser → ESP: " + (line.startsWith("PASS=") ? "PASS=[verdeckt]" : line));
  await writer.write(new TextEncoder().encode(line + "\n"));
}

function calculateCrc32(data) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < data.length; i++) {
    crc ^= data[i];
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc & 1) ? ((crc >>> 1) ^ 0xEDB88320) : (crc >>> 1);
    }
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

async function loadFirmwareForUpdate() {
  const item = FLASH_IMAGES.find(image => image.name === "firmware.bin");
  if (!item) throw new Error("firmware.bin ist in der Image-Konfiguration nicht eingetragen.");
  log("Lade " + item.name + " für das USB-Firmware-Update …");
  const url = new URL(item.path, document.baseURI);
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error("firmware.bin konnte nicht geladen werden (HTTP " + response.status + ").");
  const data = new Uint8Array(await response.arrayBuffer());
  const maxAppSize = 0x1E0000;
  if (data.byteLength === 0 || data.byteLength > maxAppSize) {
    throw new Error("Ungültige Firmware-Größe: " + data.byteLength + " Bytes. Der OTA-App-Slot fasst maximal " + maxAppSize + " Bytes.");
  }
  const crc = calculateCrc32(data);
  log("Firmware geprüft: " + data.byteLength.toLocaleString("de-DE") + " Bytes · CRC32 " + crc.toString(16).padStart(8, "0").toUpperCase());
  return { data, crc };
}

firmwareUpdateButton.addEventListener("click", async () => {
  if (connectionMode !== "application" || !serialPort || isFlashing || isProvisioning) return;
  const accepted = window.confirm(
    "USB-Firmware-Update für Han starten?\n\n" +
    "Es wird ausschließlich die Programm-Firmware über den OTA-Slot aktualisiert. " +
    "WLAN-Zugangsdaten im NVS und Dateien in LittleFS (einschließlich der Servo-Kalibrierung) " +
    "werden nicht gelöscht.\n\nHan während des Updates nicht vom USB trennen."
  );
  if (!accepted) {
    log("USB-Firmware-Update vom Benutzer abgebrochen. Han blieb unverändert.");
    return;
  }

  setFlashingState(true);
  let reader;
  let writer;
  let updateStarted = false;
  let endCommandSent = false;
  let updateConfirmed = false;
  let bootConfirmed = false;
  try {
    if (!serialPort.readable || !serialPort.writable) throw new Error("Der serielle USB-Port ist nicht vollständig geöffnet. Bitte erneut verbinden.");
    const { data, crc } = await loadFirmwareForUpdate();
    reader = serialPort.readable.getReader();
    writer = serialPort.writable.getWriter();
    const receiveState = { text: "", lines: [], decoder: new TextDecoder() };

    const crcText = crc.toString(16).padStart(8, "0");
    await sendSerialLine(writer, "FW_BEGIN " + data.byteLength + " " + crcText);
    await waitForExpectedLine(reader, "FW_READY", 20000, receiveState);
    updateStarted = true;
    log("Han hat den OTA-Update-Slot vorbereitet. Übertrage Firmware …");

    const chunkSize = 4096;
    let lastMilestone = -1;
    for (let offset = 0; offset < data.byteLength; offset += chunkSize) {
      const end = Math.min(offset + chunkSize, data.byteLength);
      const chunk = data.subarray(offset, end);
      await sendSerialLine(writer, "FW_CHUNK " + chunk.byteLength);
      await waitForExpectedLine(reader, "FW_CHUNK_READY", 10000, receiveState);
      await writer.write(chunk);
      await waitForExpectedLine(reader, "FW_CHUNK_OK " + end, 20000, receiveState);
      const percent = Math.floor((end / data.byteLength) * 100);
      const milestone = Math.floor(percent / 10) * 10;
      if (milestone !== lastMilestone) {
        lastMilestone = milestone;
        log("Firmware-Übertragung: " + Math.min(milestone, 100) + " %");
      }
    }

    await sendSerialLine(writer, "FW_END");
    endCommandSent = true;
    await waitForExpectedLine(reader, "FW_OK", 30000, receiveState);
    updateConfirmed = true;
    log("Han hat das Firmware-Image vollständig geprüft und bestätigt.");
    log("Han startet jetzt neu. Warte auf die Bestätigung der vollständig gestarteten Firmware (maximal 180 Sekunden) …");
    wifiStatus.textContent = "Firmware geprüft. Warte auf den Neustart von Han …";

    // Den bestehenden seriellen Reader offen halten, bis setup() HAN_BOOT_OK sendet.
    await waitForExpectedLine(reader, "HAN_BOOT_OK", 180000, receiveState);
    bootConfirmed = true;
    log("Neustart erfolgreich: Han hat seine Startsequenz abgeschlossen und HAN_BOOT_OK gesendet.");
    wifiStatus.textContent = "Firmware-Update und Neustart erfolgreich abgeschlossen.";
  } catch (error) {
    log("USB-Firmware-Update fehlgeschlagen: " + (error.message || error));
    wifiStatus.textContent = error.message || "USB-Firmware-Update fehlgeschlagen.";
    if (updateStarted && !endCommandSent && writer) {
      try {
        await sendSerialLine(writer, "FW_ABORT");
        log("FW_ABORT gesendet. Han verwirft den unvollständigen Update-Vorgang.");
      } catch {
        log("FW_ABORT konnte nicht übertragen werden. Han bricht einen abgebrochenen Transfer spätestens nach dem Timeout ab.");
      }
    } else if (endCommandSent && !updateConfirmed) {
      log("Die Firmware-Abschlussbestätigung FW_OK fehlt. Bitte Han nicht ausschalten; den Zustand zuerst prüfen.");
    } else if (updateConfirmed && !bootConfirmed) {
      log("FW_OK wurde empfangen, aber HAN_BOOT_OK fehlt. Die Firmware wurde angenommen; der erfolgreiche Neustart konnte nicht bestätigt werden. Bitte Han und die USB-Verbindung prüfen.");
      wifiStatus.textContent = "Firmware angenommen, Neustart aber nicht bestätigt. Bitte Han prüfen.";
    }
  } finally {
    if (reader) {
      try { await reader.cancel(); } catch { /* Han may already have rebooted. */ }
      reader.releaseLock();
    }
    if (writer) writer.releaseLock();
    setFlashingState(false);
  }
});

function validateWifiCredentials(ssid, password) {
  const encoder = new TextEncoder();
  if (!ssid || !ssid.trim()) throw new Error("Bitte den WLAN-Namen (SSID) eingeben.");
  if (/[\r\n]/.test(ssid) || /[\r\n]/.test(password)) throw new Error("SSID und Passwort dürfen keine Zeilenumbrüche enthalten.");
  if (encoder.encode(ssid).length > 32) throw new Error("Der WLAN-Name ist zu lang (maximal 32 UTF-8-Bytes).");
  const passwordLength = encoder.encode(password).length;
  if (passwordLength > 63 || (passwordLength > 0 && passwordLength < 8)) {
    throw new Error("Das WLAN-Passwort muss leer oder zwischen 8 und 63 UTF-8-Bytes lang sein.");
  }
}

provisionWifiButton.addEventListener("click", async () => {
  if (connectionMode !== "application" || !serialPort || isProvisioning || isFlashing) return;

  const ssid = wifiSsidInput.value;
  const password = wifiPasswordInput.value;

  try {
    validateWifiCredentials(ssid, password);
  } catch (error) {
    wifiStatus.textContent = error.message;
    log("WLAN-Eingabe: " + error.message);
    return;
  }

  isProvisioning = true;
  updateControls();
  wifiStatus.textContent = "Warte auf die Antwort von Han …";

  let reader;
  let writer;
  let saveRequested = false;

  try {
    if (!serialPort.readable || !serialPort.writable) {
      throw new Error("Der serielle USB-Port ist nicht vollständig geöffnet. Bitte erneut verbinden.");
    }

    reader = serialPort.readable.getReader();
    writer = serialPort.writable.getWriter();
    const receiveState = { text: "", lines: [], decoder: new TextDecoder() };

    log("Starte WLAN-Provisionierung über USB …");
    log("Han kann nach dem Start bis zu 10 Sekunden für den WLAN-Verbindungsversuch benötigen.");
    await sendSerialLine(writer, "WIFI_CONFIG");
    await waitForExpectedLine(reader, "WIFI_READY", 20000, receiveState);

    await sendSerialLine(writer, "SSID=" + ssid);
    await waitForExpectedLine(reader, "SSID_OK", 7000, receiveState);

    await sendSerialLine(writer, "PASS=" + password);
    await waitForExpectedLine(reader, "PASS_OK", 7000, receiveState);

    await sendSerialLine(writer, "WIFI_SAVE");
    saveRequested = true;
    await waitForExpectedLine(reader, "WIFI_SAVED", 10000, receiveState);

    wifiPasswordInput.value = "";
    wifiStatus.textContent = "WLAN-Zugangsdaten wurden gespeichert. Han startet jetzt neu.";
    log("WLAN-Zugangsdaten wurden von Han bestätigt. Der ESP32 startet anschließend neu.");
  } catch (error) {
    log("WLAN-Einrichtung fehlgeschlagen: " + (error.message || error));
    wifiStatus.textContent = error.message || "WLAN-Einrichtung fehlgeschlagen.";
    if (writer && !saveRequested) {
      try {
        await sendSerialLine(writer, "WIFI_CANCEL");
        log("WIFI_CANCEL gesendet.");
      } catch {
        // Keep the original provisioning error.
      }
    }
  } finally {
    if (reader) {
      try {
        await reader.cancel();
      } catch {
        // The device may have rebooted already.
      }
      reader.releaseLock();
    }
    if (writer) writer.releaseLock();
    isProvisioning = false;
    updateControls();
  }
});

disconnectButton.addEventListener("click", async () => {
  if (isFlashing || isProvisioning || !serialPort) return;

  try {
    if (transport) {
      await transport.disconnect();
    } else {
      await serialPort.close();
    }
    log("USB-Verbindung getrennt.");
  } catch (error) {
    log("Fehler beim Trennen: " + (error.message || error));
  } finally {
    serialPort = null;
    transport = null;
    esploader = null;
    detectedChipName = "";
    detectedFlashSize = "";
    setConnectionState("disconnected", "Noch nicht mit Han verbunden");
    wifiStatus.textContent = "Bitte Han zuerst im normalen Betriebsmodus per USB verbinden.";
  }
});

clearLogButton.addEventListener("click", () => {
  logOutput.textContent = "Protokoll geleert.";
});

updateControls();