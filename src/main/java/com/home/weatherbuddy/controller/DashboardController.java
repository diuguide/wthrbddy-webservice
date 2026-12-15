package com.home.weatherbuddy.controller;

import com.home.weatherbuddy.service.DashboardService;
import java.util.Map;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ResponseBody;

@Controller
public class DashboardController {
  private final DashboardService dashboard;

  public DashboardController(DashboardService dashboard) {
    this.dashboard = dashboard;
  }

  @GetMapping("/")
  public String home() {
    return "redirect:/admin";
  }

  @GetMapping("/login")
  public String login() {
    return "login";
  }

  @GetMapping({"/admin", "/admin/"})
  public String admin() {
    return "admin";
  }

  @GetMapping("/api/admin/overview")
  @ResponseBody
  public Map<String, Object> overview() {
    return dashboard.snapshot();
  }
}
