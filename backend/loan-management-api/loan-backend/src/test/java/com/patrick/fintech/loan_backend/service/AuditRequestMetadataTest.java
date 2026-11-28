package com.patrick.fintech.loan_backend.service;

import com.patrick.fintech.loan_backend.model.Organization;
import com.patrick.fintech.loan_backend.model.User;
import com.patrick.fintech.loan_backend.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.time.LocalDateTime;
import java.util.concurrent.atomic.AtomicReference;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

class AuditRequestMetadataTest {
    @Test
    void capturesAuthenticationMetadataBeforeQueueAndUsesProxySocketHeader() {
        var persistence = mock(AuditPersistenceService.class);
        var queuedWrite = new AtomicReference<Runnable>();
        var audit = new AuditService(mock(UserRepository.class), persistence, queuedWrite::set);
        var organization = Organization.builder().id(1L).build();
        var actor = User.builder().id(2L).build();
        var request = new MockHttpServletRequest();
        request.setRemoteAddr("172.18.0.2");
        request.addHeader("X-Forwarded-For", "192.0.2.10");
        request.addHeader("X-Real-IP", "203.0.113.9");
        request.addHeader("User-Agent", "Example phone");
        request.addHeader("X-Audit-Device-Label", "Patrik%E2%80%99s%20work%20phone");

        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));
        try {
            audit.logAuthenticationAsync(organization, actor, "LOGIN_SUCCESS",
                    "AUTH", "2", "Signed in", null, null, "Authentication");
        } finally {
            RequestContextHolder.resetRequestAttributes();
        }

        verifyNoInteractions(persistence);
        queuedWrite.get().run();
        verify(persistence).persist(eq(1L), eq(2L), eq("LOGIN_SUCCESS"), eq("AUTH"),
                eq("2"), eq("Signed in"), eq(null), eq(null), eq("203.0.113.9"),
                eq("Example phone"), eq("Authentication"), any(LocalDateTime.class), eq("Patrik’s work phone"));
    }
}
