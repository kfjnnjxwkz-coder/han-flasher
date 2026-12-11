const connectButton = document.querySelector("#connectButton");
const disconnectButton = document.querySelector("#disconnectButton");
const clearLogButton = document.querySelector("#clearLogButton");
const logOutput = document.querySelector("#logOutput");
const browserSupport = document.querySelector("#browserSupport");
const connectionLabel = document.querySelector("#connectionLabel");
const connectionDot = document.querySelector("#connectionDot");

let serialPort = null;

function log(message) {
  const timestamp = new Date().toLocaleTimeString("de-DE");
  logOutput.textContent += `\n[${timestamp}] ${message}`;
  logOutput.scrollTop = logOutput.scrollHeight;
}

function setConnected(connected) {
  connectionDot.classList.toggle("connected", connected);
  connectionLabel.textContent = connected
    ? "Serieller Port ausgewählt"
    : "Noch nicht mit Han verbunden";
  connectButton.disabled = connected;
  disconnectButton.disabled = !connected;
}

if ("serial" in navigator) {
  browserSupport.textContent = "Web Serial wird unterstützt. Verwende einen aktuellen Chrome- oder Edge-Browser.";
  log("Web Serial API verfügbar.");
} else {
  browserSupport.textContent = "Web Serial wird von diesem Browser nicht unterstützt. Bitte Chrome oder Edge verwenden.";
  connectButton.disabled = true;
  log("FEHLER: Web Serial API nicht verfügbar.");
}

connectButton.addEventListener("click", async () => {
  if (!("serial" in navigator)) return;
  try {
    serialPort = await navigator.serial.requestPort();
    await serialPort.open({ baudRate: 115200 });
    setConnected(true);
    log("Serieller Port geöffnet (115200 Baud).");
    log("Verbindung steht. Chip-Erkennung und Flash-Funktionen folgen im nächsten Entwicklungsschritt.");
  } catch (error) {
    if (error.name === "NotFoundError") {
      log("Keine Port-Auswahl getroffen.");
    } else {
      log(`Verbindungsfehler: ${error.message}`);
    }
  }
});

disconnectButton.addEventListener("click", async () => {
  try {
    if (serialPort) {
      await serialPort.close();
      serialPort = null;
    }
    setConnected(false);
    log("Serieller Port getrennt.");
  } catch (error) {
    log(`Fehler beim Trennen: ${error.message}`);
  }
});

clearLogButton.addEventListener("click", () => {
  logOutput.textContent = "Protokoll geleert.";
});

window.addEventListener("beforeunload", () => {
  if (serialPort?.readable || serialPort?.writable) {
    // Browser releases the serial handle when the page is closed.
  }
});
