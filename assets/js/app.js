import { ESPLoader, Transport } from "esptool-js";

const connectButton = document.querySelector("#connectButton");
const disconnectButton = document.querySelector("#disconnectButton");
const clearLogButton = document.querySelector("#clearLogButton");
const logOutput = document.querySelector("#logOutput");
const browserSupport = document.querySelector("#browserSupport");
const connectionLabel = document.querySelector("#connectionLabel");
const connectionDot = document.querySelector("#connectionDot");

let serialPort = null;
let transport = null;
let esploader = null;
let isConnecting = false;

function log(message) {
  const timestamp = new Date().toLocaleTimeString("de-DE");
  logOutput.textContent += `\n[${timestamp}] ${message}`;
  logOutput.scrollTop = logOutput.scrollHeight;
}

function appendTerminalText(message) {
  logOutput.textContent += message;
  logOutput.scrollTop = logOutput.scrollHeight;
}

function setConnectionState(connected, label) {
  connectionDot.classList.toggle("connected", connected);
  connectionLabel.textContent = label;
  connectButton.disabled = connected || isConnecting || !("serial" in navigator);
  disconnectButton.disabled = !connected;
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
  connectButton.disabled = true;

  try {
    log("Bitte den USB-Port von Han auswählen …");
    serialPort = await navigator.serial.requestPort();

    transport = new Transport(serialPort, false);
    esploader = new ESPLoader({
      transport,
      baudrate: 115200,
      terminal,
      debugLogging: false,
      serialOptions: { bufferSize: 65536 },
    });

    log("Verbinde mit dem ESP32-ROM-Bootloader …");
    const chipName = await esploader.main();

    let flashSizeLabel = "nicht ermittelt";
    try {
      const detectedFlashSize = await esploader.detectFlashSize();
      if (detectedFlashSize) flashSizeLabel = detectedFlashSize;
    } catch (error) {
      log(`Flash-Größe konnte nicht ausgelesen werden: ${error.message}`);
    }

    setConnectionState(true, `Erkannt: ${chipName} · Flash: ${flashSizeLabel}`);
    log(`Chip erkannt: ${chipName}`);
    log(`Flash-Größe: ${flashSizeLabel}`);
    log("Verbindung erfolgreich. Es wurden keine Flash-Daten gelöscht oder geschrieben.");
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
    setConnectionState(false, "Noch nicht mit Han verbunden");
  } finally {
    isConnecting = false;
    connectButton.disabled = Boolean(serialPort) || !("serial" in navigator);
  }
});

disconnectButton.addEventListener("click", async () => {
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
    setConnectionState(false, "Noch nicht mit Han verbunden");
  }
});

clearLogButton.addEventListener("click", () => {
  logOutput.textContent = "Protokoll geleert.";
});
