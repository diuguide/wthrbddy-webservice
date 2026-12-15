package com.home.weatherbuddy.model;

import java.time.Instant;

/** Immutable, server-received measurement used by the dashboard. */
public record StationReading(Instant receivedAt, Double temperatureF, Double humidity) { }
