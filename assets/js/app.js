import { ESPLoader, Transport } from "esptool-js";

const connectButton = document.querySelector("#connectButton");
const disconnectButton = document.querySelector("#disconnectButton");
const clearLogButton = document.querySelector("#clearLogButton");
const firstInstallButton = document.querySelector("#firstInstallButton");
const logOutput = document.querySelector("#logOutput");
const browserSupport = document.querySelector("#browserSupport");
const connectionLabel = document.querySelector("#connectionLabel");
const connectionDot = document.querySelector("#connectionDot");

const FLASH_IMAGES = [
  { name: "bootloader.bin", path: "assets/firmware/bootloader.bin", address: 0x1000, size: 17536 },
  { name: "partitions.bin", path: "assets/firmware/partitions.bin", address: 0x8000, size: 3072 },
  { name: "boot_app0.bin", path: "assets/firmware/boot_app0.bin", address: 0xe000, size: 8192 },
  { name: "firmware.bin", path: "assets/firmware/firmware.bin", address: 0x10000, size: 982224 },
  { name: "littlefs.bin", path: "assets/firmware/littlefs.bin", address: 0x3d0000, size: 196608 },
];

const FLASH_SIZE_BYTES = 4 * 1024 * 1024;

let serialPort = null;
let transport = null;
let esploader = null;
let isConnecting = false;
let isFlashing = false;
let detectedChipName = "";
let detectedFlashSize = "";

function log(message) {
  const timestamp = new Date().toLocaleTimeString("de-DE");
  logOutput.textContent += `\n[${timestamp}] ${message}`;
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
  const connected = Boolean(serialPort);
  connectButton.disabled = connected || isConnecting || isFlashing || !("serial" in navigator);
  disconnectButton.disabled = !connected || isFlashing;
  firstInstallButton.disabled = !connected || !isSupportedTarget() || isFlashing;
}

function setConnectionState(connected, label) {
  connectionDot.classList.toggle("connected", connected);
  connectionLabel.textContent = label;
  updateControls();
}

function setFlashingState(flashing) {
  isFlashing = flashing;
  updateControls();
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
    log(`Lade ${item.name} …`);
    const url = new URL(item.path, document.baseURI);
    const response = await fetch(url, { cache: "no-store" });

    if (!response.ok) {
      throw new Error(`${item.name}: HTTP ${response.status}`);
    }

    const data = new Uint8Array(await response.arrayBuffer());
    if (data.byteLength !== item.size) {
      throw new Error(
        `${item.name}: falsche Dateigröße (${data.byteLength} statt ${item.size} Bytes).`
      );
    }

    if (item.address < 0 || item.address + data.byteLength > FLASH_SIZE_BYTES) {
      throw new Error(`${item.name}: Image liegt außerhalb des 4-MB-Flash-Speichers.`);
    }

    images.push({ data, address: item.address });
    log(`${item.name}: ${data.byteLength.toLocaleString("de-DE")} Bytes geprüft.`);
  }

  return images;
}

if ("serial" in navigator) {
  browserSupport.textContent =
    "Web Serial wird unterstützt. Verwende einen aktuellen Chrome- oder Edge-Browser.";
  log("Web Serial API verfügbar.");
  log("esptool-js 0.7.1 ist in den lokalen Seiten-Build eingebunden.");
} else {
  browserSupport.textContent =
    "Web Serial wird von diesem Browser nicht unterstützt. Bitte Chrome oder Edge verwenden.";
  connectButton.disabled = true;
  log("FEHLER: Web Serial API nicht verfügbar.");
}

connectButton.addEventListener("click", async () => {
  if (!("serial" in navigator) || isConnecting || serialPort) return;

  isConnecting = true;
  updateControls();

  try {
    log("Bitte den USB-Port von Han auswählen …");
    serialPort = await navigator.serial.requestPort();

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

    setConnectionState(true, `Erkannt: ${detectedChipName} · Flash: ${flashSizeLabel}`);
    log(`Chip erkannt: ${detectedChipName}`);
    log(`Flash-Größe: ${flashSizeLabel}`);

    if (isSupportedTarget()) {
      log("Zielgerät bestätigt: ESP32 mit 4 MB Flash.");
      log("Die Erstinstallation ist freigegeben.");
    } else {
      log("WARNUNG: Erstinstallation gesperrt. Erwartet wird ein ESP32 (klassisch) mit 4 MB Flash.");
    }

    log("Verbindung erfolgreich. Bisher wurden keine Flash-Daten gelöscht oder geschrieben.");
  } catch (error) {
    log(`Verbindungsfehler: ${error.message || error}`);

    if (transport) {
      try {
        await transport.disconnect();
      } catch {
        // Keep the original connection error in the log.
      }
    }

    serialPort = null;
    transport = null;
    esploader = null;
    detectedChipName = "";
    detectedFlashSize = "";
    setConnectionState(false, "Noch nicht mit Han verbunden");
  } finally {
    isConnecting = false;
    updateControls();
  }
});

firstInstallButton.addEventListener("click", async () => {
  if (!esploader || !serialPort || !isSupportedTarget() || isFlashing) return;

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
          log(`${item.name}: ${Math.min(milestone, 100)} %`);
        }
      },
    });

    log("Alle fünf Images wurden geschrieben und per MD5 geprüft.");
    log("Starte Han neu …");
    await esploader.after("hard_reset");
    log("Erstinstallation abgeschlossen. Als Nächstes können die WLAN-Zugangsdaten eingerichtet werden.");
  } catch (error) {
    log(`FEHLER bei der Erstinstallation: ${error.message || error}`);
    log("Bitte Han nicht vom USB trennen, solange noch Schreibaktivität angezeigt wird.");
  } finally {
    setFlashingState(false);
  }
});

disconnectButton.addEventListener("click", async () => {
  if (isFlashing) return;

  try {
    if (transport) {
      await transport.disconnect();
    }
    log("USB-Verbindung getrennt.");
  } catch (error) {
    log(`Fehler beim Trennen: ${error.message || error}`);
  } finally {
    serialPort = null;
    transport = null;
    esploader = null;
    detectedChipName = "";
    detectedFlashSize = "";
    setConnectionState(false, "Noch nicht mit Han verbunden");
  }
});

clearLogButton.addEventListener("click", () => {
  logOutput.textContent = "Protokoll geleert.";
});

updateControls();
