(() => {
  let unit = "F";
  try {
    unit = localStorage.getItem("weatherbuddy-unit") === "C" ? "C" : "F";
  } catch (_) {
    /* Storage is optional. */
  }
  const buttons = document.querySelectorAll("[data-unit]");
  function showUnit() {
    const temperature = document.getElementById("temperature");
    const raw = temperature.getAttribute("data-fahrenheit");
    if (raw !== null && raw !== "" && Number.isFinite(Number(raw))) {
      const fahrenheit = Number(raw);
      temperature.textContent = (
        unit === "C" ? ((fahrenheit - 32) * 5) / 9 : fahrenheit
      ).toFixed(1);
    }
    document.querySelectorAll("[data-temperature-unit]").forEach((label) => {
      label.textContent = unit;
    });
    buttons.forEach((button) =>
      button.setAttribute("aria-pressed", String(button.dataset.unit === unit)),
    );
  }
  buttons.forEach((button) =>
    button.addEventListener("click", () => {
      unit = button.dataset.unit;
      try {
        localStorage.setItem("weatherbuddy-unit", unit);
      } catch (_) {
        /* Storage is optional. */
      }
      showUnit();
    }),
  );
  const refreshButton = document.getElementById("refresh-button");
  const status = document.getElementById("update-status");
  async function refresh() {
    if (refreshButton.disabled) return;
    refreshButton.disabled = true;
    status.textContent = "Checking for new measurements…";
    try {
      const response = await fetch(window.location.pathname, {
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error("Could not refresh");
      const page = new DOMParser().parseFromString(
        await response.text(),
        "text/html",
      );
      const readings = page.getElementById("readings");
      if (!readings) throw new Error("Missing readings");
      document.getElementById("readings").replaceWith(readings);
      showUnit();
      status.textContent =
        "Checked at " +
        new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }) +
        " · Auto refresh on";
    } catch (_) {
      status.textContent =
        "Couldn’t refresh · Showing previous readings. Retrying in 30 seconds.";
    } finally {
      refreshButton.disabled = false;
    }
  }
  refreshButton.addEventListener("click", refresh);
  setInterval(refresh, 30000);
  showUnit();
})();
