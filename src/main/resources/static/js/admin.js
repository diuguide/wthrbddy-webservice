(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const colors = ["#73e2bc", "#8bbaff", "#edc181", "#b4a2fa"];
  const names = {
    reporting: "Reporting",
    delayed: "Delayed",
    stale: "Stale",
    waiting: "Waiting",
  };
  const svgNS = "http://www.w3.org/2000/svg";
  let snapshot = null;
  let receivedAt = 0;
  let unit = "F";
  let metric = "temperature";
  let busy = false;
  let initialized = false;
  let windowMinutes = 60;
  const visible = new Set([1, 2, 3, 4]);
  try {
    unit = localStorage.getItem("weatherbuddy-unit") === "C" ? "C" : "F";
  } catch (_) {
    /* Optional storage. */
  }

  function now() {
    return snapshot
      ? Date.parse(snapshot.serverTime) + performance.now() - receivedAt
      : Date.now();
  }
  function latest(station) {
    return station.readings.at(-1);
  }
  function age(reading) {
    return reading
      ? Math.max(0, (now() - Date.parse(reading.receivedAt)) / 1000)
      : null;
  }
  function state(reading) {
    const seconds = age(reading);
    return seconds === null
      ? "waiting"
      : seconds <= 15
        ? "reporting"
        : seconds <= 60
          ? "delayed"
          : "stale";
  }
  function duration(seconds) {
    if (seconds === null) return "No data";
    if (seconds < 60) return Math.floor(seconds) + "s";
    if (seconds < 3600) return Math.floor(seconds / 60) + "m";
    if (seconds < 86400) return Math.floor(seconds / 3600) + "h";
    return Math.floor(seconds / 86400) + "d";
  }
  function temperature(f) {
    return unit === "C" ? ((f - 32) * 5) / 9 : f;
  }
  function value(reading) {
    return metric === "humidity"
      ? reading.humidity
      : temperature(reading.temperatureF);
  }
  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function svg(tag, attrs, text) {
    const node = document.createElementNS(svgNS, tag);
    Object.entries(attrs).forEach(([key, val]) => node.setAttribute(key, val));
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function setReading(node, reading, suffix) {
    node.replaceChildren(
      document.createTextNode(reading),
      element("small", "", suffix),
    );
  }
  function initialize() {
    $("station-grid").replaceChildren();
    $("hardware-rows").replaceChildren();
    snapshot.stations.forEach((station, index) => {
      const card =
        $("station-template").content.firstElementChild.cloneNode(true);
      card.id = "station-" + station.id;
      card.style.setProperty("--station-color", colors[index]);
      const link = card.querySelector(".station-name");
      link.textContent = station.name;
      link.href = "/station/" + station.id;
      card.querySelector(".station-sensor").textContent =
        station.sensor + " · Pico W";
      card
        .querySelector(".sparkline")
        .setAttribute("aria-label", station.name + " recent temperature trend");
      $("station-grid").append(card);
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      const stationLink = element("a", "", station.name);
      stationLink.href = "/station/" + station.id;
      cell.append(stationLink);
      row.append(cell);
      const sensorCell = document.createElement("td");
      sensorCell.append(element("span", "sensor-chip", station.sensor));
      row.append(sensorCell);
      [station.sensorPins, station.buttonPin, "SSD1306 · 128 × 64"].forEach(
        (text) => row.append(element("td", "", text)),
      );
      $("hardware-rows").append(row);
      const legend = element("button", "legend-button");
      legend.type = "button";
      legend.setAttribute("aria-pressed", "true");
      legend.setAttribute("aria-label", "Show " + station.name + " on chart");
      const line = element("span", "legend-line");
      line.style.background = colors[index];
      legend.append(line, document.createTextNode(station.name));
      legend.addEventListener("click", () => {
        if (visible.has(station.id)) visible.delete(station.id);
        else visible.add(station.id);
        legend.setAttribute("aria-pressed", String(visible.has(station.id)));
        drawChart();
      });
      $("chart-legend").append(legend);
    });
    initialized = true;
  }
  function drawSparkline(station, index) {
    const chart = $("station-" + station.id).querySelector(".sparkline");
    chart.replaceChildren();
    const readings = station.readings.filter(
      (r) => now() - Date.parse(r.receivedAt) <= 900000,
    );
    if (!readings.length) {
      chart.append(
        svg("line", {
          x1: 0,
          y1: 28,
          x2: 260,
          y2: 28,
          stroke: "#344353",
          "stroke-dasharray": "3 5",
        }),
      );
      return;
    }
    const low = Math.min(...readings.map((r) => r.temperatureF)) - 0.25;
    const high = Math.max(...readings.map((r) => r.temperatureF)) + 0.25;
    const start = Date.parse(readings[0].receivedAt);
    const end = Math.max(start + 60000, Date.parse(readings.at(-1).receivedAt));
    let path = "";
    readings.forEach((r, i) => {
      const x = ((Date.parse(r.receivedAt) - start) / (end - start)) * 256 + 2;
      const y = 32 - ((r.temperatureF - low) / (high - low)) * 27;
      const gap =
        i === 0 ||
        Date.parse(r.receivedAt) - Date.parse(readings[i - 1].receivedAt) >
          20000;
      path += (gap ? "M" : "L") + x.toFixed(1) + "," + y.toFixed(1);
    });
    chart.append(
      svg("path", {
        d: path,
        fill: "none",
        stroke: colors[index],
        "stroke-width": 1.6,
      }),
    );
    const last = readings.at(-1);
    chart.append(
      svg("circle", {
        cx: ((Date.parse(last.receivedAt) - start) / (end - start)) * 256 + 2,
        cy: 32 - ((last.temperatureF - low) / (high - low)) * 27,
        r: 2.5,
        fill: colors[index],
      }),
    );
  }
  function render() {
    if (!snapshot) return;
    if (!initialized) initialize();
    const fresh = snapshot.stations
      .map(latest)
      .filter((r) => state(r) === "reporting");
    $("reporting-count").textContent = fresh.length;
    $("network-summary").textContent =
      fresh.length === 4
        ? "All stations are reporting"
        : 4 - fresh.length + " awaiting a fresh reading";
    const mean = (key) =>
      fresh.reduce((total, r) => total + r[key], 0) / fresh.length;
    $("average-temperature").textContent = fresh.length
      ? temperature(mean("temperatureF")).toFixed(1) + "°" + unit
      : "—";
    $("average-humidity").textContent = fresh.length
      ? mean("humidity").toFixed(1) + "%"
      : "—";
    const mostRecent = snapshot.stations
      .filter((s) => latest(s))
      .sort((a, b) => age(latest(a)) - age(latest(b)))[0];
    $("latest-reading").textContent = mostRecent
      ? duration(age(latest(mostRecent))) + " ago"
      : "—";
    $("latest-source").textContent = mostRecent
      ? mostRecent.name + " · server received"
      : "Waiting for station data";
    const health = document.createDocumentFragment();
    snapshot.stations.forEach((station, index) => {
      const reading = latest(station),
        status = state(reading);
      const card = $("station-" + station.id);
      const badge = card.querySelector(".status-badge");
      badge.className = "status-badge " + status;
      badge.textContent = names[status];
      setReading(
        card.querySelector(".station-temperature"),
        reading ? temperature(reading.temperatureF).toFixed(1) : "—",
        "°" + unit,
      );
      setReading(
        card.querySelector(".station-humidity"),
        reading ? reading.humidity.toFixed(1) : "—",
        "%",
      );
      const ageLabel = card.querySelector(".station-age");
      ageLabel.textContent = reading
        ? "Received " + duration(age(reading)) + " ago"
        : "Awaiting first reading";
      ageLabel.title = reading
        ? new Date(reading.receivedAt).toLocaleString()
        : "";
      card.querySelector(".station-count").textContent =
        station.receivedCount.toLocaleString() + " readings";
      const row = element("div", "health-row");
      row.append(
        element("i", "status-dot " + status),
        element("span", "", station.name),
        element(
          "strong",
          "",
          reading
            ? names[status] + " · " + duration(age(reading)) + " ago"
            : "No data yet",
        ),
      );
      health.append(row);
    });
    $("health-list").replaceChildren(health);
    $("service-version").textContent = snapshot.version;
    $("service-uptime").textContent = duration(
      Math.max(0, (now() - Date.parse(snapshot.startedAt)) / 1000),
    );
  }
  function drawChart() {
    if (!snapshot) return;
    const chart = $("trend-chart");
    chart.replaceChildren();
    const width = Math.max(
      280,
      Math.round(chart.getBoundingClientRect().width),
    );
    chart.setAttribute("viewBox", "0 0 " + width + " 235");
    const suffix = metric === "humidity" ? "%" : "°" + unit;
    $("chart-unit").textContent = suffix;
    chart.append(
      svg("title", { id: "chart-title" }, "Station " + metric + " trends"),
    );
    const end = now(),
      start = end - windowMinutes * 60000;
    const series = snapshot.stations
      .filter((s) => visible.has(s.id))
      .map((station) => ({
        id: station.id,
        readings: station.readings.filter(
          (r) => Date.parse(r.receivedAt) >= start,
        ),
      }));
    const values = series.flatMap((s) => s.readings.map(value));
    const empty = $("chart-empty");
    empty.hidden = values.length > 0;
    empty.textContent = visible.size
      ? "No readings in this window yet."
      : "Select a station below to show its readings.";
    chart.append(
      svg(
        "desc",
        { id: "chart-desc" },
        values.length
          ? series
              .map(
                (s) =>
                  "Station " +
                  s.id +
                  ": " +
                  s.readings.length +
                  " received readings",
              )
              .join(". ")
          : "No readings in the selected time window.",
      ),
    );
    const min = values.length
      ? Math.floor(Math.min(...values) - 1)
      : metric === "humidity"
        ? 0
        : unit === "F"
          ? 60
          : 15;
    const max = values.length
      ? Math.ceil(Math.max(...values) + 1)
      : metric === "humidity"
        ? 100
        : unit === "F"
          ? 80
          : 30;
    const x = (time) => 48 + ((time - start) / (end - start)) * (width - 60);
    const y = (val) => 191 - ((val - min) / (max - min)) * 172;
    for (let i = 0; i <= 4; i++) {
      const val = min + ((max - min) * i) / 4,
        yy = y(val);
      chart.append(
        svg("line", {
          x1: 48,
          x2: width - 12,
          y1: yy,
          y2: yy,
          stroke: "#283747",
          "stroke-dasharray": "3 5",
        }),
      );
      chart.append(
        svg(
          "text",
          {
            x: 35,
            y: yy + 4,
            fill: "#8ca1b5",
            "text-anchor": "end",
            "font-size": 11,
            "font-family": "monospace",
          },
          val.toFixed(1),
        ),
      );
    }
    const ticks = width < 450 ? 2 : 4;
    for (let i = 0; i <= ticks; i++) {
      const time = start + ((end - start) * i) / ticks;
      chart.append(
        svg(
          "text",
          {
            x: x(time),
            y: 221,
            fill: "#8ca1b5",
            "text-anchor": i === 0 ? "start" : i === ticks ? "end" : "middle",
            "font-size": 11,
            "font-family": "monospace",
          },
          new Date(time).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
        ),
      );
    }
    series.forEach((s) => {
      let path = "";
      s.readings.forEach((r, index) => {
        const time = Date.parse(r.receivedAt);
        const gap =
          index === 0 ||
          time - Date.parse(s.readings[index - 1].receivedAt) > 20000;
        path +=
          (gap ? "M" : "L") + x(time).toFixed(1) + "," + y(value(r)).toFixed(1);
      });
      chart.append(
        svg("path", {
          d: path,
          fill: "none",
          stroke: colors[s.id - 1],
          "stroke-width": 2,
          "stroke-linejoin": "round",
        }),
      );
      const last = s.readings.at(-1);
      if (last) {
        const dot = svg("circle", {
          cx: x(Date.parse(last.receivedAt)),
          cy: y(value(last)),
          r: 3,
          fill: colors[s.id - 1],
        });
        dot.append(
          svg(
            "title",
            {},
            "Station " +
              s.id +
              ": " +
              value(last).toFixed(1) +
              suffix +
              " · " +
              new Date(last.receivedAt).toLocaleTimeString(),
          ),
        );
        chart.append(dot);
      }
    });
  }
  function showUnit() {
    document
      .querySelectorAll("[data-unit]")
      .forEach((button) =>
        button.setAttribute(
          "aria-pressed",
          String(button.dataset.unit === unit),
        ),
      );
    render();
    drawChart();
  }
  async function refresh() {
    if (busy) return;
    busy = true;
    $("refresh-button").disabled = true;
    try {
      const response = await fetch("/api/admin/overview", {
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      });
      if (response.status === 401 || response.status === 403) {
        window.location.assign("/login");
        return;
      }
      if (!response.ok) throw new Error("Service unavailable");
      const data = await response.json();
      if (
        !Array.isArray(data.stations) ||
        data.stations.length !== 4 ||
        !Number.isFinite(Date.parse(data.serverTime))
      )
        throw new Error("Invalid response");
      snapshot = data;
      receivedAt = performance.now();
      render();
      snapshot.stations.forEach(drawSparkline);
      drawChart();
      $("refresh-message").className = "refresh-message";
      $("refresh-message").textContent =
        "Last synced " +
        new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }) +
        " · Automatic refresh every 10 seconds";
      $("connection-label").textContent = "Webservice connected";
      $("connection-dot").className = "status-dot reporting";
    } catch (_) {
      $("refresh-message").className = "refresh-message error";
      $("refresh-message").textContent =
        "Unable to reach the service. Showing previous data; retrying automatically.";
      $("connection-label").textContent = "Connection interrupted";
      $("connection-dot").className = "status-dot stale";
    } finally {
      busy = false;
      $("refresh-button").disabled = false;
    }
  }
  document.querySelectorAll("[data-unit]").forEach((button) =>
    button.addEventListener("click", () => {
      unit = button.dataset.unit;
      try {
        localStorage.setItem("weatherbuddy-unit", unit);
      } catch (_) {
        /* Optional storage. */
      }
      showUnit();
    }),
  );
  document.querySelectorAll("[data-metric]").forEach((button) =>
    button.addEventListener("click", () => {
      metric = button.dataset.metric;
      document
        .querySelectorAll("[data-metric]")
        .forEach((b) =>
          b.setAttribute("aria-pressed", String(b.dataset.metric === metric)),
        );
      drawChart();
    }),
  );
  $("time-window").addEventListener("change", () => {
    windowMinutes = Number($("time-window").value);
    drawChart();
  });
  $("refresh-button").addEventListener("click", refresh);
  document.querySelectorAll(".nav-item").forEach((link) =>
    link.addEventListener("click", () => {
      document
        .querySelectorAll(".nav-item")
        .forEach((item) => item.classList.toggle("active", item === link));
    }),
  );
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) refresh();
  });
  window.addEventListener("resize", drawChart);
  setInterval(() => {
    if (!document.hidden) refresh();
  }, 10000);
  setInterval(() => {
    if (!document.hidden) render();
  }, 1000);
  showUnit();
  refresh();
})();
