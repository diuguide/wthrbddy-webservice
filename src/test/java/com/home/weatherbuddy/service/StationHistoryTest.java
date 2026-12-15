package com.home.weatherbuddy.service;

import static org.junit.jupiter.api.Assertions.*;

import com.home.weatherbuddy.model.StationInstance;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;

class StationHistoryTest {
  @Test
  void repeatedUploadsAreImmutableAndMemoryIsBounded() {
    MemoryService memory = new MemoryService();
    InboundService inbound = new InboundService(memory);
    inbound.processInboundData(72.0, 50.0, 1);
    var first = memory.fleetHistory().get(1);
    for (int i = 0; i < 800; i++) {
      inbound.processInboundData(73.0, 51.0, 1);
    }
    assertEquals(72.0, first.get(0).temperatureF());
    assertEquals(1, first.size());
    assertEquals(720, memory.fleetHistory().get(1).size());
    assertEquals(801, memory.receivedCount(1));
    assertThrows(UnsupportedOperationException.class, () -> first.clear());
  }

  @Test
  void oldHistoryIsTrimmedAndUnknownStationsDoNotEnterFleet() {
    MemoryService memory = new MemoryService();
    StationInstance old = new StationInstance(70.0, 50.0, 3);
    old.setTimestamp(LocalDateTime.now(ZoneOffset.UTC).minusHours(2));
    memory.create("station_3", old);
    memory.create("station_3", new StationInstance(72.0, 60.0, 3));
    memory.create("station_2147483647", new StationInstance(1.0, 2.0, 2147483647));
    var history = memory.fleetHistory();
    assertEquals(4, history.size());
    assertEquals(1, history.get(3).size());
    assertEquals(72.0, history.get(3).get(0).temperatureF());
    assertFalse(history.containsKey(2147483647));
    assertTrue(history.get(4).isEmpty());
  }
}
