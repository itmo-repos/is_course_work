package ru.ifmo.is.backend.security;

import jakarta.servlet.DispatcherType;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Bean;
import org.springframework.http.HttpMethod;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.ProviderManager;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.csrf.HttpSessionCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfFilter;
import ru.ifmo.is.backend.services.AuditService;

@Configuration
@RequiredArgsConstructor
public class SecurityConfig {
    private final AccountAuthenticationProvider accountAuthenticationProvider;
    private final EmployeeSessionService employeeSessions;
    private final AuditService audit;

    @Bean
    AuthenticationManager authenticationManager() {
        return new ProviderManager(accountAuthenticationProvider);
    }

    @Bean
    CsrfTokenRepository csrfTokenRepository() {
        return new HttpSessionCsrfTokenRepository();
    }

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http, CsrfTokenRepository csrfTokenRepository) throws Exception {
        http
                .addFilterBefore(new EmployeeSessionFilter(employeeSessions), CsrfFilter.class)
                .csrf(csrf -> csrf.csrfTokenRepository(csrfTokenRepository))
                .authorizeHttpRequests(authorize -> authorize
                        .dispatcherTypeMatchers(DispatcherType.ERROR).permitAll()
                        .requestMatchers("/api/auth/csrf", "/api/auth/login", "/api/samples", "/api/samples/**",
                                "/api/depositors/applications")
                        .permitAll()
                        .requestMatchers("/api/admin/**").hasRole("ADMIN")
                        .requestMatchers("/api/curator/**").hasRole("CURATOR")
                        .requestMatchers(HttpMethod.GET, "/api/engineer/chambers", "/api/engineer/chambers/**")
                        .hasAnyRole("ENGINEER", "ADMIN", "CURATOR")
                        .requestMatchers("/api/engineer/**").hasAnyRole("ENGINEER", "ADMIN")
                        .requestMatchers("/api/security/**").hasAnyRole("SECURITY", "ADMIN")
                        .anyRequest().authenticated())
                .exceptionHandling(errors -> errors
                        .authenticationEntryPoint((request, response, exception) -> response.sendError(401)))
                .sessionManagement(session -> session
                        .sessionCreationPolicy(SessionCreationPolicy.IF_REQUIRED)
                        .sessionFixation(fixation -> fixation.migrateSession()))
                .formLogin(form -> form.disable())
                .httpBasic(basic -> basic.disable())
                .logout(logout -> logout
                        .logoutUrl("/api/auth/logout")
                        .logoutSuccessHandler((request, response, authentication) -> {
                            if (authentication != null && authentication.getPrincipal() instanceof AuthPrincipal principal) {
                                audit.logout(principal);
                            }
                            response.setStatus(204);
                        }));
        return http.build();
    }
}
