(() => {
  const config = window.APP_CONFIG || {};
  const form = document.getElementById("download-form");
  const urlInput = document.getElementById("video-url");
  const formatInput = document.getElementById("format");
  const qualityGroup = document.getElementById("quality-group");
  const submitButton = document.getElementById("submit-button");
  const status = document.getElementById("status");

  const setStatus = (message, kind = "") => {
    status.textContent = message;
    status.className = `status ${kind}`;
  };

  document.getElementById("paste-button").addEventListener("click", async () => {
    try {
      urlInput.value = await navigator.clipboard.readText();
      urlInput.focus();
    } catch {
      setStatus("Le presse-papiers n'est pas accessible dans ce navigateur.", "error");
    }
  });

  formatInput.addEventListener("change", () => {
    qualityGroup.hidden = formatInput.value === "audio";
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!config.apiBaseUrl || config.apiBaseUrl.includes("YOUR-WORKER")) {
      setStatus("Configuration incomplète : renseigne l'adresse du Worker dans config.js.", "error");
      return;
    }
    const turnstileToken = window.turnstile?.getResponse?.();
    if (!turnstileToken) {
      setStatus("Merci de valider la vérification anti-robot.", "error");
      return;
    }

    submitButton.disabled = true;
    setStatus("Envoi de la demande…");
    const payload = {
      url: urlInput.value.trim(),
      format: formatInput.value,
      quality: document.getElementById("quality").value,
      turnstileToken
    };

    try {
      const response = await fetch(`${config.apiBaseUrl.replace(/\/$/, "")}/download`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "La demande n'a pas pu être envoyée.");
      setStatus("Demande envoyée ! Le traitement peut prendre quelques minutes.", "success");
      const link = document.createElement("a");
      link.href = result.actionsUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Suivre le traitement sur GitHub Actions";
      link.style.cssText = "display:block;text-align:center;margin-top:8px;color:#d9ff65;font-size:11px;text-decoration:none";
      status.appendChild(document.createElement("br"));
      status.appendChild(link);
      window.turnstile?.reset?.();
    } catch (error) {
      setStatus(error.message || "Une erreur est survenue.", "error");
      window.turnstile?.reset?.();
    } finally {
      submitButton.disabled = false;
    }
  });

})();
