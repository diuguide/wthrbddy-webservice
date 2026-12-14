package com.home.weatherbuddy.controller;

import com.home.weatherbuddy.model.StationInstance;
import com.home.weatherbuddy.service.MemoryService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class WeatherPageTest {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private MemoryService memoryService;

    @Test
    void missingStationRendersWaitingState() throws Exception {
        mockMvc.perform(get("/station/987654"))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("Awaiting data")))
                .andExpect(content().string(containsString("987654")))
                .andExpect(content().string(containsString("No measurement yet")));
    }

    @Test
    void stationRendersReadingsEvenWithoutTimestamp() throws Exception {
        StationInstance station = new StationInstance(72.5, 48.0, 987655);
        station.setTimestamp(null);
        memoryService.create("station_987655", station);
        try {
            mockMvc.perform(get("/station/987655"))
                    .andExpect(status().isOk())
                    .andExpect(content().string(containsString("data-fahrenheit=\"72.5\"")))
                    .andExpect(content().string(containsString("48.0")))
                    .andExpect(content().string(containsString("No measurement yet")));
        } finally {
            memoryService.delete("station_987655");
        }
    }
}
