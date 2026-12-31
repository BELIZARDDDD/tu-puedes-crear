const DAILY_LIMIT = 10;
const RECIPIENT_PROPERTY = "ORDER_RECIPIENT";
const DAILY_COUNTS_PROPERTY = "ORDER_DAILY_COUNTS";

function doPost(event) {
  const parameters = event && event.parameter ? event.parameter : {};
  if (String(parameters._honey || "").trim()) {
    return responsePage("No se pudo procesar la solicitud.");
  }

  const name = String(parameters.name || "").trim();
  const email = String(parameters.email || "").trim().toLowerCase();
  const service = String(parameters.service || "").trim();
  const promo = String(parameters.promo || "").trim().toUpperCase();
  const details = String(parameters.details || "").trim();
  const portfolioPermission = parameters.portfolioPermission === "on";

  if (!name || name.length > 100 || !isValidEmail(email) || email.length > 254 ||
      !service || service.length > 100 || !details || details.length > 5000 ||
      promo.length > 50) {
    return responsePage("Revisa los datos del formulario e inténtalo de nuevo.");
  }
  if (promo === "FREESHORTX" && !portfolioPermission) {
    return responsePage("Para usar FREESHORTX, debes autorizar que el video aparezca en el portafolio.");
  }

  const properties = PropertiesService.getScriptProperties();
  const recipient = String(properties.getProperty(RECIPIENT_PROPERTY) || "").trim();
  if (!isValidEmail(recipient)) {
    return responsePage("El buzón receptor todavía no está configurado. Avísale al dueño del sitio.");
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    return responsePage("El servicio está ocupado. Espera un momento e inténtalo de nuevo.");
  }

  try {
    const today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd");
    const storedCounts = properties.getProperty(DAILY_COUNTS_PROPERTY);
    let dailyRecord = storedCounts ? JSON.parse(storedCounts) : { date: today, counts: {} };
    if (!dailyRecord || typeof dailyRecord !== "object" || Array.isArray(dailyRecord)) {
      throw new Error("Invalid daily count data");
    }
    if (dailyRecord.date !== today) dailyRecord = { date: today, counts: {} };
    if (!dailyRecord.counts || typeof dailyRecord.counts !== "object" || Array.isArray(dailyRecord.counts)) {
      throw new Error("Invalid daily count data");
    }

    const emailKey = hashEmail(email);
    const sentToday = Number(dailyRecord.counts[emailKey] || 0);
    if (!Number.isInteger(sentToday) || sentToday < 0) {
      throw new Error("Invalid daily count");
    }
    if (sentToday >= DAILY_LIMIT) {
      return responsePage("Este correo ya alcanzó el máximo de 10 solicitudes de hoy. Podrás enviar otra mañana.");
    }

    const body = [
      `Nombre: ${name}`,
      `Correo para responder: ${email}`,
      `Servicio: ${service}`,
      `Código promo: ${promo || "(ninguno)"}`,
      `Permiso para mostrar el resultado: ${portfolioPermission ? "Sí" : "No"}`,
      "",
      "Detalles:",
      details
    ].join("\n");

    MailApp.sendEmail({
      to: recipient,
      replyTo: email,
      subject: `Nueva solicitud de edición | ${name}`,
      body: body
    });

    dailyRecord.counts[emailKey] = sentToday + 1;
    properties.setProperty(DAILY_COUNTS_PROPERTY, JSON.stringify(dailyRecord));
    return responsePage("¡Solicitud enviada! Ya puedes cerrar esta pestaña.");
  } catch (error) {
    console.error(error);
    return responsePage("No se pudo enviar el pedido. Avísale al dueño del sitio para revisar la configuración de Gmail.");
  } finally {
    lock.releaseLock();
  }
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || ""));
}

function hashEmail(email) {
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    email,
    Utilities.Charset.UTF_8
  );
  return digest.map(byte => ("0" + (byte & 0xff).toString(16)).slice(-2)).join("");
}

function responsePage(message) {
  const safeMessage = escapeHtml(message);
  return HtmlService.createHtmlOutput(
    `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Pedido · Tofu</title><style>body{margin:0;padding:40px 20px;background:#0d0d12;color:#f5f2ee;font:17px/1.6 Arial,sans-serif}.card{max-width:560px;margin:10vh auto;padding:32px;border:1px solid #494252;background:#15151d}h1{color:#b89bff;font-size:24px}a{color:#d4c3ff}</style></head><body><main class="card"><h1>Pedido · Tofu</h1><p>${safeMessage}</p><a href="https://belizardddd.github.io/Portafolio-de-Tofu/">Volver al portafolio</a></main></body></html>`
  );
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
