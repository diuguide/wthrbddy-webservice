package com.home.weatherbuddy.controller;

import static org.hamcrest.Matchers.containsString;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestBuilders.formLogin;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.response.SecurityMockMvcResultMatchers.authenticated;
import static org.springframework.security.test.web.servlet.response.SecurityMockMvcResultMatchers.unauthenticated;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.home.weatherbuddy.service.MemoryService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest(properties = "weatherbuddy.admin.password-hash=$2b$10$FtYxgj3Ee38LIjFikgi2X.vuXQSi89.zvMc6X6xF658Rhl/0WPkqW")
@AutoConfigureMockMvc
class DashboardTest {
  @Autowired private MockMvc mvc;
  @Autowired private MemoryService memory;

  @Test
  void anonymousUsersCannotReadDashboardOrApi() throws Exception {
    mvc.perform(get("/admin")).andExpect(status().is3xxRedirection())
        .andExpect(redirectedUrlPattern("**/login"));
    mvc.perform(get("/api/admin/overview")).andExpect(status().isUnauthorized());
    mvc.perform(get("/login")).andExpect(status().isOk())
        .andExpect(content().string(containsString("name=\"_csrf\"")));
  }

  @Test
  @WithMockUser(roles = "USER")
  void ordinaryUserCannotReadAdminData() throws Exception {
    mvc.perform(get("/api/admin/overview")).andExpect(status().isForbidden());
  }

  @Test
  void configuredAdminCanSignIn() throws Exception {
    mvc.perform(formLogin().user("admin").password("test-admin-only"))
        .andExpect(authenticated().withUsername("admin"))
        .andExpect(redirectedUrl("/admin"));
  }

  @Test
  void wrongCredentialsAndMissingCsrfDoNotSignIn() throws Exception {
    mvc.perform(formLogin().user("admin").password("wrong-password"))
        .andExpect(unauthenticated()).andExpect(redirectedUrl("/login?error"));
    mvc.perform(post("/login").param("username", "admin").param("password", "wrong-password"))
        .andExpect(status().isForbidden());
  }

  @Test
  @WithMockUser(roles = "ADMIN")
  void adminSeesFourStationsAndActualIngestedReadings() throws Exception {
    try {
      mvc.perform(get("/inbound/73.4-64.1-4")).andExpect(status().isOk());
      mvc.perform(get("/api/admin/overview")).andExpect(status().isOk())
          .andExpect(header().string("Cache-Control", containsString("no-store")))
          .andExpect(jsonPath("$.stations.length()").value(4))
          .andExpect(jsonPath("$.stations[0].sensor").value("DHT22"))
          .andExpect(jsonPath("$.stations[3].sensor").value("HDC1080"))
          .andExpect(jsonPath("$.stations[3].buttonPin").value(containsString("GP14")))
          .andExpect(jsonPath("$.stations[3].readings[0].temperatureF").value(73.4))
          .andExpect(jsonPath("$.stations[3].readings[0].receivedAt").value(containsString("Z")));
      mvc.perform(get("/admin")).andExpect(status().isOk())
          .andExpect(content().string(containsString("Hardware inventory")))
          .andExpect(content().string(containsString("name=\"_csrf\"")));
    } finally {
      memory.delete("station_4");
    }
  }

  @Test
  void stationUploadsAndPublicPagesRemainPublic() throws Exception {
    try {
      mvc.perform(get("/inbound/72.5-48.0-2147483647")).andExpect(status().isOk());
      mvc.perform(get("/station/2147483647")).andExpect(status().isOk())
          .andExpect(content().string(containsString("72.5")));
    } finally {
      memory.delete("station_2147483647");
    }
  }

  @Test
  @WithMockUser(roles = "ADMIN")
  void logoutRequiresCsrfAndClearsAuthentication() throws Exception {
    mvc.perform(post("/logout")).andExpect(status().isForbidden());
    mvc.perform(post("/logout").with(csrf()))
        .andExpect(redirectedUrl("/login?logout")).andExpect(unauthenticated());
  }
}
