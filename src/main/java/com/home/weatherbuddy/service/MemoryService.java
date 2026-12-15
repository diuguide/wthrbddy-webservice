package com.home.weatherbuddy.service;

import java.util.Map;
import java.util.ArrayDeque;
import java.util.HashMap;
import java.util.List;
import java.time.Instant;
import java.time.ZoneOffset;
import com.home.weatherbuddy.model.StationReading;

import com.home.weatherbuddy.model.StationInstance;
import org.springframework.stereotype.Service;

@Service
public class MemoryService {
    private final Map<String, StationInstance> storage;
    private final Map<Integer, ArrayDeque<StationReading>> history = new HashMap<>();
    private final long[] receivedCounts = new long[5];

    public MemoryService() {
        // Concurrent storage for thread-safety in a web app environment
        this.storage = new java.util.concurrent.ConcurrentHashMap<>();
    }

    public synchronized void create(String key, StationInstance value) {
        storage.put(key, value);
        record(value);
    }

    public StationInstance read(String key) {
        return storage.get(key);
    }

    public synchronized void update(String key, StationInstance value) {
        if (storage.containsKey(key)) {
            storage.put(key, value);
            record(value);
        }
    }

    public synchronized void delete(String key) {
        StationInstance previous = storage.remove(key);
        if (previous != null) {
            history.remove(previous.getStationId());
            if (previous.getStationId() >= 1 && previous.getStationId() <= 4) {
                receivedCounts[previous.getStationId()] = 0;
            }
        }
    }

    private void record(StationInstance value) {
        int id = value.getStationId();
        if (id < 1 || id > 4 || value.getTimestamp() == null
                || value.getTemp() == null || value.getHumidity() == null
                || !Double.isFinite(value.getTemp()) || !Double.isFinite(value.getHumidity())) {
            return;
        }
        ArrayDeque<StationReading> readings = history.computeIfAbsent(id, ignored -> new ArrayDeque<>());
        Instant time = value.getTimestamp().toInstant(ZoneOffset.UTC);
        readings.addLast(new StationReading(time, value.getTemp(), value.getHumidity()));
        receivedCounts[id]++;
        // Bound memory even for unusually fast senders; retain the last sample
        // when a device stops reporting so its stale state remains visible.
        while (readings.size() > 720 || (readings.size() > 1
                && readings.getFirst().receivedAt().isBefore(time.minusSeconds(3600)))) {
            readings.removeFirst();
        }
    }

    public synchronized Map<Integer, List<StationReading>> fleetHistory() {
        Map<Integer, List<StationReading>> snapshot = new HashMap<>();
        for (int id = 1; id <= 4; id++) {
            ArrayDeque<StationReading> readings = history.get(id);
            snapshot.put(id, readings == null ? List.of() : List.copyOf(readings));
        }
        return snapshot;
    }

    public synchronized long receivedCount(int id) {
        return receivedCounts[id];
    }

    public boolean exists(String key) {
        return storage.containsKey(key);
    }

    public String printAllContents() {
        StringBuilder sb = new StringBuilder("Memory Contents:\n");
        storage.forEach((key, value) -> sb.append(key).append(" -> ").append(value.toString()).append("\n"));
        return sb.toString();
    }
}
