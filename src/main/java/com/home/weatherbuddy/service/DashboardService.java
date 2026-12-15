package com.home.weatherbuddy.service;

import com.home.weatherbuddy.model.StationReading;
import edu.umd.cs.findbugs.annotations.SuppressFBWarnings;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;

@Service
public class DashboardService {
  private final MemoryService memory;
  private final Instant startedAt = Instant.now();

  @SuppressFBWarnings(value = "EI_EXPOSE_REP2", justification = "Spring singleton injection")
  public DashboardService(MemoryService memory) {
    this.memory = memory;
  }

  public Map<String, Object> snapshot() {
    List<Map<String, Object>> stations = new ArrayList<>();
    Map<Integer, List<StationReading>> history = memory.fleetHistory();
    for (int id = 1; id <= 4; id++) {
      stations.add(Map.of(
          "id", id, "name", "Station " + id,
          "sensor", id <= 2 ? "DHT22" : "HDC1080",
          "sensorPins", id <= 2 ? "GP15" : "SDA GP26 · SCL GP27",
          "buttonPin", id == 4 ? "GP14 · physical 19 → 18 (GND)" : "GP17 · physical 22 → GND",
          "readings", history.get(id),
          "receivedCount", memory.receivedCount(id)));
    }
    return Map.of("serverTime", Instant.now(), "startedAt", startedAt,
        "version", System.getenv().getOrDefault("GAE_VERSION", "local-development"),
        "refreshSeconds", 10, "historyMinutes", 60, "stations", stations);
  }
}
