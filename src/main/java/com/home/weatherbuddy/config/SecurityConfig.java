package com.home.weatherbuddy.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.provisioning.InMemoryUserDetailsManager;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.authentication.LoginUrlAuthenticationEntryPoint;
import org.springframework.security.web.util.matcher.AntPathRequestMatcher;
import org.springframework.security.web.util.matcher.AnyRequestMatcher;

@Configuration
public class SecurityConfig {
  @Bean
  public UserDetailsService adminUsers(
      @Value("${weatherbuddy.admin.username:admin}") String username,
      @Value("${weatherbuddy.admin.password-hash:}") String hash) {
    InMemoryUserDetailsManager users = new InMemoryUserDetailsManager();
    // No default password: an unconfigured installation has no admin accounts.
    if (!hash.isBlank()) {
      if (!hash.matches("\\$2[aby]\\$\\d{2}\\$[./A-Za-z0-9]{53}")) {
        throw new IllegalArgumentException("Admin password must be a BCrypt hash");
      }
      users.createUser(User.withUsername(username).password("{bcrypt}" + hash)
          .roles("ADMIN").build());
    }
    return users;
  }

  @Bean
  public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
    return http
        .authorizeHttpRequests(auth -> auth
            .requestMatchers("/admin", "/admin/**", "/api/admin/**").hasRole("ADMIN")
            .anyRequest().permitAll())
        .formLogin(login -> login.loginPage("/login").defaultSuccessUrl("/admin", true)
            .permitAll())
        .logout(logout -> logout.logoutSuccessUrl("/login?logout"))
        .exceptionHandling(errors -> errors.defaultAuthenticationEntryPointFor(
            new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED),
            new AntPathRequestMatcher("/api/admin/**"))
            .defaultAuthenticationEntryPointFor(new LoginUrlAuthenticationEntryPoint("/login"),
                AnyRequestMatcher.INSTANCE))
        .build();
  }
}
